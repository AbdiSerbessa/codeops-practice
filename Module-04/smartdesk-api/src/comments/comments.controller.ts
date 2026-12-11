// src/comments/comments.controller.ts
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  type JwtUserPayload,
} from '../auth/decorators/auth.decorators.js';
import { CommentsService } from './comments.service.js';
import { CreateCommentDto } from './dto/comment.dto.js';

@ApiTags('Comments')
@ApiBearerAuth()
@Controller('tickets/:ticketId/comments')
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @Post()
  @ApiOperation({ summary: 'Add a comment to a ticket' })
  create(
    @Param('ticketId') ticketId: string,
    @Body() dto: CreateCommentDto,
    @CurrentUser() user: JwtUserPayload,
  ) {
    return this.commentsService.create(ticketId, dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'List comments on a ticket' })
  findAll(
    @Param('ticketId') ticketId: string,
    @CurrentUser() user: JwtUserPayload,
  ) {
    return this.commentsService.findAllByTicket(ticketId, user);
  }

  @Delete(':commentId')
  @ApiOperation({ summary: 'Delete a comment from a ticket' })
  remove(
    @Param('ticketId') ticketId: string,
    @Param('commentId') commentId: string,
    @CurrentUser() user: JwtUserPayload,
  ) {
    return this.commentsService.remove(ticketId, commentId, user);
  }
}