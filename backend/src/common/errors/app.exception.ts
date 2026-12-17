import { HttpException, HttpStatus } from '@nestjs/common';

export interface FieldError {
  field: string;
  messages: string[];
}

/** Domain error with a stable machine-readable `code` for clients. */
export class AppException extends HttpException {
  constructor(
    public readonly code: string,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    public readonly errors: FieldError[] = [],
    public readonly details?: Record<string, unknown>,
  ) {
    super({ code, message, errors, details }, status);
  }

  static notFound(entity: string) {
    return new AppException(`${entity.toUpperCase().replace(/\s+/g, '_')}_NOT_FOUND`, `${entity} not found`, HttpStatus.NOT_FOUND);
  }

  static forbidden(message = 'You do not have permission to perform this action') {
    return new AppException('FORBIDDEN', message, HttpStatus.FORBIDDEN);
  }

  static conflict(code: string, message: string) {
    return new AppException(code, message, HttpStatus.CONFLICT);
  }

  static unprocessable(code: string, message: string, details?: Record<string, unknown>) {
    return new AppException(code, message, HttpStatus.UNPROCESSABLE_ENTITY, [], details);
  }
}
