
// src/mail/broken-mailer.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { maskEmail } from './console-mailer.service.js';
import type { MailerService, MailMessage } from './mailer.service.js';

@Injectable()
export class BrokenMailerService implements MailerService {
  private readonly logger = new Logger(BrokenMailerService.name);

  async send(message: MailMessage): Promise<void> {
    this.logger.warn({
      event: 'mail.broken_attempt',
      to: maskEmail(message.to),
      subject: message.subject,
    });
    throw new Error('Simulated mail provider outage');
  }
}