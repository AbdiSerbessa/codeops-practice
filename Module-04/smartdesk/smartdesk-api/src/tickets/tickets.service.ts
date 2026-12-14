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
import { and, asc, desc, eq, ilike, or, type SQL } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { JwtUserPayload } from '../auth/decorators/auth.decorators.js';
import { DRIZZLE_DB, type AppDb } from '../db/db.module.js';
import { tickets } from '../db/schema.js';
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

type TicketRow = typeof tickets.$inferSelect;

function toTicketRecord(row: TicketRow): TicketRecord {
  return {
    id: row.id,
    subject: row.subject,
    description: row.description,
    status: row.status as TicketStatus,
    priority: row.priority as TicketPriority,
    category: row.category as TicketCategory,
    requesterId: row.requesterId,
    assigneeId: row.assigneeId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class TicketsService {
  private readonly assignmentMutex = new KeyedMutex();

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDb,
    @Optional()
    @Inject(forwardRef(() => QueueService))
    private readonly queueService?: QueueService,
  ) {}

  async create(
    dto: CreateTicketDto,
    currentUser: JwtUserPayload,
  ): Promise<TicketRecord> {
    const now = new Date();
    const record: TicketRecord = {
      id: randomUUID(),
      subject: dto.subject.trim(),
      description: dto.description.trim(),
      status: 'OPEN',
      priority: dto.priority ?? 'MEDIUM',
      category: dto.category ?? 'OTHER',
      requesterId: currentUser.sub,
      assigneeId: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const [inserted] = await this.db
      .insert(tickets)
      .values({
        id: record.id,
        subject: record.subject,
        description: record.description,
        status: record.status,
        priority: record.priority,
        category: record.category,
        requesterId: record.requesterId,
        assigneeId: record.assigneeId,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const created = toTicketRecord(inserted);
    this.queueService?.enqueue('TICKET_CREATED', {
      ticketId: created.id,
      requesterId: created.requesterId,
      status: created.status,
      priority: created.priority,
      category: created.category,
      subject: created.subject,
    });

    return created;
  }

  async findAll(
    currentUser: JwtUserPayload,
    query: TicketQueryDto = {},
  ): Promise<PaginatedTickets> {
    const isStaff =
      currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    const conditions: SQL[] = [];

    if (!isStaff) {
      conditions.push(eq(tickets.requesterId, currentUser.sub));
    }
    if (query.status) {
      conditions.push(eq(tickets.status, query.status));
    }
    if (query.priority) {
      conditions.push(eq(tickets.priority, query.priority));
    }
    if (query.category) {
      conditions.push(eq(tickets.category, query.category));
    }
    if (query.assigneeId) {
      conditions.push(eq(tickets.assigneeId, query.assigneeId));
    }
    if (query.search?.trim()) {
      const term = `%${query.search.trim()}%`;
      const searchCondition = or(
        ilike(tickets.subject, term),
        ilike(tickets.description, term),
      );
      if (searchCondition) {
        conditions.push(searchCondition);
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const orderDirection = query.sortOrder === 'asc' ? asc : desc;

    const rows = await this.db
      .select()
      .from(tickets)
      .where(whereClause)
      .orderBy(orderDirection(tickets.createdAt));

    let results = rows.map(toTicketRecord);
    const sortBy = query.sortBy ?? 'createdAt';
    const direction = query.sortOrder === 'asc' ? 1 : -1;

    if (sortBy === 'priority') {
      results.sort((a, b) => {
        const diff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
        if (diff !== 0) return diff * direction;
        return (
          (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) *
          direction
        );
      });
    }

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

  async findOne(id: string, currentUser: JwtUserPayload): Promise<TicketRecord> {
    const [row] = await this.db.select().from(tickets).where(eq(tickets.id, id));
    if (!row) {
      throw new NotFoundException(`Ticket ${id} not found`);
    }

    const ticket = toTicketRecord(row);
    this.assertCanAccess(ticket, currentUser);
    return ticket;
  }

  async assign(
    id: string,
    dto: AssignTicketDto,
    currentUser: JwtUserPayload,
  ): Promise<TicketRecord> {
    this.assertStaff(currentUser, 'Only AGENT or ADMIN users can assign tickets');

    return this.assignmentMutex.runExclusive(id, async () => {
      const updated = await this.db.transaction(async (tx) => {
        const [row] = await tx.select().from(tickets).where(eq(tickets.id, id));
        if (!row) {
          throw new NotFoundException(`Ticket ${id} not found`);
        }

        const ticket = toTicketRecord(row);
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
        const now = new Date();

        const [saved] = await tx
          .update(tickets)
          .set({
            assigneeId: targetAssigneeId,
            status: nextStatus,
            updatedAt: now,
          })
          .where(eq(tickets.id, id))
          .returning();

        return toTicketRecord(saved);
      });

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

  async changeStatus(
    id: string,
    nextStatus: TicketStatus,
    currentUser: JwtUserPayload,
  ): Promise<TicketRecord> {
    this.assertStaff(
      currentUser,
      'Only AGENT or ADMIN users can change ticket status',
    );

    const ticket = await this.findOne(id, currentUser);
    this.assertValidTransition(ticket.status, nextStatus);

    const now = new Date();
    const [saved] = await this.db
      .update(tickets)
      .set({
        status: nextStatus,
        updatedAt: now,
      })
      .where(eq(tickets.id, id))
      .returning();

    const updated = toTicketRecord(saved);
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

  async update(
    id: string,
    dto: UpdateTicketDto,
    currentUser: JwtUserPayload,
  ): Promise<TicketRecord> {
    const ticket = await this.findOne(id, currentUser);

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

    const now = new Date();
    const [saved] = await this.db
      .update(tickets)
      .set({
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
        updatedAt: now,
      })
      .where(eq(tickets.id, id))
      .returning();

    const updated = toTicketRecord(saved);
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

  async remove(
    id: string,
    currentUser: JwtUserPayload,
  ): Promise<{ deleted: boolean; id: string }> {
    const ticket = await this.findOne(id, currentUser);
    const isStaff =
      currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    if (!isStaff && ticket.requesterId !== currentUser.sub) {
      throw new ForbiddenException('Cannot delete another user’s ticket');
    }

    await this.db.delete(tickets).where(eq(tickets.id, id));
    return { deleted: true, id };
  }

  async getRawTicket(id: string): Promise<TicketRecord | undefined> {
    const [row] = await this.db.select().from(tickets).where(eq(tickets.id, id));
    return row ? toTicketRecord(row) : undefined;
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