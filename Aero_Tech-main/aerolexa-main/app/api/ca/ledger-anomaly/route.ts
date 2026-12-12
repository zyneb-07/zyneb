import { z } from "zod";

import { requireAuth } from "@/lib/auth/guard";
import { detectLedgerAnomalies, LedgerAnomalyError } from "@/lib/engine/ledger-anomaly";
import { fail, ok, readJsonBody, toErrorResponse } from "@/lib/server/api";

export const dynamic = "force-dynamic";

const voucher = z.object({
  id: z.string().trim().min(1).max(120),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be yyyy-mm-dd"),
  postedAt: z.string().datetime({ offset: true }).optional(),
  voucherType: z.string().trim().min(1).max(40),
  party: z.string().trim().max(200).optional(),
  narration: z.string().trim().max(500).optional(),
  invoiceNumber: z.string().trim().max(120).optional(),
  debitAccount: z.string().trim().max(200).optional(),
  creditAccount: z.string().trim().max(200).optional(),
  amountMinor: z.number().int().nonnegative(),
});

const body = z.object({
  vouchers: z.array(voucher).max(20_000),
  thresholds: z
    .object({
      duplicateWindowDays: z.number().int().min(0).max(365).optional(),
      duplicateMinAmountMinor: z.number().int().nonnegative().optional(),
      largeJournalMinor: z.number().int().nonnegative().optional(),
      roundMultipleMinor: z.number().int().positive().optional(),
      periodEndDays: z.number().int().min(1).max(15).optional(),
      periodEndShare: z.number().gt(0).lte(1).optional(),
      periodMinVouchers: z.number().int().min(1).max(10_000).optional(),
      backdatingDays: z.number().int().min(0).max(365).optional(),
      businessStartHour: z.number().int().min(0).max(23).optional(),
      businessEndHour: z.number().int().min(1).max(24).optional(),
      movementChangeShare: z.number().gt(0).lte(10).optional(),
      movementMinAmountMinor: z.number().int().nonnegative().optional(),
    })
    .optional(),
});

/** POST /api/ca/ledger-anomaly — scan vouchers and return evidence-backed findings. */
export async function POST(request: Request) {
  try {
    await requireAuth();
    const parsed = body.parse(await readJsonBody<unknown>(request));
    const report = detectLedgerAnomalies(parsed);
    return ok({ report });
  } catch (err) {
    if (err instanceof LedgerAnomalyError) return fail(400, "LEDGER_ANOMALY_INPUT", err.message);
    return toErrorResponse(err);
  }
}
