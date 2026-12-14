import { Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import type { JwtUserPayload } from '../auth/decorators/auth.decorators.js';
import { TicketsService } from '../tickets/tickets.service.js';
import { QueueService } from './queue.service.js';

type SocketUser = JwtUserPayload;

@WebSocketGateway({
  namespace: '/realtime',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class RealtimeGateway
  implements OnModuleInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly ticketsService: TicketsService,
    private readonly queueService: QueueService,
  ) {}

  onModuleInit(): void {
    this.queueService.registerHandler('TICKET_CREATED', (job) => {
      this.emitTicketEvent('ticket.created', job.payload);
    });
    this.queueService.registerHandler('TICKET_UPDATED', (job) => {
      this.emitTicketEvent('ticket.updated', job.payload);
    });
    this.queueService.registerHandler('COMMENT_ADDED', (job) => {
      this.emitTicketEvent('comment.added', job.payload);
    });
    this.queueService.registerHandler('ATTACHMENT_ADDED', (job) => {
      this.emitTicketEvent('attachment.added', job.payload);
    });
  }

  async handleConnection(client: Socket): Promise<void> {
    const token = this.extractToken(client);
    if (!token) {
      client.disconnect(true);
      return;
    }

    try {
      const secret = this.configService.get<string>('JWT_ACCESS_SECRET');
      const payload = await this.jwtService.verifyAsync<SocketUser>(token, {
        secret,
      });

      client.data.user = payload;
      await client.join(`user:${payload.sub}`);
      await client.join(`role:${payload.role}`);

      client.emit('connected', {
        userId: payload.sub,
        role: payload.role,
        rooms: [`user:${payload.sub}`, `role:${payload.role}`],
      });
    } catch {
      this.logger.warn(`Rejected WebSocket connection ${client.id}: invalid JWT`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    const user = client.data.user as SocketUser | undefined;
    this.logger.debug(
      `Client ${client.id} disconnected${user ? ` (${user.email})` : ''}`,
    );
  }

  @SubscribeMessage('ticket.join')
  async handleJoinTicket(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { ticketId?: string },
  ) {
    const user = client.data.user as SocketUser | undefined;
    if (!user) {
      throw new WsException('Unauthorized');
    }
    if (!data?.ticketId) {
      throw new WsException('ticketId is required');
    }

    try {
      await this.ticketsService.findOne(data.ticketId, user);
    } catch (err) {
      throw new WsException(
        err instanceof Error ? err.message : 'Unable to join ticket room',
      );
    }

    const room = `ticket:${data.ticketId}`;
    await client.join(room);
    return { joined: true, room };
  }

  @SubscribeMessage('ticket.leave')
  async handleLeaveTicket(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { ticketId?: string },
  ) {
    if (!data?.ticketId) {
      throw new WsException('ticketId is required');
    }
    const room = `ticket:${data.ticketId}`;
    await client.leave(room);
    return { left: true, room };
  }

  private emitTicketEvent(eventName: string, payload: Record<string, unknown>): void {
    if (!this.server) {
      return;
    }

    const ticketId =
      typeof payload.ticketId === 'string' ? payload.ticketId : undefined;
    const requesterId =
      typeof payload.requesterId === 'string' ? payload.requesterId : undefined;
    const isInternal = Boolean(payload.isInternal);

    if (ticketId) {
      if (isInternal) {
        this.server.to('role:AGENT').to('role:ADMIN').emit(eventName, payload);
      } else {
        this.server.to(`ticket:${ticketId}`).to('role:AGENT').to('role:ADMIN').emit(eventName, payload);
      }
    }

    if (requesterId && !isInternal) {
      this.server.to(`user:${requesterId}`).emit(eventName, payload);
    }
  }

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim().length > 0) {
      return authToken.replace(/^Bearer\s+/i, '').trim();
    }

    const headerAuth = client.handshake.headers?.authorization;
    if (typeof headerAuth === 'string' && headerAuth.startsWith('Bearer ')) {
      return headerAuth.slice(7).trim();
    }

    return null;
  }
}