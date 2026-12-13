/**
 * Engagement-scoped document search.
 *
 * The pure ranking lives in lib/engine/document-search.ts. This module loads
 * the engagement's live documents (filename, note, category, extracted text),
 * searches them and joins the matches back to their retention state. A purged
 * or soft-deleted document never appears.
 */

import type { AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { searchDocuments } from "@/lib/engine/document-search";
import { documentRetentionView, type DocumentRetentionState } from "@/lib/engine/document-retention";
import { requireEngagementRole } from "@/lib/server/engagement";

export interface DocumentSearchHit {
  id: string;
  filename: string;
  category: string;
  version: number;
  sizeBytes: number;
  uploadedAt: string;
  score: number;
  snippet: string;
  matchedTerms: string[];
  retention: {
    state: DocumentRetentionState;
    retentionUntil: string;
    legalHold: boolean;
  };
}

export interface DocumentSearchResponse {
  query: string;
  terms: string[];
  total: number;
  results: DocumentSearchHit[];
}

/** Search one engagement's documents. Empty query returns an empty result. */
export async function searchEngagementDocuments(
  ctx: AuthContext,
  engagementId: string,
  query: string,
  opts: { limit?: number } = {},
): Promise<DocumentSearchResponse> {
  const { engagement } = await requireEngagementRole(ctx, engagementId, "ASSISTANT");
  const trimmed = (query ?? "").trim();
  if (!trimmed) return { query: trimmed, terms: [], total: 0, results: [] };

  const documents = await prisma.clientPortalUpload.findMany({
    where: {
      engagementId: engagement.id,
      organizationId: engagement.organizationId,
      deletedAt: null,
      purgedAt: null,
    },
    orderBy: { uploadedAt: "desc" },
    take: 2000,
  });

  const ranked = searchDocuments(
    documents.map((document) => ({
      id: document.id,
      filename: document.filename,
      note: document.note,
      category: document.category,
      text: document.extractedText,
      version: document.version,
      uploadedAt: document.uploadedAt.toISOString(),
    })),
    trimmed,
    { limit: Math.min(Math.max(opts.limit ?? 50, 1), 200) },
  );

  const byId = new Map(documents.map((document) => [document.id, document]));
  const results: DocumentSearchHit[] = ranked.matches.flatMap((match) => {
    const document = byId.get(match.id);
    if (!document) return [];
    const retention = documentRetentionView({
      uploadedAt: document.uploadedAt,
      retentionUntil: document.retentionUntil,
      legalHold: document.legalHold,
    });
    return [
      {
        id: document.id,
        filename: document.filename,
        category: document.category,
        version: document.version,
        sizeBytes: document.sizeBytes,
        uploadedAt: document.uploadedAt.toISOString(),
        score: match.score,
        snippet: match.snippet,
        matchedTerms: match.matchedTerms,
        retention: {
          state: retention.state,
          retentionUntil: retention.retentionUntil,
          legalHold: retention.legalHold,
        },
      },
    ];
  });

  return { query: trimmed, terms: ranked.terms, total: results.length, results };
}
