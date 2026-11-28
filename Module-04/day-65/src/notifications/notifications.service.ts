// src/notifications/notifications.service.ts
import { Inject, Injectable, Logger } from '@nestjs/common';
import { maskEmail } from '../mail/console-mailer.service.js';
import { MAILER_SERVICE, type MailerService } from '../mail/mailer.service.js';
import type { Order } from '../orders/order.entity.js';
import { USERS_REPOSITORY, type UsersRepository } from '../users/users.repository.js';
import { renderOrderConfirmedEmail } from './order-confirmed.template.js';

export interface OrderPlacedInput {
  order: Order;
  restaurantName?: string;
  totalEtb?: number;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly sentKeys = new Set<string>();

  constructor(
    @Inject(MAILER_SERVICE)
    private readonly mailer: MailerService,
    @Inject(USERS_REPOSITORY)
    private readonly usersRepo: UsersRepository,
  ) {}

  async orderPlaced(input: OrderPlacedInput): Promise<void> {
    const { order } = input;
    const idempotencyKey = `order-confirmed:${order.id}`;

    if (this.sentKeys.has(idempotencyKey)) {
      this.logger.debug({
        event: 'notification.duplicate_skipped',
        idempotencyKey,
      });
      return;
    }

    const customer = await this.usersRepo.findById(order.customerId);
    if (!customer?.email) {
      this.logger.warn({
        event: 'notification.missing_recipient',
        orderId: order.id,
      });
      return;
    }

    const appUrl = process.env.APP_URL ?? 'http://localhost:3000';
    const restaurantName = input.restaurantName ?? `Restaurant ${order.restaurantId}`;
    const totalEtb = input.totalEtb ?? 250;

    const message = renderOrderConfirmedEmail({
      orderId: order.id,
      restaurantName,
      item: order.item,
      totalEtb,
      appUrl,
    });

    await this.mailer.send({
      to: customer.email,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });

    this.sentKeys.add(idempotencyKey);
    this.logger.log({
      event: 'notification.order_confirmed_sent',
      to: maskEmail(customer.email),
      idempotencyKey,
    });
  }
}