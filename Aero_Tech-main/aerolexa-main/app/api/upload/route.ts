import { ApiError, requireAuth } from "@/lib/auth/guard";
import { shouldBlockUpload, scanRefusalMessage } from "@/lib/engine/document-scan";
import { serverEnv } from "@/lib/env";
import { ok, readFormData, toErrorResponse } from "@/lib/server/api";
import { recordDocumentAudit } from "@/lib/server/document-audit";
import { importFileAsDataset } from "@/lib/server/import-dataset";
import { malwareScanPolicy, scanBufferForMalware } from "@/lib/server/malware-scan";

const ALLOWED_MIME = [
  "text/csv",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-word",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/octet-stream",
  "text/plain",
  "application/pdf",
];

const ALLOWED_NAME = /\.(csv|xlsx|pdf|docx)$/i;

export async function POST(request: Request) {
  try {
    const ctx = await requireAuth();
    const form = await readFormData(request);
    const projectIdRaw = form.get("projectId");
    const projectId = typeof projectIdRaw === "string" ? projectIdRaw : null;
    if (!projectId) throw new ApiError(400, "VALIDATION", "A project is required to store the dataset.");

    const fileTypeRaw = form.get("fileType");
    const source: "upload" | "connected" = fileTypeRaw === "connected" ? "connected" : "upload";

    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "VALIDATION", "Attach a CSV, XLSX, PDF or DOCX file.");
    if (!file.name || (!ALLOWED_MIME.includes(file.type) && !ALLOWED_NAME.test(file.name))) {
      throw new ApiError(400, "VALIDATION", `Unsupported file "${file.name}". Upload a .csv, .xlsx, .pdf or .docx file.`);
    }
    if (file.size > serverEnv().MAX_UPLOAD_BYTES) {
      throw new ApiError(
        413,
        "PAYLOAD_TOO_LARGE",
        `Files must be ${Math.round(serverEnv().MAX_UPLOAD_BYTES / 1024 / 1024)} MB or smaller.`,
      );
    }

    const organizationId = ctx.organization?.id ?? null;
    const audit = (input: {
      action: "RECEIVED" | "DUPLICATE" | "MALWARE_BLOCKED" | "SCANNED_CLEAN" | "SCAN_UNAVAILABLE";
      outcome?: "success" | "blocked";
      contentHash?: string | null;
      detail?: Record<string, unknown>;
    }) =>
      organizationId
        ? recordDocumentAudit({
            organizationId,
            actorId: ctx.user.id,
            action: input.action,
            outcome: input.outcome,
            contentHash: input.contentHash,
            detail: { filename: file.name, ...input.detail },
          }).catch(() => undefined)
        : Promise.resolve(undefined);

    // Scan before ingest. An infected file never reaches the dataset pipeline.
    const bytes = Buffer.from(await file.arrayBuffer());
    const policy = malwareScanPolicy();
    if (policy.enabled) {
      const scan = await scanBufferForMalware(bytes, file.name);
      if (shouldBlockUpload(scan, policy)) {
        await audit({
          action: scan.infected ? "MALWARE_BLOCKED" : "SCAN_UNAVAILABLE",
          outcome: "blocked",
          detail: { status: scan.status, virusName: scan.virusName },
        });
        throw new ApiError(
          scan.infected ? 400 : 503,
          scan.infected ? "MALWARE_DETECTED" : "MALWARE_SCAN_UNAVAILABLE",
          scanRefusalMessage(scan),
        );
      }
      await audit({
        action: scan.status === "clean" ? "SCANNED_CLEAN" : "SCAN_UNAVAILABLE",
        detail: { status: scan.status },
      });
    }

    try {
      const result = await importFileAsDataset(ctx, file, { projectId, source });
      await audit({
        action: "RECEIVED",
        detail: {
          datasetId: result.datasetId,
          rowCount: result.rowCount,
          columnCount: result.columnCount,
          sizeBytes: file.size,
        },
      });
      return ok(result);
    } catch (err) {
      if (err instanceof ApiError && err.code === "DUPLICATE") {
        await audit({ action: "DUPLICATE", detail: { projectId } });
        return ok({ duplicate: true, projectId });
      }
      throw err;
    }
  } catch (err) {
    return toErrorResponse(err);
  }
}

export function GET() {
  return new Response(
    JSON.stringify({ ok: false, error: { code: "METHOD_NOT_ALLOWED", message: "Upload requires POST." } }),
    {
      status: 405,
      headers: { "Content-Type": "application/json" },
    },
  );
}
