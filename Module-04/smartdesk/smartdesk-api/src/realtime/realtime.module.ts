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

  private collectRecipients(
    ticketId: string,
    actorId: string,
    requesterId?: string | null,
    assigneeId?: string | null,
    excludeRequester = false,
  ): Set<string> {
    this.addParticipant(ticketId, requesterId);
    this.addParticipant(ticketId, assigneeId);
    this.addParticipant(ticketId, actorId);

    const recipients = new Set<string>();

    if (requesterId && requesterId !== actorId && !excludeRequester) {
      recipients.add(requesterId);
    }

    if (assigneeId && assigneeId !== actorId) {
      recipients.add(assigneeId);
    }

    const participants = this.ticketParticipants.get(ticketId);
    if (participants) {
      for (const participantId of participants) {
        if (participantId === actorId) continue;
        if (excludeRequester && participantId === requesterId) continue;
        recipients.add(participantId);
      }
    }

    if (excludeRequester && requesterId) {
      recipients.delete(requesterId);
    }

    return recipients;
  }

  onModuleInit(): void {
    this.queueService.registerHandler<{
      ticketId: string;
      requesterId: string;
      status: string;
      priority?: string;
      category?: string;
      subject?: string;
    }>('TICKET_CREATED', async (job) => {
      const { ticketId, requesterId, subject, priority } = job.payload;
      this.addParticipant(ticketId, requesterId);

      const ticket = await this.ticketsService.getRawTicket(ticketId);
      if (ticket?.assigneeId && ticket.assigneeId !== requesterId) {
        await this.notificationsService.createNotification({
          userId: ticket.assigneeId,
          type: 'TICKET_CREATED',
          title: 'New Ticket Assigned',
          message: `Ticket "${subject ?? ticket.subject}" (${priority ?? ticket.priority}) was created.`,
          ticketId,
        });
      }
    });

    this.queueService.registerHandler<{
      ticketId: string;
      requesterId: string;
      assigneeId?: string | null;
      status: string;
      updatedBy?: string;
    }>('TICKET_UPDATED', async (job) => {
      const { ticketId, requesterId, assigneeId, status, updatedBy } =
        job.payload;
      const ticket = await this.ticketsService.getRawTicket(ticketId);
      const subject = ticket?.subject ? `"${ticket.subject}"` : ticketId;

      const recipients = this.collectRecipients(
        ticketId,
        updatedBy ?? '',
        requesterId,
        assigneeId,
        false,
      );

      for (const userId of recipients) {
        await this.notificationsService.createNotification({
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
    }>('COMMENT_ADDED', async (job) => {
      const { ticketId, authorId, isInternal } = job.payload;
      const ticket = await this.ticketsService.getRawTicket(ticketId);
      if (!ticket) return;

      const subject = `"${ticket.subject}"`;
      const recipients = this.collectRecipients(
        ticketId,
        authorId,
        ticket.requesterId,
        ticket.assigneeId,
        Boolean(isInternal),
      );

      for (const userId of recipients) {
        await this.notificationsService.createNotification({
          userId,
          type: 'COMMENT_ADDED',
          title: isInternal ? 'New Internal Note' : 'New Reply on Ticket',
          message: `A new ${isInternal ? 'internal note' : 'comment'} was posted on ${subject}.`,
          ticketId,
        });
      }
    });

    this.queueService.registerHandler<{
      ticketId: string;
      uploaderId: string;
      originalName?: string;
    }>('ATTACHMENT_ADDED', async (job) => {
      const { ticketId, uploaderId, originalName } = job.payload;
      const ticket = await this.ticketsService.getRawTicket(ticketId);
      if (!ticket) return;

      const recipients = this.collectRecipients(
        ticketId,
        uploaderId,
        ticket.requesterId,
        ticket.assigneeId,
        false,
      );

      const fileLabel = originalName ? `"${originalName}"` : 'a file';
      for (const userId of recipients) {
        await this.notificationsService.createNotification({
          userId,
          type: 'ATTACHMENT_ADDED',
          title: 'New Attachment Added',
          message: `Uploaded ${fileLabel} to ticket "${ticket.subject}".`,
          ticketId,
        });
      }
    });
  }
}