import {
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { JwtUserPayload } from '../auth/decorators/auth.decorators.js';
import { QueueService } from '../realtime/queue.service.js';
import {
  CreateTicketDto,
  TicketPriority,
  TicketStatus,
  UpdateTicketDto,
} from './dto/ticket.dto.js';

export type TicketRecord = {
  id: string;
  subject: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  requesterId: string;
  assigneeId: string | null;
  createdAt: string;
  updatedAt: string;
};

@Injectable()
export class TicketsService {
  private readonly tickets = new Map<string, TicketRecord>();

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
      subject: ticket.subject,
    });

    return ticket;
  }

  findAll(currentUser: JwtUserPayload): TicketRecord[] {
    const all = Array.from(this.tickets.values());
    if (currentUser.role === 'ADMIN' || currentUser.role === 'AGENT') {
      return all;
    }
    return all.filter((ticket) => ticket.requesterId === currentUser.sub);
  }

  findOne(id: string, currentUser: JwtUserPayload): TicketRecord {
    const ticket = this.tickets.get(id);
    if (!ticket) {
      throw new NotFoundException(`Ticket ${id} not found`);
    }

    this.assertCanAccess(ticket, currentUser);
    return ticket;
  }

  update(
    id: string,
    dto: UpdateTicketDto,
    currentUser: JwtUserPayload,
  ): TicketRecord {
    const ticket = this.findOne(id, currentUser);

    const isStaff = currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    if (!isStaff && (dto.status !== undefined || dto.assigneeId !== undefined)) {
      throw new ForbiddenException(
        'Only AGENT or ADMIN users can change ticket status or assignee',
      );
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

  remove(id: string, currentUser: JwtUserPayload): { deleted: boolean; id: string } {
    const ticket = this.findOne(id, currentUser);
    const isStaff = currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    if (!isStaff && ticket.requesterId !== currentUser.sub) {
      throw new ForbiddenException('Cannot delete another user’s ticket');
    }

    this.tickets.delete(id);
    return { deleted: true, id };
  }

  getRawTicket(id: string): TicketRecord | undefined {
    return this.tickets.get(id);
  }

  private assertCanAccess(ticket: TicketRecord, currentUser: JwtUserPayload): void {
    const isStaff = currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    if (!isStaff && ticket.requesterId !== currentUser.sub) {
      throw new ForbiddenException('You do not have access to this ticket');
    }
  }
}