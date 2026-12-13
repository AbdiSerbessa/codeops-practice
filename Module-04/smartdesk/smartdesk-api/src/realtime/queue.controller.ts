// src/realtime/queue.controller.ts
import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/auth.decorators.js';
import { QueueService } from './queue.service.js';

@ApiTags('Queue Ops')
@ApiBearerAuth()
@Roles('AGENT', 'ADMIN')
@Controller('ops/queue/jobs')
export class QueueController {
  constructor(private readonly queueService: QueueService) {}

  @Get()
  @ApiOperation({ summary: 'List recent background queue jobs (AGENT/ADMIN)' })
  list(@Query('limit') limit?: string) {
    const parsed = limit ? Number.parseInt(limit, 10) : 50;
    return this.queueService.listJobs(Number.isNaN(parsed) ? 50 : parsed);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get background queue job status by ID (AGENT/ADMIN)' })
  getOne(@Param('id') id: string) {
    return this.queueService.getJob(id) ?? { found: false, id };
  }
}