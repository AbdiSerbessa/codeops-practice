import { Module,forwardRef } from '@nestjs/common';
import { TicketsController } from './tickets.controller.js';
import { TicketsService } from './tickets.service.js';
import { RealtimeModule } from '../realtime/realtime.module.js';

@Module({
  imports: [TicketsModule, forwardRef(() => RealtimeModule)],
  controllers: [TicketsController],
  providers: [TicketsService],
  exports: [TicketsService],
})
export class TicketsModule {}