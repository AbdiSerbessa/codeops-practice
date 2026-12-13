import {
  ConflictException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { JwtUserPayload } from '../auth/decorators/auth.decorators.js';
import { QueueService } from '../realtime/queue.service.js';
import {
  AssignTicketDto,
  CreateTicketDto,
  TicketCategory,
  TicketPriority,
  TicketQueryDto,
  TicketStatus,
  UpdateTicketDto,
} from './dto/ticket.dto.js';

export type TicketRecord = {
  id: string;
  subject: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  category: TicketCategory;
  requesterId: string;
  assigneeId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PaginatedTickets = {
  items: TicketRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

const ALLOWED_STATUS_TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  OPEN: ['IN_PROGRESS', 'RESOLVED'],
  IN_PROGRESS: ['RESOLVED', 'OPEN'],
  RESOLVED: ['CLOSED', 'IN_PROGRESS'],
  CLOSED: [],
};

const PRIORITY_WEIGHT: Record<TicketPriority, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  URGENT: 4,
};

class KeyedMutex {
  private readonly tails = new Map<string, Promise<void>>();

  async runExclusive<T>(key: string, fn: () => Promise<T> | T): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current);
    this.tails.set(key, tail);

    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (this.tails.get(key) === tail) {
        this.tails.delete(key);
      }
    }
  }
}

@Injectable()
export class TicketsService {
  private readonly tickets = new Map<string, TicketRecord>();
  private readonly assignmentMutex = new KeyedMutex();

  constructor(
    @Optional()
    @Inject(forwardRef(() => QueueService))
    private readonly queueService?: QueueService,
  ) {}

  create(dto: CreateTicketDto, currentUser: JwtUserPayload): TicketRecord {
    const now = new Date().toISOString();
    const ticket: TicketRecord = {
      id: randomUUID(),
      subject: dto.subject.trim(),
      description: dto.description.trim(),
      status: 'OPEN',
      priority: dto.priority ?? 'MEDIUM',
      category: dto.category ?? 'OTHER',
      requesterId: currentUser.sub,
      assigneeId: null,
      createdAt: now,
      updatedAt: now,
    };

    this.tickets.set(ticket.id, ticket);
    this.queueService?.enqueue('TICKET_CREATED', {
      ticketId: ticket.id,
      requesterId: ticket.requesterId,
      status: ticket.status,
      priority: ticket.priority,
      category: ticket.category,
      subject: ticket.subject,
    });

    return ticket;
  }

  findAll(
    currentUser: JwtUserPayload,
    query: TicketQueryDto = {},
  ): PaginatedTickets {
    const isStaff =
      currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    let results = Array.from(this.tickets.values());

    if (!isStaff) {
      results = results.filter(
        (ticket) => ticket.requesterId === currentUser.sub,
      );
    }

    if (query.status) {
      results = results.filter((ticket) => ticket.status === query.status);
    }

    if (query.priority) {
      results = results.filter((ticket) => ticket.priority === query.priority);
    }

    if (query.category) {
      results = results.filter((ticket) => ticket.category === query.category);
    }

    if (query.assigneeId) {
      results = results.filter(
        (ticket) => ticket.assigneeId === query.assigneeId,
      );
    }

    if (query.search?.trim()) {
      const term = query.search.trim().toLowerCase();
      results = results.filter(
        (ticket) =>
          ticket.subject.toLowerCase().includes(term) ||
          ticket.description.toLowerCase().includes(term),
      );
    }

    const sortBy = query.sortBy ?? 'createdAt';
    const direction = query.sortOrder === 'asc' ? 1 : -1;

    results.sort((a, b) => {
      if (sortBy === 'priority') {
        const diff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
        if (diff !== 0) return diff * direction;
      }
      return (
        (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) *
        direction
      );
    });

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const total = results.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;

    return {
      items: results.slice(offset, offset + limit),
      total,
      page,
      limit,
      totalPages,
    };
  }

  findOne(id: string, currentUser: JwtUserPayload): TicketRecord {
    const ticket = this.tickets.get(id);
    if (!ticket) {
      throw new NotFoundException(`Ticket ${id} not found`);
    }

    this.assertCanAccess(ticket, currentUser);
    return ticket;
  }

  async assign(
    id: string,
    dto: AssignTicketDto,
    currentUser: JwtUserPayload,
  ): Promise<TicketRecord> {
    this.assertStaff(currentUser, 'Only AGENT or ADMIN users can assign tickets');

    return this.assignmentMutex.runExclusive(id, () => {
      // Re-read inside the critical section to prevent double assignment races
      const ticket = this.tickets.get(id);
      if (!ticket) {
        throw new NotFoundException(`Ticket ${id} not found`);
      }

      if (ticket.status === 'CLOSED') {
        throw new ConflictException('Cannot assign a closed ticket');
      }

      const targetAssigneeId = dto.assigneeId?.trim() || currentUser.sub;

      if (
        ticket.assigneeId !== null &&
        ticket.assigneeId !== targetAssigneeId
      ) {
        throw new ConflictException(
          `Ticket is already assigned to ${ticket.assigneeId}`,
        );
      }

      const nextStatus: TicketStatus =
        ticket.status === 'OPEN' ? 'IN_PROGRESS' : ticket.status;

      const updated: TicketRecord = {
        ...ticket,
        assigneeId: targetAssigneeId,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      };

      this.tickets.set(id, updated);
      this.queueService?.enqueue('TICKET_UPDATED', {
        ticketId: updated.id,
        requesterId: updated.requesterId,
        assigneeId: updated.assigneeId,
        status: updated.status,
        priority: updated.priority,
        updatedBy: currentUser.sub,
      });

      return updated;
    });
  }

  changeStatus(
    id: string,
    nextStatus: TicketStatus,
    currentUser: JwtUserPayload,
  ): TicketRecord {
    this.assertStaff(
      currentUser,
      'Only AGENT or ADMIN users can change ticket status',
    );

    const ticket = this.findOne(id, currentUser);
    this.assertValidTransition(ticket.status, nextStatus);

    const updated: TicketRecord = {
      ...ticket,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };

    this.tickets.set(id, updated);
    this.queueService?.enqueue('TICKET_UPDATED', {
      ticketId: updated.id,
      requesterId: updated.requesterId,
      assigneeId: updated.assigneeId,
      status: updated.status,
      priority: updated.priority,
      updatedBy: currentUser.sub,
    });

    return updated;
  }

  update(
    id: string,
    dto: UpdateTicketDto,
    currentUser: JwtUserPayload,
  ): TicketRecord {
    const ticket = this.findOne(id, currentUser);

    const isStaff =
      currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    if (!isStaff && (dto.status !== undefined || dto.assigneeId !== undefined)) {
      throw new ForbiddenException(
        'Only AGENT or ADMIN users can change ticket status or assignee',
      );
    }

    if (dto.status !== undefined) {
      this.assertValidTransition(ticket.status, dto.status);
    }

    const updated: TicketRecord = {
      ...ticket,
      subject: dto.subject !== undefined ? dto.subject.trim() : ticket.subject,
      description:
        dto.description !== undefined
          ? dto.description.trim()
          : ticket.description,
      status: dto.status ?? ticket.status,
      priority: dto.priority ?? ticket.priority,
      category: dto.category ?? ticket.category,
      assigneeId:
        dto.assigneeId !== undefined ? dto.assigneeId : ticket.assigneeId,
      updatedAt: new Date().toISOString(),
    };

    this.tickets.set(id, updated);
    this.queueService?.enqueue('TICKET_UPDATED', {
      ticketId: updated.id,
      requesterId: updated.requesterId,
      assigneeId: updated.assigneeId,
      status: updated.status,
      priority: updated.priority,
      updatedBy: currentUser.sub,
    });

    return updated;
  }

  remove(
    id: string,
    currentUser: JwtUserPayload,
  ): { deleted: boolean; id: string } {
    const ticket = this.findOne(id, currentUser);
    const isStaff =
      currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    if (!isStaff && ticket.requesterId !== currentUser.sub) {
      throw new ForbiddenException('Cannot delete another user’s ticket');
    }

    this.tickets.delete(id);
    return { deleted: true, id };
  }

  getRawTicket(id: string): TicketRecord | undefined {
    return this.tickets.get(id);
  }

  private assertValidTransition(
    currentStatus: TicketStatus,
    nextStatus: TicketStatus,
  ): void {
    if (currentStatus === nextStatus) {
      return;
    }

    const allowed = ALLOWED_STATUS_TRANSITIONS[currentStatus] ?? [];
    if (!allowed.includes(nextStatus)) {
      throw new UnprocessableEntityException(
        `Invalid ticket status transition from ${currentStatus} to ${nextStatus}`,
      );
    }
  }

  private assertStaff(currentUser: JwtUserPayload, message: string): void {
    const isStaff =
      currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    if (!isStaff) {
      throw new ForbiddenException(message);
    }
  }

  private assertCanAccess(
    ticket: TicketRecord,
    currentUser: JwtUserPayload,
  ): void {
    const isStaff =
      currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    if (!isStaff && ticket.requesterId !== currentUser.sub) {
      throw new ForbiddenException('You do not have access to this ticket');
    }
  }
}