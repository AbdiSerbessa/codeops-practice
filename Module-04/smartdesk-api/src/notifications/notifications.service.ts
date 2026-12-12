// src/notifications/notifications.service.ts
import {
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { JwtUserPayload } from '../auth/decorators/auth.decorators.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';

export type NotificationRecord = {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  ticketId: string | null;
  read: boolean;
  createdAt: string;
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly notifications = new Map<string, NotificationRecord>();

  constructor(
    @Optional()
    @Inject(forwardRef(() => RealtimeGateway))
    private readonly realtimeGateway?: RealtimeGateway,
  ) {}

  createNotification(input: {
    userId: string;
    type: string;
    title: string;
    message: string;
    ticketId?: string | null;
  }): NotificationRecord {
    const record: NotificationRecord = {
      id: randomUUID(),
      userId: input.userId,
      type: input.type,
      title: input.title,
      message: input.message,
      ticketId: input.ticketId ?? null,
      read: false,
      createdAt: new Date().toISOString(),
    };

    this.notifications.set(record.id, record);

    this.realtimeGateway?.server
      ?.to(`user:${record.userId}`)
      .emit('notification.new', record);

    return record;
  }

  sendMockEmail(input: {
    to: string;
    subject: string;
    body: string;
  }): { sent: boolean; to: string; subject: string } {
    this.logger.log(
      `[MockEmail] to=${input.to} subject="${input.subject}" body="${input.body}"`,
    );
    return {
      sent: true,
      to: input.to,
      subject: input.subject,
    };
  }

  findAllForUser(
    currentUser: JwtUserPayload,
    unreadOnly = false,
  ): NotificationRecord[] {
    return Array.from(this.notifications.values())
      .filter((n) => n.userId === currentUser.sub)
      .filter((n) => (!unreadOnly ? true : !n.read))
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
  }

  markAsRead(id: string, currentUser: JwtUserPayload): NotificationRecord {
    const record = this.notifications.get(id);
    if (!record) {
      throw new NotFoundException(`Notification ${id} not found`);
    }

    if (record.userId !== currentUser.sub && currentUser.role !== 'ADMIN') {
      throw new ForbiddenException(
        'You cannot mark another user’s notification as read',
      );
    }

    const updated: NotificationRecord = {
      ...record,
      read: true,
    };
    this.notifications.set(id, updated);
    return updated;
  }

  getStats() {
    const all = Array.from(this.notifications.values());
    return {
      total: all.length,
      unread: all.filter((n) => !n.read).length,
    };
  }
}