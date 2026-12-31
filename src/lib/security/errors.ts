import { NextResponse } from "next/server";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(message: string, statusCode = 500, code = "INTERNAL_ERROR", details?: Record<string, unknown>) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required.") {
    super(message, 401, "UNAUTHORIZED");
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action.") {
    super(message, 403, "FORBIDDEN");
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Requested resource was not found.") {
    super(message, 404, "NOT_FOUND");
  }
}

export class ValidationError extends AppError {
  constructor(message = "Invalid request input.", details?: Record<string, unknown>) {
    super(message, 400, "VALIDATION_ERROR", details);
  }
}

export class QuotaExceededError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 429, "QUOTA_EXCEEDED", details);
  }
}

export class RateLimitError extends AppError {
  constructor(retryAfterSeconds = 60) {
    super("Too many requests. Please slow down and try again.", 429, "RATE_LIMITED", { retryAfterSeconds });
  }
}

export class ServiceNotConfiguredError extends AppError {
  constructor(service: string) {
    super(`${service} is not configured in this environment.`, 503, "SERVICE_NOT_CONFIGURED", { service });
  }
}

/**
 * Converts unknown thrown errors into safe JSON API responses without leaking
 * stack traces, secrets, tokens, or raw database internals.
 */
export function handleApiError(error: unknown) {
  if (error instanceof AppError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      },
      { status: error.statusCode }
    );
  }

  console.error("[API_ERROR]", error instanceof Error ? { name: error.name, message: error.message } : "Unknown error");

  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred. Please try again later.",
      },
    },
    { status: 500 }
  );
}
