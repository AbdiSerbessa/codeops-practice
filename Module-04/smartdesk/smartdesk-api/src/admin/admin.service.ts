// src/admin/admin.service.ts
import { Injectable, Optional } from '@nestjs/common';
import { AuthService } from '../auth/auth.service.js';
import { type UserRole } from '../auth/decorators/auth.decorators.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { QueueService } from '../realtime/queue.service.js';
import { TicketsService } from '../tickets/tickets.service.js';

@Injectable()
export class AdminService {
  constructor(
    private readonly authService: AuthService,
    private readonly ticketsService: TicketsService,
    @Optional()
    private readonly notificationsService?: NotificationsService,
    @Optional()
    private readonly queueService?: QueueService,
  ) {}

  listUsers() {
    return this.authService.listUsers();
  }

  updateUserRole(userId: string, role: UserRole) {
    return this.authService.updateUserRole(userId, role);
  }

  async getStats() {
    const users = await this.authService.listUsers();
    const { items: tickets } = await this.ticketsService.findAll(
      {
        sub: 'admin-stats',
        email: 'admin@smartdesk.local',
        role: 'ADMIN',
      },
      { page: 1, limit: 10_000 },
    );

    const byStatus = {
      OPEN: tickets.filter((t) => t.status === 'OPEN').length,
      IN_PROGRESS: tickets.filter((t) => t.status === 'IN_PROGRESS').length,
      RESOLVED: tickets.filter((t) => t.status === 'RESOLVED').length,
      CLOSED: tickets.filter((t) => t.status === 'CLOSED').length,
    };

    const byPriority = {
      LOW: tickets.filter((t) => t.priority === 'LOW').length,
      MEDIUM: tickets.filter((t) => t.priority === 'MEDIUM').length,
      HIGH: tickets.filter((t) => t.priority === 'HIGH').length,
      URGENT: tickets.filter((t) => t.priority === 'URGENT').length,
    };

    return {
      users: {
        total: users.length,
        byRole: {
          CUSTOMER: users.filter((u) => u.role === 'CUSTOMER').length,
          AGENT: users.filter((u) => u.role === 'AGENT').length,
          ADMIN: users.filter((u) => u.role === 'ADMIN').length,
        },
      },
      tickets: {
        total: tickets.length,
        byStatus,
        byPriority,
      },
      notifications: this.notificationsService?.getStats() ?? {
        total: 0,
        unread: 0,
      },
      queueJobs: this.queueService?.listJobs(100).length ?? 0,
    };
  }
}