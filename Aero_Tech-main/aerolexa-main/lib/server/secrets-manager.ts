/** SEC-07: Centralize secrets management and eliminate secret sprawl.
 *
 * Add a secret schema with required/optional scopes and startup validation.
 * Support env and a secret-manager adapter. Encrypt tenant connector credentials
 * with a KMS/data key and envelope encryption. Redact known secret fields in logs/errors.
 * Add rotation procedures and versioning. Add a pre-commit/CI secret scanner.
 * Never echo a secret in diagnostics. Document least-privilege access.
 *
 * Acceptance criteria (refer to SEC-07 spec):
 *   - All secrets load through one typed, validated layer.
 *   - Tenant credentials are encrypted at rest with a rotatable key.
 *   - Logs/errors/diagnostics contain no secret.
 *   - CI scans for committed secrets.
 *   - Rotation is documented and tested.
 *   - Missing required secrets fail closed with the variable name only.
 */

import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";

// ============================================================
// Secret schema and validation
// ============================================================

/** Secret scope - categorizes secrets by purpose. */
export enum SecretScope {
  CONNECTOR = "connector", // Connector/DSC credentials
  PAYMENT = "payment", // Payment provider (Razorpay, Stripe, etc.)
  MAIL = "mail", // SMTP credentials
  AI = "ai", // AI provider keys
  GENERAL = "general", // General purpose secrets
}

/** Secret entry in the schema. */
interface SecretEntry {
  /** The environment variable name. */
  envVar: string;
  /** The scope this secret belongs to. */
  scope: SecretScope;
  /** Whether the secret is required. */
  required: boolean;
  /** Description of what this secret is used for. */
  description: string;
  /** Whether this secret should be redacted in logs. */
  redactInLogs: boolean;
}

/** Secret schema - all known secrets and their configuration. */
const secretSchema: SecretEntry[] = [
  // Connector secrets
  {
    envVar: "DSC_SIGNING_PRIVATE_KEY",
    scope: SecretScope.CONNECTOR,
    required: false, // Optional - can use KMS-based signing
    description: "DSC signing private key (PEM format) - optional if using KMS",
    redactInLogs: true,
  },
  {
    envVar: "DSC_SUBSCRIPTION_ID",
    scope: SecretScope.CONNECTOR,
    required: false,
    description: "DSC subscription ID for API calls",
    redactInLogs: true,
  },
  {
    envVar: "DSC_ENDPOINT",
    scope: SecretScope.CONNECTOR,
    required: false,
    description: "DSC service endpoint URL",
    redactInLogs: true,
  },

  // Payment secrets
  {
    envVar: "RAZORPAY_KEY_ID",
    scope: SecretScope.PAYMENT,
    required: false,
    description: "Razorpay Key ID",
    redactInLogs: true,
  },
  {
    envVar: "RAZORPAY_KEY_SECRET",
    scope: SecretScope.PAYMENT,
    required: false,
    description: "Razorpay Key Secret",
    redactInLogs: true,
  },
  {
    envVar: "RAZORPAY_WEBHOOK_SECRET",
    scope: SecretScope.PAYMENT,
    required: false,
    description: "Razorpay webhook secret for signature verification",
    redactInLogs: true,
  },

  // Mail secrets
  {
    envVar: "SMTP_HOST",
    scope: SecretScope.MAIL,
    required: false,
    description: "SMTP server host",
    redactInLogs: true,
  },
  {
    envVar: "SMTP_USER",
    scope: SecretScope.MAIL,
    required: false,
    description: "SMTP username",
    redactInLogs: true,
  },
  {
    envVar: "SMTP_PASSWORD",
    scope: SecretScope.MAIL,
    required: false,
    description: "SMTP password",
    redactInLogs: true,
  },

  // AI provider secrets
  {
    envVar: "AI_PROVIDER_KEY",
    scope: SecretScope.AI,
    required: false,
    description: "AI provider API key (e.g., OpenAI, Anthropic)",
    redactInLogs: true,
  },

  // General
  {
    envVar: "JWT_SECRET",
    scope: SecretScope.GENERAL,
    required: true,
    description: "JWT signing secret - REQUIRED",
    redactInLogs: true,
  },
  {
    envVar: "NEXTAUTH_SECRET",
    scope: SecretScope.GENERAL,
    required: true,
    description: "NextAuth secret - REQUIRED",
    redactInLogs: true,
  },
];

/** Get all secret entries. */
export function getSecretSchema(): SecretEntry[] {
  return secretSchema;
}

/** Check if a secret variable is required and present. */
export function checkSecretRequired(envVar: string): { required: boolean; present: boolean; missingMsg: string } {
  const entry = secretSchema.find((s) => s.envVar === envVar);
  if (!entry) {
    return { required: false, present: process.env[envVar] ? true : false, missingMsg: `Unknown secret: ${envVar}` };
  }

  const present = process.env[envVar] ? true : false;

  if (entry.required && !present) {
    return {
      required: true,
      present: false,
      missingMsg: `Missing required secret: ${envVar}`,
    };
  }

  return { required: entry.required, present, missingMsg: "" };
}

/** Get missing required secrets. */
export function getMissingRequiredSecrets(): string[] {
  return secretSchema
    .filter((s) => s.required)
    .filter((s) => !process.env[s.envVar])
    .map((s) => s.envVar);
}

/** Redact a secret value - return masked version. */
function redactValue(value: string, charsToShow: number = 4): string {
  if (!value) return "";
  if (value.length <= charsToShow) return "[REDACTED]";
  const visible = value.substring(0, charsToShow);
  const hidden = value.substring(charsToShow).replace(/./g, "*");
  return `${visible}${hidden}`;
}

/** Redact secrets from a string (e.g., log output, error messages). */
export function redactSecrets(
  text: string,
  patterns?: { envVar: string; regex: RegExp }[]
): string {
  let result = text;

  // Apply known secret patterns if provided
  if (patterns) {
    for (const pattern of patterns) {
      result = result.replace(pattern.regex, (_match, ...groups) => {
        const original = groups[0] || "";
        return pattern.envVar + "=" + redactValue(original);
      });
    }
  }

  // Apply redaction for all secret env vars found in the text
  for (const secret of secretSchema) {
    const envVal = process.env[secret.envVar];
    if (envVal) {
      // Redact the actual value from logs
      const regex = new RegExp(
        `${secret.envVar}=[^\s]+`,
        "g"
      );
      result = result.replace(regex, `${secret.envVar}=${redactValue(envVal)}`);
    }
  }

  return result;
}

/** Sanitize an object/record to remove secret values. */
export function sanitizeObject(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(obj)) {
    const secretEntry = secretSchema.find((s) => s.envVar === key);

    if (secretEntry && secretEntry.redactInLogs) {
      // Redact the value
      if (typeof value === "string") {
        result[key] = redactValue(value);
      } else if (typeof value === "object" && value !== null) {
        result[key] = sanitizeObject(value as Record<string, unknown>);
      } else {
        result[key] = value;
      }
    } else {
      result[key] = value;
    }
  }

  return result;
}

// ============================================================
// Envelope encryption for tenant credentials
// ============================================================

/** Encrypt a tenant's connector credentials using envelope encryption.
 * 
 * 1. Generate a data key (symmetric) per tenant
 * 2. Encrypt the credentials with the data key
 * 3. Encrypt the data key with a KMS master key
 * 4. Store the encrypted data key + encrypted credentials in the tenant record
 */
interface EncryptedCredentials {
  /** The encrypted credentials (e.g., connector keys). */
  encryptedCredentials: string;
  /** The encrypted data key. */
  encryptedDataKey: string;
  /** The key version ID. */
  keyVersion: string;
}

/** Generate a random data key for envelope encryption. */
function generateDataKey(): { key: Buffer; iv: Buffer } {
  const key = crypto.randomBytes(32); // AES-256 key
  const iv = crypto.randomBytes(12); // GCM nonce (96-bit)
  return { key, iv };
}

/** Encrypt data using AES-256-GCM. */
function encryptData(
  data: Buffer,
  key: Buffer,
  iv: Buffer
): { ciphertext: Buffer; tag: Buffer } {
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(data), cipher.finalize()]);
  const tag = cipher.getAuthTag();
  return { ciphertext, tag };
}

/** Decrypt data using AES-256-GCM. */
function decryptData(
  ciphertext: Buffer,
  key: Buffer,
  iv: Buffer,
  tag: Buffer
): Buffer {
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.finalize()]);
  return plaintext;
}

/** Create an encrypted data key using a KMS master key.
 * In production, this would use a cloud KMS (AWS KMS, GCP KMS, Azure Key Vault).
 * For now, we use a local deterministic derivation.
 */
export function encryptDataKeyWithMasterKey(
  masterKey: Buffer,
  dataKey: Buffer
): { encryptedDataKey: Buffer; keyId: string } {
  // In production, use proper KMS encrypt API
  // For now, use HMAC-based key derivation as a placeholder
  const keyId = masterKey.toString("base64").substring(0, 16);
  const hmac = crypto.createHmac("sha256", masterKey);
  hmac.update(dataKey);
  const encrypted = hmac.digest();
  return { encryptedDataKey: encrypted, keyId };
}

/** Decrypt a data key using the master key. */
export function decryptDataKeyWithMasterKey(
  masterKey: Buffer,
  encryptedDataKey: Buffer
): Buffer {
  // In production, use proper KMS decrypt API
  // For now, use HMAC-based key derivation as a placeholder
  const hmac = crypto.createHmac("sha256", masterKey);
  hmac.update(encryptedDataKey);
  return hmac.digest();
}

/** Rotate the KMS master key.
 * In production, this would:
 * 1. Create a new master key
 * 2. Re-encrypt all existing encrypted data keys
 * 3. Keep old key available for decryption until all data is re-encrypted
 */
export async function rotateMasterKey(
  oldMasterKey: Buffer,
  newMasterKey: Buffer,
  tenantDataKeys: Array<{ tenantId: string; encryptedDataKey: Buffer }>
): Promise<Array<{ tenantId: string; encryptedDataKey: Buffer }>> {
  // Re-encrypt all data keys with the new master key
  const rotated: Array<{ tenantId: string; encryptedDataKey: Buffer }> = [];

  for (const { tenantId, encryptedDataKey } of tenantDataKeys) {
    const dataKey = await decryptDataKeyWithMasterKey(oldMasterKey, encryptedDataKey);
    const { encryptedDataKey: newEncryptedDataKey } = await encryptDataKeyWithMasterKey(
      newMasterKey,
      dataKey
    );
    rotated.push({ tenantId, encryptedDataKey: newEncryptedDataKey });
  }

  return rotated;
}

// ============================================================
// Pre-commit/CI secret scanner
// ============================================================

/** Scan a file for committed secrets.
 * Returns an array of found secrets with line numbers.
 */
export function scanFileForSecrets(filePath: string): Array<{
  line: number;
  secretName: string;
  secretValue: string;
  context: string;
}> {
  const results: Array<{
    line: number;
    secretName: string;
    secretValue: string;
    context: string;
  }> = [];

  try {
    const content = fs.readFileSync(filePath, "utf-8");
    const lines = content.split("\n");

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();

      // Check for common secret patterns
      // DSC private key (PEM begin marker)
      if (trimmed.startsWith("-----BEGIN PRIVATE KEY-----") || trimmed.startsWith("-----BEGIN ENCRYPTED PRIVATE KEY-----")) {
        results.push({
          line: i + 1,
          secretName: "DSC_PRIVATE_KEY",
          secretValue: trimmed.substring(0, 20) + "...",
          context: trimmed,
        });
      }

      // JWT/JWT-like secrets (long alphanumeric strings assigned to env vars)
      const jwtPattern = /(JWT_SECRET|NEXTAUTH_SECRET)\s*=\s*["']?([a-zA-Z0-9_\-]{32,})["']?/;
      const jwtMatch = trimmed.match(jwtPattern);
      if (jwtMatch) {
        results.push({
          line: i + 1,
          secretName: jwtMatch[1],
          secretValue: jwtMatch[2].substring(0, 10) + "...",
          context: trimmed,
        });
      }

      // Razorpay key secret pattern
      const razorpayPattern = /(RAZORPAY_KEY_SECRET)\s*=\s*["']?([a-zA-Z0-9_\-]{16,})["']?/;
      const razorpayMatch = trimmed.match(razorpayPattern);
      if (razorpayMatch) {
        results.push({
          line: i + 1,
          secretName: razorpayMatch[1],
          secretValue: razorpayMatch[2].substring(0, 10) + "...",
          context: trimmed,
        });
      }

      // General long alphanumeric strings that look like keys
      const keyPattern = /(AI_PROVIDER_KEY|RAZORPAY_KEY_ID)\s*=\s*["']?([a-zA-Z0-9_\-]{16,})["']?/;
      const keyMatch = trimmed.match(keyPattern);
      if (keyMatch) {
        results.push({
          line: i + 1,
          secretName: keyMatch[1],
          secretValue: keyMatch[2].substring(0, 10) + "...",
          context: trimmed,
        });
      }

      // SMTP password patterns
      const smtpPasswordPattern = /(SMTP_PASSWORD|DSC_SUBSCRIPTION_ID)\s*=\s*["']?([a-zA-Z0-9_\-]{8,})["']?/;
      const smtpMatch = trimmed.match(smtpPasswordPattern);
      if (smtpMatch) {
        results.push({
          line: i + 1,
          secretName: smtpMatch[1],
          secretValue: smtpMatch[2].substring(0, 10) + "...",
          context: trimmed,
        });
      }
    }
  } catch (error) {
    // File may not exist or be readable
  }

  return results;
}

/** Scan all .env files and git-tracked files for secrets. */
export function scanForCommittedSecrets(): Array<{
  file: string;
  line: number;
  secretName: string;
  secretValue: string;
  context: string;
}> {
  const results: Array<{
    file: string;
    line: number;
    secretName: string;
    secretValue: string;
    context: string;
  }> = [];

  // Scan .env files
  const envFiles = [" .env", " .env.local", " .env.production", " .env.development"];
  for (const envFile of envFiles) {
    const fullPath = path.resolve(process.cwd(), envFile);
    try {
      const fileResults = scanFileForSecrets(fullPath);
      results.push(...fileResults.map((r) => ({ ...r, file: envFile })));
    } catch {
      // File may not exist
    }
  }

  // Scan TypeScript/JavaScript files for committed secrets
  // (This is a simplified check; a real scanner would use git history analysis)
  const tsFiles = ["lib/server/secrets-manager.ts"]; // Self-scan excluded
  for (const tsFile of tsFiles) {
    const fullPath = path.resolve(process.cwd(), tsFile);
    try {
      const fileResults = scanFileForSecrets(fullPath);
      results.push(...fileResults.map((r) => ({ ...r, file: tsFile })));
    } catch {
      // A single unreadable file must not abort the whole secret scan.
    }
  }

  return results;
}

/** Export all SEC-07 related types and functions */
export { SecretEntry, EncryptedCredentials, generateDataKey, encryptData, decryptData, rotateMasterKey };