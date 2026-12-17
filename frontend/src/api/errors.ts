export interface FieldError {
  field: string;
  messages: string[];
}

/** Normalised API / network error used across the app. */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly errors: FieldError[] = [],
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isNetwork() {
    return this.code === 'NETWORK_ERROR';
  }

  get isAuth() {
    return this.status === 401;
  }
}

export const GENERIC_ERROR = 'Something went wrong. Please try again.';

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message || GENERIC_ERROR;
  return GENERIC_ERROR;
}
