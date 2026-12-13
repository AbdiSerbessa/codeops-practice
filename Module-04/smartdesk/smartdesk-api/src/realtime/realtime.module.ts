import { Module, OnModuleInit, forwardRef } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { TicketsModule } from '../tickets/tickets.module.js';
import { TicketsService } from '../tickets/tickets.service.js';
import { QueueController } from './queue.controller.js';
import { QueueService } from './queue.service.js';
import { RealtimeGateway } from './realtime.gateway.js';

@Module({
  imports: [
    JwtModule.register({}),
    forwardRef(() => TicketsModule),
    forwardRef(() => NotificationsModule),
  ],
  controllers: [QueueController],
  providers: [QueueService, RealtimeGateway],
  exports: [QueueService, RealtimeGateway],
})
export class RealtimeModule implements OnModuleInit {
  // Tracks staff/participants who interacted with each ticket (even before formal assignment)
  private readonly ticketParticipants = new Map<string, Set<string>>();

  constructor(
    private readonly queueService: QueueService,
    private readonly notificationsService: NotificationsService,
    private readonly ticketsService: TicketsService,
  ) {}

  private addParticipant(ticketId: string, userId?: string | null): void {
    if (!ticketId || !userId) return;
    const set = this.ticketParticipants.get(ticketId) ?? new Set<string>();
    set.add(userId);
    this.ticketParticipants.set(ticketId, set);
  }

  onModuleInit(): void {
    this.queueService.registerHandler<{
      ticketId: string;
      requesterId: string;
      assigneeId?: string | null;
      status: string;
      updatedBy?: string;
    }>('TICKET_UPDATED', (job) => {
      const { ticketId, requesterId, assigneeId, status, updatedBy } =
        job.payload;
      const ticket = this.ticketsService.getRawTicket(ticketId);
      const subject = ticket?.subject ? `"${ticket.subject}"` : ticketId;

      this.addParticipant(ticketId, requesterId);
      this.addParticipant(ticketId, assigneeId);
      this.addParticipant(ticketId, updatedBy);

      const recipients = new Set<string>();
      if (requesterId && requesterId !== updatedBy) {
        recipients.add(requesterId);
      }
      if (assigneeId && assigneeId !== updatedBy) {
        recipients.add(assigneeId);
      }

      for (const userId of recipients) {
        this.notificationsService.createNotification({
          userId,
          type: 'TICKET_UPDATED',
          title: 'Ticket Updated',
          message: `Ticket ${subject} is now ${status.replace('_', ' ')}.`,
          ticketId,
        });
      }
    });

    this.queueService.registerHandler<{
      ticketId: string;
      authorId: string;
      isInternal?: boolean;
    }>('COMMENT_ADDED', (job) => {
      const { ticketId, authorId, isInternal } = job.payload;
      const ticket = this.ticketsService.getRawTicket(ticketId);
      if (!ticket) return;

      // Record this commenter as a participant on the ticket
      this.addParticipant(ticketId, ticket.requesterId);
      this.addParticipant(ticketId, ticket.assigneeId);
      this.addParticipant(ticketId, authorId);

      const subject = `"${ticket.subject}"`;
      const recipients = new Set<string>();

      // Notify customer if public comment is not from the customer
      if (!isInternal && ticket.requesterId !== authorId) {
        recipients.add(ticket.requesterId);
      }

      // Notify assigned agent/admin if not the author
      if (ticket.assigneeId && ticket.assigneeId !== authorId) {
        recipients.add(ticket.assigneeId);
      }

      // Also notify any staff/participants who previously interacted with this ticket
      const participants = this.ticketParticipants.get(ticketId);
      if (participants) {
        for (const participantId of participants) {
          if (participantId === authorId) continue;
          if (isInternal && participantId === ticket.requesterId) continue;
          recipients.add(participantId);
        }
      }

      for (const userId of recipients) {
        this.notificationsService.createNotification({
          userId,
          type: 'COMMENT_ADDED',
          title: isInternal ? 'New Internal Note' : 'New Reply on Ticket',
          message: `A new ${isInternal ? 'internal note' : 'comment'} was posted on ${subject}.`,
          ticketId,
        });
      }
    });
  }
}