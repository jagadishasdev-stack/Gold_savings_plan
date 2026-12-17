import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ThrottlerException } from '@nestjs/throttler';
import type { Response } from 'express';
import { RequestContext } from '../context/request-context';

interface ErrorBody {
  success: false;
  message: string;
  code: string;
  errors: unknown[];
  details?: unknown;
  requestId?: string;
}

/**
 * Converts every error into the standard error envelope. Internal details
 * (stack traces, SQL, Prisma meta) are logged but never returned to clients.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const requestId = RequestContext.get()?.requestId;
    const { status, body } = this.toResponse(exception);
    body.requestId = requestId;

    if (status >= 500) {
      this.logger.error({ err: exception, requestId }, exception instanceof Error ? exception.message : 'Unhandled error');
    }
    if (!res.headersSent) res.status(status).json(body);
  }

  private toResponse(exception: unknown): { status: number; body: ErrorBody } {
    if (exception instanceof ThrottlerException) {
      return {
        status: HttpStatus.TOO_MANY_REQUESTS,
        body: { success: false, code: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment and try again.', errors: [] },
      };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse() as any;
      const message =
        typeof response === 'string' ? response : Array.isArray(response?.message) ? response.message.join(', ') : response?.message ?? exception.message;
      return {
        status,
        body: {
          success: false,
          code: response?.code ?? HttpStatus[status] ?? 'ERROR',
          message: status >= 500 ? 'Something went wrong. Please try again.' : message,
          errors: response?.errors ?? [],
          ...(response?.details ? { details: response.details } : {}),
        },
      };
    }
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return { status: 409, body: { success: false, code: 'DUPLICATE', message: 'A record with these details already exists.', errors: [] } };
      }
      if (exception.code === 'P2025') {
        return { status: 404, body: { success: false, code: 'NOT_FOUND', message: 'The requested record was not found.', errors: [] } };
      }
      if (exception.code === 'P2034') {
        return { status: 409, body: { success: false, code: 'CONCURRENT_UPDATE', message: 'This record was updated at the same time. Please retry.', errors: [] } };
      }
    }
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { success: false, code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.', errors: [] },
    };
  }
}
