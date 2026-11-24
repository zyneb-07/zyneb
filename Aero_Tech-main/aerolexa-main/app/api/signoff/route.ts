import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";

import { ApiError, requireAuth } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { legacyRoute } from "@/lib/server/app-route-adapter";
import signoffWorkflow, {
  type DeliverableStatus,
  type PracticeRole,
} from "@/lib/server/signoff-workflow";


const transitionSchema = z.object({
  engagementId: z.string(),
  versionId: z.string(),
  to: z.enum(["IN_REVIEW", "REVIEWED", "SIGNED_OFF", "ISSUED"]),
  note: z.string().optional(),
});

async function handler(req: NextApiRequest, res: NextApiResponse) {
  // GET /api/signoff?engagementId=… — current step, allowed next steps, metadata.
  if (req.method === "GET") {
    const engagementId =
      typeof req.query.engagementId === "string" ? req.query.engagementId : "";
    if (!engagementId) {
      return res.status(400).json({ error: "engagementId is required" });
    }

    try {
      const ctx = await requireAuth();

      const latestVersion = await prisma.engagementDeliverableVersion.findFirst({
        where: { engagementId },
        orderBy: { updatedAt: "desc" },
        select: { id: true, status: true },
      });

      if (!latestVersion) {
        return res.status(200).json({
          currentStep: null,
          allowedNextSteps: [],
          currentStatus: null,
          signingMetadata: null,
        });
      }

      const role = (ctx.organizationRole ?? "STAFF").toUpperCase() as PracticeRole;
      const current = signoffWorkflow.currentStep(latestVersion.status as DeliverableStatus);
      const allowed = signoffWorkflow.allowedNextSteps(current, role);

      const signoff = await prisma.engagementDeliverableSignOff.findFirst({
        where: { versionId: latestVersion.id, step: "SIGN_OFF" },
        orderBy: { performedAt: "desc" },
        select: { note: true },
      });

      return res.status(200).json({
        currentStep: current,
        allowedNextSteps: allowed,
        currentStatus: latestVersion.status,
        signingMetadata: signoffWorkflow.parseSigningMetadata(signoff?.note ?? null),
      });
    } catch (e: any) {
      if (e instanceof ApiError) {
        return res.status(e.status).json({ error: e.message });
      }
      return res.status(500).json({ error: e.message });
    }
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const parsed = transitionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.format() });
  }

  const { engagementId, versionId, to, note } = parsed.data;

  try {
    const ctx = await requireAuth();
    const output = await signoffWorkflow.transitionDeliverable(
      engagementId,
      versionId,
      to,
      note,
      ctx,
    );
    return res.status(200).json(output);
  } catch (e: any) {
    console.error("Sign-off transition error", e);
    if (e instanceof ApiError) {
      return res.status(e.status).json({ error: e.message });
    }
    return res.status(500).json({ error: e.message });
  }
}

export async function GET(request: Request) {
  return legacyRoute(handler, request);
}
export async function POST(request: Request) {
  return legacyRoute(handler, request);
}
