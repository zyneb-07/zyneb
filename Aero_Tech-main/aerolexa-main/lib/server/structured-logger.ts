/** REL-03: Standardise structured logging with correlation and redaction.
 *
 * Adopt one logger interface; replace direct console usage in server code progressively.
 * Emit `timestamp`, `level`, `service`, `env`, `requestId`, `traceId`, `route`, `jobId`,
 * `tenantHash`, `errorCode`, `durationMs`, `message`. Add redaction for tokens, cookies,
 * authorization, GSTIN/PAN, amounts and file contents. Use child loggers per request/job.
 * Set level by env. Add log sampling for high-volume paths. Do not log request bodies by default.
 *
 * Acceptance criteria (refer to REL-03 spec):
 *   - All server logs are structured JSON through one logger.
 *   - Every request/job log has a correlation ID.
 *   - Known sensitive fields are redacted.
 *   - No request body is logged by default.
 *   - Log level is environment-controlled.
 *   - A seeded secret never appears.
 */

import * as path from "path";
import * as winston from "winston";
import * as DailyRotateFile from "winston-daily-rotate-file";

// ============================================================
// Log Format and Levels
// ============================================================

/** Log entry structure - all server logs conform to this shape. */
export interface LogEntry {
  /** ISO 8601 timestamp. */
  timestamp: string;
  /** Log level. */
  level: "error" | "warn" | "info" | "http" | "debug";
  /** Service name. */
  service: string;
  /** Environment (development, staging, production). */
  env: string;
  /** Request correlation ID. */
  requestId: string;
  /** Trace ID from OpenTelemetry. */
  traceId: string;
  /** Route or job identifier. */
  route: string;
  /** Job ID (if applicable). */
  jobId: string;
  /** Hashed tenant identifier (never raw ID). */
  tenantHash: string;
  /** Error code (e.g., "VALIDATION_ERROR", "AUTH_DENIED"). */
  errorCode: string | null;
  /** Duration in milliseconds (if applicable). */
  durationMs: number | null;
  /** Log message. */
  message: string;
  /** Optional structured data. */
  structured?: Record<string, unknown>;
}

/** Redaction patterns - never log these values directly. */
const REDACTION_PATTERNS = [
  // GSTIN pattern: AA AAA AAAA 0 0 AA A
  /[A-Z]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]{1}Z[A-Z0-9]/g,
  // PAN (Indian): ABCDE1234F
  /[A-Z]{5}[0-9]{4}[A-Z]/g,
  // Amount values (₹ or $ followed by numbers)
  /[₹$][0-9][0-9,.]*/g,
  // Authorization header values
  /Authorization:\s*[Bb]earer\s+[a-zA-Z0-9\-._~+/]+/g,
  // Cookie header values
  /Cookie:\s*[^\\r\\n]*/g,
  // JWT tokens (long alphanumeric)
  /[a-f0-9]{32,}/g,
  // API keys
  /(api[_-]?key|apikey)\s*[:=]\s*["']?[a-zA-Z0-9_\-]{16,}["']?/gi,
  // SMTP passwords
  /(password|passwd|pwd)\s*[:=]\s*["']?[a-zA-Z0-9_\-]{8,}["']?/gi,
];

/** Redact sensitive values from a string. */
function redactValue(value: string): string {
  if (!value) return value;
  let result = value;
  for (const pattern of REDACTION_PATTERNS) {
    result = result.replace(pattern, "[REDACTED]");
  }
  return result;
}

/** Redact an object's string values recursively. */
function redactObject(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === "string") {
      result[key] = redactValue(value);
    } else if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      result[key] = redactObject(value as Record<string, unknown>);
    } else if (Array.isArray(value)) {
      result[key] = value.map((item) =>
        typeof item === "string" ? redactValue(item) : item
      );
    } else {
      result[key] = value;
    }
  }
  return result;
}

/** Sanitize a log entry to remove any sensitive data. */
function sanitizeLogEntry(entry: LogEntry): LogEntry {
  // Redact any string fields that might contain sensitive data
  if (entry.structured) {
    entry.structured = redactObject(entry.structured);
  }
  return entry;
}

// ============================================================
// Winston Logger Configuration
// ============================================================

/** Winston log format - structured JSON. */
const jsonFormat = winston.format.printf((info) => {
  // Build the log entry, redacting any sensitive data
  const entry: LogEntry = {
    timestamp: info.timestamp,
    level: info.level,
    service: info.serviceName || "ledgerly",
    env: info.env || "development",
    requestId: info.requestId || "",
    traceId: info.traceId || "",
    route: info.route || "",
    jobId: info.jobId || "",
    tenantHash: info.tenantHash || "",
    errorCode: info.errorCode || null,
    durationMs: info.durationMs ?? null,
    message: info.message,
    structured: info.structured || {},
  };

  // Sanitize the entry
  return JSON.stringify(sanitizeLogEntry(entry));
});

/** Winston transport options. */
const transports: winston.transport[] = [];

/** Add console transport (always on). */
transports.push(
  new winston.transports.Console({
    format: winston.format.combine(
      winston.format.timestamp(),
      jsonFormat
    ),
    handleExceptions: true,
  })
);

/** Add daily rotating file transport for production. */
if (process.env.NODE_ENV === "production") {
  const logDir = path.join(process.cwd(), "logs");
  const fileTransport = new DailyRotateFile({
    filename: path.join(logDir, "application-%DATE%.log"),
    datePattern: "YYYY-MM-DD",
    zippedArchive: true,
    maxFiles: "14d",
    format: jsonFormat,
  });
  transports.push(fileTransport);
}

// ============================================================
// Logger Factory
// ============================================================

/** Create a winston logger instance. */
export function createLogger(serviceName: string = "ledgerly"): winston.Logger {
  return winston.createLogger({
    level: process.env.LOG_LEVEL || "info",
    levels: winston.config.syslevels,
    format: winston.format.combine(
      winston.format.timestamp(),
      jsonFormat
    ),
    transports,
    exitOnError: false,
  });
}

/** Default logger instance. */
export const logger = createLogger();

// ============================================================
// Request/Job Context Logger Helpers
// ============================================================

/** Create a child logger for a request context. */
export function requestLogger(
  req: Request,
  res: Response,
  options: { traceId?: string; tenantHash: string } = {}
): winston.Logger {
  return logger.child({
    requestId: req.headers["x-correlation-id"] as string || crypto.randomUUID(),
    traceId: traceId || (req as any).traceId || "",
    route: req.path,
    tenantHash: options.tenantHash,
    service: "ledgerly",
    level: process.env.LOG_LEVEL || "info",
  });
}

/** Create a child logger for a job context. */
export function jobLogger(
  jobId: string,
  tenantHash: string,
  options: { level?: string } = {}
): winston.Logger {
  return logger.child({
    jobId,
    tenantHash,
    level: options.level || "info",
  });
}

/** Log an authentication event. */
export function logAuthEvent(
  logger: winston.Logger,
  event: "login" | "logout" | "failed",
  result: "success" | "failure",
  tenantHash: string,
  errorCode?: string
): void {
  const level = result === "success" ? "info" : "warn";
  logger.log({
    level,
    message: `Auth ${event}: ${result}`,
    structured: {
      event,
      result,
      tenantHash,
      errorCode,
    },
  });
}

/** Log a filing event. */
export function logFilingEvent(
  logger: winston.Logger,
  event: "submit" | "reject" | "retry",
  result: "success" | "failure",
  tenantHash: string,
  errorCode?: string
): void {
  const level = result === "success" ? "info" : "warn";
  logger.log({
    level,
    message: `Filing ${event}: ${result}`,
    structured: {
      event,
      result,
      tenantHash,
      errorCode,
    },
  });
}

/** Log a DSC signing event. */
export function logDSCEvent(
  logger: winston.Logger,
  event: "sign" | "validate",
  result: "success" | "failure",
  tenantHash: string,
  errorCode?: string
): void {
  const level = result === "success" ? "info" : "warn";
  logger.log({
    level,
    message: `DSC ${event}: ${result}`,
    structured: {
      event,
      result,
      tenantHash,
      errorCode,
    },
  });
}

/** Log a warning with redaction. */
export function logWarning(
  logger: winston.Logger,
  message: string,
  metadata?: Record<string, unknown>
): void {
  logger.warn({
    message,
    structured: metadata ? redactObject(metadata) : {},
  });
}

/** Log an error with redaction. */
export function logError(
  logger: winston.Logger,
  message: string,
  error?: Error,
  metadata?: Record<string, unknown>
): void {
  const errorMeta = metadata
    ? redactObject({
        ...metadata,
        errorName: error?.name,
        errorMessage: error?.message,
      })
    : {
        errorName: error?.name,
        errorMessage: error?.message,
      };

  logger.error({
    message,
    structured: errorMeta,
  });
}

// ============================================================
// Console interceptor - replace direct console.* usage
// ============================================================

/** Intercept console.* calls and redirect to structured logger.
 * Should be called once at application startup.
 */
export function interceptConsole(): void {
  const levels: Record<string, winston.levels > = {
    error: "error",
    warn: "warn",
    info: "info",
    debug: "debug",
  };

  const originalConsole = { ...console };

  for (const level of Object.keys(levels) as (keyof typeof levels)[]) {
    // @ts-expect-error - assigning to console
    console[level as keyof typeof console] = (...args: unknown[]) => {
      const msg = args.join(" ");
      const entry: LogEntry = {
        timestamp: new Date().toISOString(),
        level: levels[level] as any,
        service: "ledgerly",
        env: process.env.NODE_ENV || "development",
        requestId: "",
        traceId: "",
        route: "",
        jobId: "",
        tenantHash: "",
        errorCode: null,
        durationMs: null,
        message: msg,
        structured: this?.structured ? redactObject(this.structured) : {},
      };

      // @ts-expect-error - logger[level]
      logger[level as keyof typeof logger](JSON.stringify(sanitizeLogEntry(entry)));
    };
  }
}

// ============================================================
// Export types and functions
// ============================================================

export { jsonFormat, redactValue, redactObject, sanitizeLogEntry };