import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { RequestWithMeta } from '../middleware/request-id.middleware.js';

const SENSITIVE_KEYS = new Set([
  'password',
  'token',
  'accesstoken',
  'refreshtoken',
  'authorization',
  'secret',
]);

export function redactSensitive(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item));
  }
  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        result[key] = '[REDACTED]';
      } else {
        result[key] = redactSensitive(val);
      }
    }
    return result;
  }
  return value;
}

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(LoggingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest<RequestWithMeta>();
    const start = Date.now();
    const userId = req.user?.userId ?? req.user?.sub ?? 'anonymous';
    const handlerName = `${context.getClass().name}.${context.getHandler().name}`;

    this.logger.debug(
      `[${req.requestId ?? '-'}] ${handlerName} payload=${JSON.stringify(redactSensitive(req.body))}`,
    );

    return next.handle().pipe(
      tap({
        next: () => {
          const durationMs = Date.now() - start;
          this.logger.log(
            `[${req.requestId ?? '-'}] ${handlerName} userId=${userId} completed in ${durationMs}ms`,
          );
        },
        error: () => {
          const durationMs = Date.now() - start;
          this.logger.warn(
            `[${req.requestId ?? '-'}] ${handlerName} userId=${userId} failed after ${durationMs}ms`,
          );
        },
      }),
    );
  }
}