// src/comments/comments.module.ts
import { Module,forwardRef} from '@nestjs/common';
import { TicketsModule } from '../tickets/tickets.module.js';
import { CommentsController } from './comments.controller.js';
import { CommentsService } from './comments.service.js';
import { RealtimeModule } from '../realtime/realtime.module.js';

@Module({
  imports: [TicketsModule,forwardRef(() => RealtimeModule),],
  controllers: [CommentsController],
  providers: [CommentsService],
  exports: [CommentsService],
  
})
export class CommentsModule {}