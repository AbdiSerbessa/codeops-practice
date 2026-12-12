import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiService } from '../../src/ai/ai.service.js';
import type { JwtUserPayload } from '../../src/auth/decorators/auth.decorators.js';
import type { TicketRecord, TicketsService } from '../../src/tickets/tickets.service.js';

describe('AiService (unit)', () => {
  let service: AiService;
  let ticket: TicketRecord;
  let emitMock: ReturnType<typeof vi.fn>;

  const staffUser: JwtUserPayload = {
    sub: 'admin-1',
    email: 'admin@smartdesk.local',
    role: 'ADMIN',
  };

  beforeEach(() => {
    ticket = {
      id: 'ticket-1',
      subject: 'Invoice double charge',
      description: 'I was charged twice on my subscription and it is broken',
      status: 'OPEN',
      priority: 'MEDIUM',
      category: 'OTHER',
      requesterId: 'cust-1',
      assigneeId: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const ticketsServiceMock = {
      findOne: vi.fn(() => ticket),
      update: vi.fn((_id: string, patch: Partial<TicketRecord>) => {
        ticket = { ...ticket, ...patch };
        return ticket;
      }),
    };

    emitMock = vi.fn();
    const realtimeGatewayMock = {
      server: {
        to: vi.fn(() => ({ emit: emitMock })),
      },
    };

    const configService = new ConfigService({});
    service = new AiService(
      ticketsServiceMock as unknown as TicketsService,
      configService,
      realtimeGatewayMock as never,
    );
  });

  it('analyzes a ticket, reuses cache on identical content, and invalidates on change', async () => {
    const first = await service.analyzeTicket('ticket-1', staffUser);
    expect(first.cached).toBe(false);
    expect(first.source).toBe('mock');
    expect(first.category).toBe('BILLING');
    expect(first.priority).toBe('HIGH');

    const second = await service.analyzeTicket('ticket-1', staffUser);
    expect(second.cached).toBe(true);
    expect(second.contentHash).toBe(first.contentHash);

    ticket.description = 'Updated description: asking for refund on duplicate charge';
    const third = await service.analyzeTicket('ticket-1', staffUser);
    expect(third.cached).toBe(false);
    expect(third.contentHash).not.toBe(first.contentHash);
  });

  it('returns a non-auto-sending draft reply', async () => {
    const reply = await service.suggestReply('ticket-1', staffUser);
    expect(reply.autoSend).toBe(false);
    expect(reply.draftReply).toContain('Invoice double charge');
  });
});
