import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { RequestWithMeta } from '../middleware/request-id.middleware.js';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<RequestWithMeta>();
    const res = ctx.getResponse<Response>();

    const requestId = req.requestId ?? 'unknown';
    const path = req.originalUrl || req.url;
    const timestamp = new Date().toISOString();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = ['Internal server error'];
    let error = 'Internal Server Error';

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const payload = exception.getResponse();

      if (typeof payload === 'string') {
        message = payload;
        error = exception.name.replace(/Exception$/, '');
      } else if (payload && typeof payload === 'object') {
        const obj = payload as Record<string, unknown>;
        message = (obj.message as string | string[]) ?? exception.message;
        error = (obj.error as string) ?? HttpStatus[statusCode] ?? 'Error';
      }
    }

    if (statusCode >= 500) {
      this.logger.error(
        `[${requestId}] ${req.method} ${path} -> ${statusCode}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
      message = 'Internal server error';
      error = 'Internal Server Error';
    } else {
      this.logger.warn(
        `[${requestId}] ${req.method} ${path} -> ${statusCode}: ${JSON.stringify(message)}`,
      );
    }

    res.status(statusCode).json({
      statusCode,
      message,
      error,
      path,
      timestamp,
      requestId,
    });
  }
}