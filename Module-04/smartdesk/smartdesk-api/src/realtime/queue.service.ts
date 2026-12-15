import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

export type QueueJobType =
  | 'TICKET_CREATED'
  | 'TICKET_UPDATED'
  | 'COMMENT_ADDED'
  | 'ATTACHMENT_ADDED';

export type QueueJobStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export type QueueJobRecord<TPayload = Record<string, unknown>> = {
  id: string;
  type: QueueJobType;
  payload: TPayload;
  status: QueueJobStatus;
  attempts: number;
  maxAttempts: number;
  error: string | null;
  createdAt: string;
  processedAt: string | null;
};

type JobHandler<TPayload = Record<string, unknown>> = (
  job: QueueJobRecord<TPayload>,
) => Promise<void> | void;

@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly jobs = new Map<string, QueueJobRecord>();
  private readonly pendingIds: string[] = [];
  private readonly handlers = new Map<QueueJobType, JobHandler[]>();
  private timer: NodeJS.Timeout | null = null;
  private isDraining = false;

  constructor() {
    this.timer = setInterval(() => {
      void this.drain();
    }, 50);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  registerHandler<TPayload = Record<string, unknown>>(
    type: QueueJobType,
    handler: JobHandler<TPayload>,
  ): void {
    const existing = this.handlers.get(type) ?? [];
    existing.push(handler as JobHandler);
    this.handlers.set(type, existing);
  }

  enqueue<TPayload extends Record<string, unknown>>(
    type: QueueJobType,
    payload: TPayload,
    maxAttempts = 3,
  ): QueueJobRecord<TPayload> {
    const job: QueueJobRecord<TPayload> = {
      id: randomUUID(),
      type,
      payload,
      status: 'QUEUED',
      attempts: 0,
      maxAttempts,
      error: null,
      createdAt: new Date().toISOString(),
      processedAt: null,
    };

    this.jobs.set(job.id, job);
    this.pendingIds.push(job.id);
    queueMicrotask(() => {
      void this.drain();
    });

    return job;
  }

  listJobs(limit = 50): QueueJobRecord[] {
    return Array.from(this.jobs.values())
      .slice(-Math.max(1, Math.min(limit, 200)))
      .reverse();
  }

  getJob(id: string): QueueJobRecord | undefined {
    return this.jobs.get(id);
  }

  async drain(): Promise<void> {
    if (this.isDraining) {
      return;
    }
    this.isDraining = true;

    try {
      while (this.pendingIds.length > 0) {
        const nextId = this.pendingIds.shift();
        if (!nextId) {
          continue;
        }

        const job = this.jobs.get(nextId);
        if (!job) {
          continue;
        }

        job.status = 'PROCESSING';
        job.attempts += 1;

        const typeHandlers = this.handlers.get(job.type) ?? [];
        try {
          for (const handler of typeHandlers) {
            await handler(job);
          }
          job.status = 'COMPLETED';
          job.error = null;
          job.processedAt = new Date().toISOString();
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Unknown queue processing error';
          if (job.attempts < job.maxAttempts) {
            job.status = 'QUEUED';
            job.error = message;
            this.pendingIds.push(job.id);
          } else {
            job.status = 'FAILED';
            job.error = message;
            job.processedAt = new Date().toISOString();
            this.logger.error(`Queue job ${job.id} (${job.type}) failed: ${message}`);
          }
        }
      }
    } finally {
      this.isDraining = false;
    }
  }
}