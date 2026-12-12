import { z } from "zod";

import { requireAuth } from "@/lib/auth/guard";
import { PartyReconError, reconcileIntercompany, reconcilePartyBalances } from "@/lib/engine/party-recon";
import { fail, ok, readJsonBody, toErrorResponse } from "@/lib/server/api";

export const dynamic = "force-dynamic";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be yyyy-mm-dd");

const partyRow = z.object({
  party: z.string().trim().min(1).max(300),
  documentNumber: z.string().trim().max(120).optional(),
  date,
  balanceMinor: z.number().int(),
});

const link = z.object({
  entityA: z.string().trim().min(1).max(300),
  entityB: z.string().trim().min(1).max(300),
  receivableABMinor: z.number().int(),
  payableBAMinor: z.number().int(),
});

const body = z.discriminatedUnion("kind", [
  z.object({
    kind: z.enum(["debtor", "creditor"]),
    ledger: z.array(partyRow).max(50_000),
    statement: z.array(partyRow).max(50_000),
    toleranceMinor: z.number().int().nonnegative().optional(),
  }),
  z.object({
    kind: z.literal("intercompany"),
    links: z.array(link).max(5_000),
    toleranceMinor: z.number().int().nonnegative().optional(),
  }),
]);

/**
 * POST /api/ca/party-recon — reconcile debtors or creditors against party
 * statements, or reconcile intercompany receivable/payable links.
 */
export async function POST(request: Request) {
  try {
    await requireAuth();
    const parsed = body.parse(await readJsonBody<unknown>(request));
    if (parsed.kind === "intercompany") {
      return ok({
        intercompany: reconcileIntercompany({
          links: parsed.links,
          toleranceMinor: parsed.toleranceMinor,
        }),
      });
    }
    return ok({
      reconciliation: reconcilePartyBalances({
        side: parsed.kind,
        ledger: parsed.ledger,
        statement: parsed.statement,
        toleranceMinor: parsed.toleranceMinor,
      }),
    });
  } catch (err) {
    if (err instanceof PartyReconError) return fail(400, "PARTY_RECON_INPUT", err.message);
    return toErrorResponse(err);
  }
}
