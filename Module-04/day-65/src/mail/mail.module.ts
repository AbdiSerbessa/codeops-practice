// src/mail/mail.module.ts
import { Module } from '@nestjs/common';
import { BrokenMailerService } from './broken-mailer.service.js';
import { ConsoleMailerService } from './console-mailer.service.js';
import { MAILER_SERVICE } from './mailer.service.js';

const useBrokenMailer = process.env.MAIL_PROVIDER === 'broken';

@Module({
  providers: [
    ConsoleMailerService,
    BrokenMailerService,
    {
      provide: MAILER_SERVICE,
      useClass: useBrokenMailer ? BrokenMailerService : ConsoleMailerService,
    },
  ],
  exports: [MAILER_SERVICE, ConsoleMailerService, BrokenMailerService],
})
export class MailModule {}