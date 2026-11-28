// src/orders/orders.module.ts
import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { InMemoryOrdersRepository } from './in-memory-orders.repository.js';
import { OrderPolicyGuard } from './order-policy.guard.js';
import { OrdersController } from './orders.controller.js';
import { ORDERS_REPOSITORY } from './orders.repository.js';
import { OrdersSeed } from './orders.seed.js';
import { OrdersService } from './orders.service.js';

@Module({
  imports: [NotificationsModule],
  controllers: [OrdersController],
  providers: [
    { provide: ORDERS_REPOSITORY, useClass: InMemoryOrdersRepository },
    OrdersService,
    OrdersSeed,
    OrderPolicyGuard,
  ],
  exports: [ORDERS_REPOSITORY, OrdersService],
})
export class OrdersModule {}