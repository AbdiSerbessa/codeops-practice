import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';

export type RequestWithMeta = Request & {
  requestId?: string;
  user?: { userId?: string; sub?: string; role?: string };
};

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: RequestWithMeta, res: Response, next: NextFunction): void {
    const incomingId = req.header('x-request-id')?.trim();
    const requestId = incomingId || randomUUID().slice(0, 8);

    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    next();
  }
}