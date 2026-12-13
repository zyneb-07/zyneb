/**
 * Pure malware-scan helpers.
 *
 * The server wrapper (lib/server/malware-scan.ts) runs ClamAV; this module owns
 * the two decisions that must be testable without a scanner on the machine:
 * what a clamscan exit code/output means, and whether an unavailable scanner
 * blocks an upload.
 */

export type MalwareScanStatus = "clean" | "infected" | "unavailable" | "error";

export interface MalwareScanResult {
  status: MalwareScanStatus;
  infected: boolean;
  virusName: string | null;
  /** Process exit code when the scanner ran; null when it could not start. */
  exitCode: number | null;
  rawOutput: string;
}

/**
 * Interpret one clamscan run.
 *
 * clamscan exit codes: 0 = clean, 1 = virus found, 2 = error. A scanner that
 * is not installed is reported as `unavailable`, never as clean: an operator
 * must be able to see that the file was not actually scanned.
 */
export function parseClamScanOutput(exitCode: number | null, output: string): MalwareScanResult {
  const text = output ?? "";
  if (exitCode === 0) {
    return { status: "clean", infected: false, virusName: null, exitCode, rawOutput: text };
  }
  if (exitCode === 1) {
    // "path/to/file: Win.Test.EICAR_HDB-1 FOUND"
    const found = text.match(/:\s*(.+?)\s+FOUND\b/);
    return {
      status: "infected",
      infected: true,
      virusName: found ? found[1].trim() : "unknown virus",
      exitCode,
      rawOutput: text,
    };
  }
  if (exitCode === null) {
    return { status: "unavailable", infected: false, virusName: null, exitCode: null, rawOutput: text };
  }
  return { status: "error", infected: false, virusName: null, exitCode, rawOutput: text };
}

export interface MalwarePolicy {
  enabled: boolean;
  /** When true, an unavailable scanner rejects the upload. */
  required: boolean;
}

/**
 * Read the scan policy. Defaults keep uploads working on a host without
 * ClamAV, while still recording that no scan happened.
 */
export function malwarePolicy(env: Record<string, string | undefined> = process.env): MalwarePolicy {
  const flag = (name: string, fallback: boolean): boolean => {
    const raw = env[name];
    if (raw === undefined || raw === "") return fallback;
    return raw === "true" || raw === "1";
  };
  return {
    enabled: flag("MALWARE_SCAN_ENABLED", true),
    required: flag("MALWARE_SCAN_REQUIRED", false),
  };
}

/** Should this scan result block the upload? */
export function shouldBlockUpload(result: MalwareScanResult, policy: MalwarePolicy): boolean {
  if (!policy.enabled) return false;
  if (result.infected) return true;
  return policy.required && result.status === "unavailable";
}

/** One-line, non-alarming reason for the API response. */
export function scanRefusalMessage(result: MalwareScanResult): string {
  if (result.infected) {
    return `Virus detected (${result.virusName ?? "unknown"}). The file was rejected.`;
  }
  return "The malware scanner is required but not available. The file was rejected.";
}
