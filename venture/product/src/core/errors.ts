// Every refusal has a code for programs and a sentence that says what to do next.
export type ErrorCode =
  | "UNAUTHENTICATED" | "SECOND_STEP" | "FORBIDDEN" | "NOT_FOUND" | "INVALID_INPUT" | "CONFLICT" | "IDEMPOTENCY_CONFLICT"
  | "EXPIRED" | "PAYMENT_REQUIRED" | "STOPPED" | "RATE_LIMITED" | "UNAVAILABLE";

export class AppError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
  }
}
/** A person must give a code for this one action. Our pages ask for it, send it with `action`, and try again. */
export class CodeNeeded extends AppError {
  readonly action: string; readonly what: string;
  constructor(action: string, what: string) {
    super("SECOND_STEP", `Enter a code from your authenticator app to ${what}. Each code is for one action.`);
    this.action = action;
    this.what = what;
  }
}
export const HTTP_STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401, SECOND_STEP: 403, FORBIDDEN: 403, NOT_FOUND: 404, INVALID_INPUT: 400, CONFLICT: 409, IDEMPOTENCY_CONFLICT: 409,
  EXPIRED: 410, PAYMENT_REQUIRED: 402, STOPPED: 503, RATE_LIMITED: 429, UNAVAILABLE: 503,
};
