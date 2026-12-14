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

@Injectable()
export class CommentsService {
  private readonly commentsByTicket = new Map<string, CommentRecord[]>();

  constructor(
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

    const isStaff = currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    const wantsInternal = Boolean(dto.isInternal);

    if (wantsInternal && !isStaff) {
      throw new ForbiddenException(
        'Only AGENT or ADMIN users can post internal comments',
      );
    }

    const comment: CommentRecord = {
      id: randomUUID(),
      ticketId,
      authorId: currentUser.sub,
      authorRole: currentUser.role,
      body: dto.body.trim(),
      isInternal: isStaff ? wantsInternal : false,
      createdAt: new Date().toISOString(),
    };

    const existing = this.commentsByTicket.get(ticketId) ?? [];
    existing.push(comment);
    this.commentsByTicket.set(ticketId, existing);

    this.queueService?.enqueue('COMMENT_ADDED', {
      ticketId,
      commentId: comment.id,
      authorId: comment.authorId,
      authorRole: comment.authorRole,
      isInternal: comment.isInternal,
    });

    return comment;
  }

  async findAllByTicket(
    ticketId: string,
    currentUser: JwtUserPayload,
  ): Promise<CommentRecord[]> {
    // Verifies ticket exists and user can access it
    await this.ticketsService.findOne(ticketId, currentUser);

    const isStaff = currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    const list = this.commentsByTicket.get(ticketId) ?? [];

    if (isStaff) {
      return list;
    }

    return list.filter((comment) => !comment.isInternal);
  }

  async remove(
    ticketId: string,
    commentId: string,
    currentUser: JwtUserPayload,
  ): Promise<{ deleted: boolean; id: string }> {
    await this.ticketsService.findOne(ticketId, currentUser);

    const list = this.commentsByTicket.get(ticketId) ?? [];
    const index = list.findIndex((c) => c.id === commentId);
    if (index === -1) {
      throw new NotFoundException(`Comment ${commentId} not found on ticket ${ticketId}`);
    }

    const target = list[index];
    const isStaff = currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    if (!isStaff && target.authorId !== currentUser.sub) {
      throw new ForbiddenException('Cannot delete another user’s comment');
    }

    list.splice(index, 1);
    this.commentsByTicket.set(ticketId, list);
    return { deleted: true, id: commentId };
  }
}