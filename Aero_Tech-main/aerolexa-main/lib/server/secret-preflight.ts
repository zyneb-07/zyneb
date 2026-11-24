/**
 * Secret and configuration preflight (OPS-08).
 *
 * Validates PRESENCE, FORMAT, placeholder-ness and file permissions without
 * ever returning or printing a secret value. Findings carry the variable NAME
 * and a remedy only, so the output is safe to store as a release artifact.
 *
 * Format rules are intentionally conservative: they catch typos (truncated hex,
 * wrong prefix, embedded whitespace) without pretending to validate a provider's
 * full credential grammar.
 */

import { statSync } from "node:fs";

export type SecretLevel = "ok" | "warn" | "error";

export interface SecretFinding {
  name: string;
  level: SecretLevel;
  message: string;
  remedy?: string;
}

export interface SecretPreflightReport {
  ok: boolean;
  findings: SecretFinding[];
}

type Env = Record<string, string | undefined>;

interface Rule {
  /** Required when this predicate is true. Defaults to "always optional". */
  required?: (env: Env) => boolean;
  /** Returns an error message for an invalid value; never echo the value. */
  format?: (value: string) => string | null;
  /** Reject obvious placeholders in every profile. */
  allowPlaceholder?: boolean;
}

const HEX_32 = /^[0-9a-f]{64}$/i;
const PLACEHOLDER = /change[-_ ]?me|example\.com|local-compose|replace[-_]?me|your[-_]?secret|placeholder|^test[-_]/i;

const RULES: Record<string, Rule> = {
  AUTH_SECRET: {
    required: () => true,
    format: (value) =>
      HEX_32.test(value)
        ? null
        : value.length >= 32
          ? null
          : "must be at least 32 characters (64 hex characters is recommended)",
  },
  S3_ACCESS_KEY_ID: {
    required: (env) => (env.LEDGERLY_STORAGE ?? env.AEROLEXA_STORAGE) === "s3",
    format: (value) => (/\s/.test(value) ? "must not contain whitespace" : null),
  },
  S3_SECRET_ACCESS_KEY: {
    required: (env) => (env.LEDGERLY_STORAGE ?? env.AEROLEXA_STORAGE) === "s3",
    format: (value) => (/\s/.test(value) ? "must not contain whitespace" : null),
  },
  S3_BUCKET: {
    required: (env) => (env.LEDGERLY_STORAGE ?? env.AEROLEXA_STORAGE) === "s3",
    format: (value) => (/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(value) ? null : "must be a valid S3 bucket name"),
  },
  SMTP_PASS: {
    required: (env) => (env.MAIL_TRANSPORT ?? "console") === "smtp" && Boolean((env.SMTP_USER ?? "").trim()),
  },
  RAZORPAY_KEY_ID: {
    required: (env) => Boolean((env.RAZORPAY_KEY_ID ?? "").trim()),
    format: (value) => (/^rzp_(live|test)_/.test(value) ? null : "must start with rzp_live_ or rzp_test_"),
  },
  RAZORPAY_KEY_SECRET: {
    required: (env) => Boolean((env.RAZORPAY_KEY_ID ?? "").trim()),
  },
  RAZORPAY_WEBHOOK_SECRET: {
    required: (env) => Boolean((env.RAZORPAY_KEY_ID ?? "").trim()),
  },
  FILING_SIGNING_TOKEN: {
    required: (env) => Boolean((env.FILING_SIGNING_URL ?? "").trim()),
  },
  FILING_SIGNING_USER: {
    required: (env) => Boolean((env.FILING_SIGNING_URL ?? "").trim()),
  },
  FILING_IRP_CLIENT_SECRET: {
    required: (env) => Boolean((env.FILING_IRP_CLIENT_ID ?? "").trim()),
  },
  FILING_EFILING_CLIENT_SECRET: {
    required: (env) => Boolean((env.FILING_EFILING_CLIENT_ID ?? "").trim()),
  },
  TWILIO_AUTH_TOKEN: {
    required: (env) => (env.SMS_TRANSPORT ?? "console") === "twilio",
    format: (value) => (/^[0-9a-f]{32}$/i.test(value) ? null : "should be a 32-character hex token"),
  },
  SUPABASE_SERVICE_ROLE_KEY: {
    required: () => false,
    format: (value) =>
      value.startsWith("eyJ") || value.length >= 32 ? null : "does not look like a Supabase service-role key",
  },
};

/** File-based secrets/certificates that must not be group/world readable. */
const FILE_SECRETS = ["NODE_EXTRA_CA_CERTS", "TLS_KEY_FILE", "TLS_CERT_FILE"];

function checkPermissions(name: string, filePath: string): SecretFinding {
  try {
    const mode = statSync(filePath).mode & 0o777;
    if ((mode & 0o077) !== 0) {
      return {
        name,
        level: "warn",
        message: `file is mode ${mode.toString(8)}; group/other can read it`,
        remedy: `chmod 600 ${filePath} and mount it from the secret manager, not a ConfigMap.`,
      };
    }
    return { name, level: "ok", message: "file is private (no group/other bits)" };
  } catch {
    return {
      name,
      level: "warn",
      message: "file referenced by the environment is not readable by this process",
      remedy: `Verify the mount path and file permissions for ${filePath}.`,
    };
  }
}

export function validateSecrets(env: Env = process.env): SecretPreflightReport {
  const findings: SecretFinding[] = [];

  for (const [name, rule] of Object.entries(RULES)) {
    const raw = env[name];
    const value = (raw ?? "").trim();
    const required = rule.required ? rule.required(env) : false;

    if (!value) {
      if (required) {
        findings.push({
          name,
          level: "error",
          message: "is required by the selected deployment profile but is not set",
          remedy: `Provide ${name} from the secret manager (never commit it or template it into values).`,
        });
      }
      continue;
    }

    if (PLACEHOLDER.test(value)) {
      findings.push({
        name,
        level: env.DEPLOYMENT_PROFILE === "production" ? "error" : "warn",
        message: "contains a placeholder value",
        remedy: `Replace ${name} with a real credential before deploying.`,
      });
      continue;
    }

    if (rule.format) {
      const problem = rule.format(value);
      if (problem) {
        // A malformed credential is fatal in production (the deploy gate). In
        // development it is a warning so a local .env with a provider's sample
        // token still lets the app run.
        findings.push({
          name,
          level: env.DEPLOYMENT_PROFILE === "production" ? "error" : "warn",
          message: problem,
          remedy: `Correct the format of ${name} (the value is never printed).`,
        });
        continue;
      }
    }

    findings.push({ name, level: "ok", message: "present and well-formed" });
  }

  for (const name of FILE_SECRETS) {
    const filePath = (env[name] ?? "").trim();
    if (!filePath) continue;
    findings.push(checkPermissions(name, filePath));
  }

  // Mutual consistency: a live filing gateway needs both halves of each pair.
  const pairs: Array<[string, string]> = [
    ["FILING_IRP_CLIENT_ID", "FILING_IRP_CLIENT_SECRET"],
    ["FILING_EFILING_CLIENT_ID", "FILING_EFILING_CLIENT_SECRET"],
    ["S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"],
  ];
  for (const [a, b] of pairs) {
    const hasA = Boolean((env[a] ?? "").trim());
    const hasB = Boolean((env[b] ?? "").trim());
    if (hasA !== hasB) {
      findings.push({
        name: hasA ? b : a,
        level: "error",
        message: `is missing while its pair (${hasA ? a : b}) is set`,
        remedy: `Set both ${a} and ${b}, or neither.`,
      });
    }
  }

  return {
    ok: findings.every((finding) => finding.level !== "error"),
    findings,
  };
}

/** Human report; names and messages only. */
export function formatSecretReport(report: SecretPreflightReport): string {
  const lines = report.findings.map((finding) => {
    const marker = finding.level === "error" ? "FAIL" : finding.level === "warn" ? "WARN" : "OK  ";
    return `[${marker}] ${finding.name}: ${finding.message}${finding.remedy ? `\n       fix: ${finding.remedy}` : ""}`;
  });
  const errors = report.findings.filter((finding) => finding.level === "error").length;
  lines.push("", `${report.ok ? "Secret preflight passed" : "Secret preflight BLOCKED"} — ${errors} error(s).`);
  return lines.join("\n");
}
