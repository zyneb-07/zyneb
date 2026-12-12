/**
 * Client document classification and checklist.
 *
 * Two jobs a practice does every filing cycle:
 *   1. classify what the client actually sent (bank statement, 26AS, 2B, …);
 *   2. compare it with the checklist for that engagement and list what is still
 *      missing, with the days late.
 *
 * Classification is keyword evidence, not a model guess. Every result names the
 * words that produced it, so a reviewer can disagree with the label. The engine
 * never moves or renames a file.
 */

export type ClientDocumentKind =
  | "gstr-1"
  | "gstr-2b"
  | "gstr-3b"
  | "purchase-register"
  | "sales-register"
  | "bank-statement"
  | "form-26as"
  | "ais"
  | "tds-return"
  | "itr"
  | "financial-statements"
  | "trial-balance"
  | "ledger"
  | "challan"
  | "notice"
  | "other";

export const CLIENT_DOCUMENT_KINDS: readonly ClientDocumentKind[] = [
  "gstr-1",
  "gstr-2b",
  "gstr-3b",
  "purchase-register",
  "sales-register",
  "bank-statement",
  "form-26as",
  "ais",
  "tds-return",
  "itr",
  "financial-statements",
  "trial-balance",
  "ledger",
  "challan",
  "notice",
  "other",
];

export const CLIENT_DOCUMENT_LABELS: Record<ClientDocumentKind, string> = {
  "gstr-1": "GSTR-1",
  "gstr-2b": "GSTR-2B",
  "gstr-3b": "GSTR-3B",
  "purchase-register": "Purchase register",
  "sales-register": "Sales register",
  "bank-statement": "Bank statement",
  "form-26as": "Form 26AS",
  ais: "Annual Information Statement (AIS)",
  "tds-return": "TDS return",
  itr: "Income-tax return",
  "financial-statements": "Financial statements",
  "trial-balance": "Trial balance",
  ledger: "Ledger",
  challan: "Tax challan",
  notice: "Notice",
  other: "Other document",
};

interface ClassificationRule {
  kind: ClientDocumentKind;
  patterns: RegExp[];
}

const RULES: readonly ClassificationRule[] = [
  { kind: "gstr-2b", patterns: [/gstr[\s_-]*2b/, /(?:^|[^a-z0-9])2b(?![a-z0-9])/] },
  { kind: "gstr-3b", patterns: [/gstr[\s_-]*3b/, /(?:^|[^a-z0-9])3b(?![a-z0-9])/] },
  { kind: "gstr-1", patterns: [/gstr[\s_-]*1(?![0-9])/, /(?:^|[^a-z0-9])gstr1(?![0-9])/] },
  { kind: "form-26as", patterns: [/26[\s_-]*as/, /form[\s_-]*26/] },
  { kind: "ais", patterns: [/\bais\b/, /annual[\s_-]*information/] },
  { kind: "tds-return", patterns: [/\btds\b/, /24q|26q|27q|27eq/, /tds[\s_-]*return/] },
  { kind: "purchase-register", patterns: [/purchase[\s_-]*(register|book)/, /purchase[\s_-]*ledger/] },
  { kind: "sales-register", patterns: [/sales?[\s_-]*(register|book)/, /sales?[\s_-]*ledger/] },
  { kind: "bank-statement", patterns: [/bank[\s_-]*(statement|stmt)/, /statement[\s_-]*of[\s_-]*account/] },
  { kind: "trial-balance", patterns: [/trial[\s_-]*balance/, /\btb\b/] },
  {
    kind: "financial-statements",
    patterns: [/financial[\s_-]*statement/, /balance[\s_-]*sheet/, /profit[\s_-]*(and|&)[\s_-]*loss/, /\bp&l\b/],
  },
  { kind: "itr", patterns: [/\bitr\b/, /income[\s_-]*tax[\s_-]*return/, /\breturn[\s_-]*of[\s_-]*income/] },
  { kind: "ledger", patterns: [/\bledger\b/, /general[\s_-]*ledger/] },
  { kind: "challan", patterns: [/\bchallan\b/, /payment[\s_-]*receipt/] },
  { kind: "notice", patterns: [/\bnotice\b/, /show[\s_-]*cause/, /demand[\s_-]*order/] },
];

export interface DocumentClassification {
  kind: ClientDocumentKind;
  label: string;
  confidence: number;
  evidence: string[];
}

/**
 * Classify a document from its filename, MIME type and optional extracted text.
 * Confidence is the share of the strongest rule's patterns that matched, capped
 * at 1. An unmatched document is returned as `other` with zero confidence.
 */
export function classifyDocument(input: {
  fileName: string;
  mimeType?: string;
  text?: string;
}): DocumentClassification {
  const haystack = [input.fileName, input.mimeType ?? "", input.text ?? ""]
    .join(" ")
    .toLowerCase()
    .replace(/\s+/g, " ");

  let best: { rule: ClassificationRule; hits: string[] } | null = null;
  for (const rule of RULES) {
    const hits = rule.patterns.filter((pattern) => pattern.test(haystack)).map((pattern) => pattern.source);
    if (hits.length === 0) continue;
    if (!best || hits.length > best.hits.length) best = { rule, hits };
  }

  if (!best) {
    return { kind: "other", label: CLIENT_DOCUMENT_LABELS.other, confidence: 0, evidence: [] };
  }

  return {
    kind: best.rule.kind,
    label: CLIENT_DOCUMENT_LABELS[best.rule.kind],
    confidence: Math.min(1, best.hits.length / best.rule.patterns.length),
    evidence: best.hits,
  };
}

export interface ReceivedDocument {
  kind: ClientDocumentKind;
  fileName?: string;
  /** yyyy-mm-dd */
  receivedOn: string;
}

export interface ChecklistRow {
  kind: ClientDocumentKind;
  label: string;
  status: "received" | "missing";
  receivedOn: string | null;
  fileName: string | null;
  /** Days past the checklist due date at the as-of date; 0 when not late. */
  daysLate: number;
}

export interface DocumentChecklistResult {
  dueDate: string;
  asOf: string;
  rows: ChecklistRow[];
  counts: { required: number; received: number; missing: number; overdue: number };
  followUps: ChecklistRow[];
  methodology: string[];
}

function assertDate(value: string, field: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`))) {
    throw new Error(`${field} must be a yyyy-mm-dd date.`);
  }
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);
}

/**
 * Compare the required document kinds with what was received. The first
 * received copy of each kind satisfies the row; duplicates are not a problem.
 */
export function buildDocumentChecklist(input: {
  required: ClientDocumentKind[];
  received: ReceivedDocument[];
  dueDate: string;
  asOf: string;
}): DocumentChecklistResult {
  assertDate(input.dueDate, "dueDate");
  assertDate(input.asOf, "asOf");
  const lateDays = Math.max(0, daysBetween(input.dueDate, input.asOf));

  const receivedByKind = new Map<ClientDocumentKind, ReceivedDocument>();
  for (const document of input.received) {
    if (!receivedByKind.has(document.kind)) receivedByKind.set(document.kind, document);
    assertDate(document.receivedOn, `receivedOn for ${document.kind}`);
  }

  const uniqueRequired = [...new Set(input.required)];
  const rows: ChecklistRow[] = uniqueRequired.map((kind) => {
    const received = receivedByKind.get(kind);
    return {
      kind,
      label: CLIENT_DOCUMENT_LABELS[kind] ?? kind,
      status: received ? "received" : "missing",
      receivedOn: received?.receivedOn ?? null,
      fileName: received?.fileName ?? null,
      daysLate: received ? 0 : lateDays,
    };
  });

  const missing = rows.filter((row) => row.status === "missing");
  return {
    dueDate: input.dueDate,
    asOf: input.asOf,
    rows,
    counts: {
      required: rows.length,
      received: rows.length - missing.length,
      missing: missing.length,
      overdue: missing.filter((row) => row.daysLate > 0).length,
    },
    followUps: missing,
    methodology: [
      `Compared ${rows.length} required document kind(s) with ${input.received.length} received file(s).`,
      "A kind counts as received when at least one file of that kind is present; duplicates are ignored.",
      `Missing rows are late by ${lateDays} day(s) when the as-of date is past ${input.dueDate}.`,
      "Classification is keyword evidence; a reviewer can override any label.",
    ],
  };
}
