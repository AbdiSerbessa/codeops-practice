// src/ai/ai.controller.ts
import { Controller, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  Roles,
  type JwtUserPayload,
} from '../auth/decorators/auth.decorators.js';
import { AiService } from './ai.service.js';

@ApiTags('AI')
@ApiBearerAuth()
@Controller('ai/tickets')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post(':id/analyze')
  @Roles('AGENT', 'ADMIN')
  @ApiOperation({
    summary: 'Analyze a ticket to classify category, priority, sentiment, and summary',
  })
  analyzeTicket(
    @Param('id') id: string,
    @CurrentUser() user: JwtUserPayload,
  ) {
    return this.aiService.analyzeTicket(id, user);
  }

  @Post(':id/suggest-reply')
  @Roles('AGENT', 'ADMIN')
  @ApiOperation({
    summary: 'Generate a draft reply for an agent to review (never auto-sent)',
  })
  suggestReply(
    @Param('id') id: string,
    @CurrentUser() user: JwtUserPayload,
  ) {
    return this.aiService.suggestReply(id, user);
  }
}