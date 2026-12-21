// src/tickets/tickets.controller.ts
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  type JwtUserPayload,
  Roles,
} from '../auth/decorators/auth.decorators.js';
import {
  AssignTicketDto,
  ChangeTicketStatusDto,
  CreateTicketDto,
  TicketQueryDto,
  UpdateTicketDto,
} from './dto/ticket.dto.js';
import { TicketsService } from './tickets.service.js';

@ApiTags('Tickets')
@ApiBearerAuth()
@Controller('tickets')
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new support ticket' })
  create(@Body() dto: CreateTicketDto, @CurrentUser() user: JwtUserPayload) {
    return this.ticketsService.create(dto, user);
  }

  @Get()
  @ApiOperation({
    summary: 'List tickets visible to current user with filtering and pagination',
  })
  findAll(
    @Query() query: TicketQueryDto,
    @CurrentUser() user: JwtUserPayload,
  ) {
    return this.ticketsService.findAll(user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get ticket by ID' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtUserPayload) {
    return this.ticketsService.findOne(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update ticket details, priority, status, or assignee' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateTicketDto,
    @CurrentUser() user: JwtUserPayload,
  ) {
    return this.ticketsService.update(id, dto, user);
  }

  @Patch(':id/assign')
  @Roles('ADMIN', 'AGENT')
  @ApiOperation({ summary: 'Claim or assign a ticket (mutex-protected)' })
  assign(
    @Param('id') id: string,
    @Body() dto: AssignTicketDto,
    @CurrentUser() user: JwtUserPayload,
  ) {
    return this.ticketsService.assign(id, dto, user);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Transition ticket status along allowed lifecycle' })
  changeStatus(
    @Param('id') id: string,
    @Body() dto: ChangeTicketStatusDto,
    @CurrentUser() user: JwtUserPayload,
  ) {
    return this.ticketsService.changeStatus(id, dto.status, user);
  }

  @Delete(':id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Delete a ticket' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtUserPayload) {
    return this.ticketsService.remove(id, user);
  }
}