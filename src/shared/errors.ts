export type ErrorCode =
  | "MISSING_FILES"
  | "TOO_MANY_FILES"
  | "INVALID_FILE_TYPE"
  | "INVALID_INPUT"
  | "FILE_TOO_LARGE"
  | "PAYLOAD_TOO_LARGE"
  | "MISSING_API_KEY"
  | "INVALID_API_KEY"
  | "TURNSTILE_FAILED"
  | "DAILY_LIMIT_EXCEEDED"
  | "RATE_LIMIT_UNAVAILABLE"
  | "RATE_LIMITED"
  | "REQUEST_ABORTED"
  | "UPSTREAM_TIMEOUT"
  | "UPSTREAM_ERROR";

export interface ErrorDetails {
  retryAfterSeconds?: number;
  limit?: number;
  scope?: "transcribe" | "refine";
  keySource?: "shared" | "byok";
}

export interface ErrorResponseBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: ErrorDetails;
  };
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: ErrorDetails;

  constructor(
    code: ErrorCode,
    status: number,
    message: string,
    options?: { cause?: unknown; details?: ErrorDetails },
  ) {
    super(message, options);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.details = options?.details;
  }
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

export function toErrorResponseBody(error: AppError): ErrorResponseBody {
  return {
    error: {
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    },
  };
}
