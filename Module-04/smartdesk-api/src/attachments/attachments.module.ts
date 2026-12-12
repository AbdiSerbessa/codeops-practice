import { Module,forwardRef } from '@nestjs/common';
import { TicketsModule } from '../tickets/tickets.module.js';
import { AttachmentsController } from './attachments.controller.js';
import { AttachmentsService } from './attachments.service.js';
import { RealtimeModule } from '../realtime/realtime.module.js';

@Module({
  imports: [TicketsModule,forwardRef(() => RealtimeModule)],
  controllers: [AttachmentsController],
  providers: [AttachmentsService],
  exports: [AttachmentsService],
})
export class AttachmentsModule {}