import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { NextFunction, Response } from 'express';
import { RequestWithMeta } from './request-id.middleware.js';

@Injectable()
export class HttpLoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: RequestWithMeta, res: Response, next: NextFunction): void {
    const start = Date.now();
    const { method, originalUrl } = req;

    res.on('finish', () => {
      const durationMs = Date.now() - start;
      const reqId = req.requestId ?? '-';
      this.logger.log(
        `[${reqId}] ${method} ${originalUrl} -> ${res.statusCode} (${durationMs}ms)`,
      );
    });

    next();
  }
}