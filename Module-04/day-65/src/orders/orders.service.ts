// src/orders/orders.service.ts
import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../auth/jwt.strategy.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { Order, OrderStatus } from './order.entity.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from './orders.repository.js';

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @Inject(ORDERS_REPOSITORY)
    private readonly ordersRepo: OrdersRepository,
    private readonly notifications: NotificationsService,
  ) {}

  async createOrder(
    user: AuthenticatedUser,
    body: { restaurantId: string; item: string },
  ): Promise<Order> {
    const order = await this.ordersRepo.create({
      id: randomUUID(),
      customerId: user.id,
      restaurantId: body.restaurantId,
      item: body.item,
      status: 'pending',
    });

    void this.notifications.orderPlaced({ order }).catch((err: unknown) => {
      this.logger.error({
        event: 'order.confirmation_notification_failed',
        orderId: order.id,
        error: err instanceof Error ? err.message : String(err),
      });
    });

    return order;
  }

  findAll(): Promise<Order[]> {
    return this.ordersRepo.findAll();
  }

  delete(id: string): Promise<void> {
    return this.ordersRepo.delete(id);
  }

  updateStatus(id: string, status: OrderStatus): Promise<Order> {
    return this.ordersRepo.updateStatus(id, status);
  }
}