
import { Module,forwardRef } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TicketsModule } from '../tickets/tickets.module.js';
import { QueueController } from './queue.controller.js';
import { QueueService } from './queue.service.js';
import { RealtimeGateway } from './realtime.gateway.js';

@Module({
  imports: [JwtModule.register({}),forwardRef(() => TicketsModule)],
  controllers: [QueueController],
  providers: [QueueService, RealtimeGateway],
  exports: [QueueService, RealtimeGateway],
})
export class RealtimeModule {}