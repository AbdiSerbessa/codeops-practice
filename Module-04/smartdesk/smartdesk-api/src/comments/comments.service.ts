import {
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { JwtUserPayload } from '../auth/decorators/auth.decorators.js';
import { DRIZZLE_DB, type AppDb } from '../db/db.module.js';
import { comments } from '../db/schema.js';
import { QueueService } from '../realtime/queue.service.js';
import { TicketsService } from '../tickets/tickets.service.js';
import { CreateCommentDto } from './dto/comment.dto.js';

export type CommentRecord = {
  id: string;
  ticketId: string;
  authorId: string;
  authorRole: JwtUserPayload['role'];
  body: string;
  isInternal: boolean;
  createdAt: string;
};

type CommentRow = typeof comments.$inferSelect;

function toCommentRecord(row: CommentRow): CommentRecord {
  return {
    id: row.id,
    ticketId: row.ticketId,
    authorId: row.authorId,
    authorRole: row.authorRole as JwtUserPayload['role'],
    body: row.body,
    isInternal: row.isInternal,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class CommentsService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDb,
    private readonly ticketsService: TicketsService,
    @Optional()
    @Inject(forwardRef(() => QueueService))
    private readonly queueService?: QueueService,
  ) {}

  async create(
    ticketId: string,
    dto: CreateCommentDto,
    currentUser: JwtUserPayload,
  ): Promise<CommentRecord> {
    // Verifies ticket exists and user can access it
    await this.ticketsService.findOne(ticketId, currentUser);

    const isStaff =
      currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    const wantsInternal = Boolean(dto.isInternal);

    if (wantsInternal && !isStaff) {
      throw new ForbiddenException(
        'Only AGENT or ADMIN users can post internal comments',
      );
    }

    const effectiveInternal = isStaff ? wantsInternal : false;
    const now = new Date();
    const id = randomUUID();
    const trimmedBody = dto.body.trim();

    const [inserted] = await this.db
      .insert(comments)
      .values({
        id,
        ticketId,
        authorId: currentUser.sub,
        authorRole: currentUser.role,
        body: trimmedBody,
        isInternal: effectiveInternal,
        createdAt: now,
      })
      .returning();

    const created = toCommentRecord(inserted);

    this.queueService?.enqueue('COMMENT_ADDED', {
      ticketId,
      commentId: created.id,
      authorId: created.authorId,
      authorRole: created.authorRole,
      isInternal: created.isInternal,
    });

    return created;
  }

  async findAllByTicket(
    ticketId: string,
    currentUser: JwtUserPayload,
  ): Promise<CommentRecord[]> {
    // Verifies ticket exists and user can access it
    await this.ticketsService.findOne(ticketId, currentUser);

    const isStaff =
      currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    const whereClause = isStaff
      ? eq(comments.ticketId, ticketId)
      : and(eq(comments.ticketId, ticketId), eq(comments.isInternal, false));

    const rows = await this.db
      .select()
      .from(comments)
      .where(whereClause)
      .orderBy(asc(comments.createdAt));

    return rows.map(toCommentRecord);
  }

  async remove(
    ticketId: string,
    commentId: string,
    currentUser: JwtUserPayload,
  ): Promise<{ deleted: boolean; id: string }> {
    await this.ticketsService.findOne(ticketId, currentUser);

    const [target] = await this.db
      .select()
      .from(comments)
      .where(and(eq(comments.id, commentId), eq(comments.ticketId, ticketId)));

    if (!target) {
      throw new NotFoundException(
        `Comment ${commentId} not found on ticket ${ticketId}`,
      );
    }

    const isStaff =
      currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    if (!isStaff && target.authorId !== currentUser.sub) {
      throw new ForbiddenException('Cannot delete another user’s comment');
    }

    await this.db
      .delete(comments)
      .where(and(eq(comments.id, commentId), eq(comments.ticketId, ticketId)));

    return { deleted: true, id: commentId };
  }
}