// src/mail/console-mailer.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { MailerService, MailMessage } from './mailer.service.js';

export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  if (!domain) return '***';
  const prefix = local.slice(0, 2);
  return `${prefix}***@${domain}`;
}

@Injectable()
export class ConsoleMailerService implements MailerService {
  private readonly logger = new Logger(ConsoleMailerService.name);
  private readonly outDir = join(process.cwd(), 'tmp', 'mail');

  async send(message: MailMessage): Promise<void> {
    await mkdir(this.outDir, { recursive: true });
    const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.html`;
    const filePath = join(this.outDir, safeName);

    await writeFile(filePath, message.html, 'utf8');

    this.logger.log({
      event: 'mail.sent',
      to: maskEmail(message.to),
      subject: message.subject,
      previewFile: filePath,
    });
  }
}