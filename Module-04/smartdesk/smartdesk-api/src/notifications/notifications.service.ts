import {
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { and, count, desc, eq, isNull } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { JwtUserPayload } from '../auth/decorators/auth.decorators.js';
import { DRIZZLE_DB, type AppDb } from '../db/db.module.js';
import { notifications } from '../db/schema.js';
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

type NotificationRow = typeof notifications.$inferSelect;

function toNotificationRecord(row: NotificationRow): NotificationRecord {
  const payload =
    row.payload && typeof row.payload === 'object' ? row.payload : {};
  const title =
    typeof payload.title === 'string' ? payload.title : '';
  const message =
    typeof payload.message === 'string' ? payload.message : '';
  const ticketId =
    typeof payload.ticketId === 'string' ? payload.ticketId : null;

  return {
    id: row.id,
    userId: row.userId,
    type: row.type,
    title,
    message,
    ticketId,
    read: row.readAt !== null && row.readAt !== undefined,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDb,
    @Optional()
    @Inject(forwardRef(() => RealtimeGateway))
    private readonly realtimeGateway?: RealtimeGateway,
  ) {}

  async createNotification(input: {
    userId: string;
    type: string;
    title: string;
    message: string;
    ticketId?: string | null;
  }): Promise<NotificationRecord> {
    const id = randomUUID();
    const now = new Date();
    const ticketId = input.ticketId ?? null;

    const [inserted] = await this.db
      .insert(notifications)
      .values({
        id,
        userId: input.userId,
        type: input.type,
        payload: {
          title: input.title,
          message: input.message,
          ticketId,
        },
        readAt: null,
        createdAt: now,
      })
      .returning();

    const record = toNotificationRecord(inserted);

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

  async findAllForUser(
    currentUser: JwtUserPayload,
    unreadOnly = false,
  ): Promise<NotificationRecord[]> {
    const whereClause = unreadOnly
      ? and(
          eq(notifications.userId, currentUser.sub),
          isNull(notifications.readAt),
        )
      : eq(notifications.userId, currentUser.sub);

    const rows = await this.db
      .select()
      .from(notifications)
      .where(whereClause)
      .orderBy(desc(notifications.createdAt));

    return rows.map(toNotificationRecord);
  }

  async markAsRead(
    id: string,
    currentUser: JwtUserPayload,
  ): Promise<NotificationRecord> {
    const [existing] = await this.db
      .select()
      .from(notifications)
      .where(eq(notifications.id, id));

    if (!existing) {
      throw new NotFoundException(`Notification ${id} not found`);
    }

    if (
      existing.userId !== currentUser.sub &&
      currentUser.role !== 'ADMIN'
    ) {
      throw new ForbiddenException(
        'You cannot mark another user’s notification as read',
      );
    }

    const readAt = existing.readAt ?? new Date();

    const [updatedRow] = await this.db
      .update(notifications)
      .set({ readAt })
      .where(eq(notifications.id, id))
      .returning();

    return toNotificationRecord(updatedRow);
  }

  async getStats(): Promise<{ total: number; unread: number }> {
    const [{ total }] = await this.db
      .select({ total: count() })
      .from(notifications);

    const [{ unread }] = await this.db
      .select({ unread: count() })
      .from(notifications)
      .where(isNull(notifications.readAt));

    return {
      total: Number(total),
      unread: Number(unread),
    };
  }
}