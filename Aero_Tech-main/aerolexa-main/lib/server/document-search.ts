/**
 * Engagement-scoped document search.
 *
 * The pure ranking lives in lib/engine/document-search.ts. This module loads
 * the engagement's live documents (filename, note, category, extracted text),
 * searches them and joins the matches back to their retention state. A purged
 * or soft-deleted document never appears.
 *
 * Performance: the tokenised index is kept in process memory per engagement and
 * reused while the document set is unchanged. A cheap aggregate (count, newest
 * upload, newest processed revision) is the cache signature, so a new upload, a
 * finished background extraction or a purge rebuilds the index and nothing else
 * does. That removes the repeated fetch of up to 2000 rows with their full
 * extracted text on every search keystroke.
 */

import type { AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import {
  buildDocumentIndex,
  searchDocumentIndex,
  type DocumentIndex,
  type SearchableDocument,
} from "@/lib/engine/document-search";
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

/**
 * Maximum engagements whose index stays warm in one process. Small on
 * purpose: a cached entry holds document text, so entries are bounded, not
 * unbounded like a request-scoped load.
 */
const INDEX_CACHE_LIMIT = 10;
/** Text kept per document for snippets. The token index is separately capped. */
const MAX_INDEXED_TEXT_CHARS = 20_000;

interface IndexedDocument extends SearchableDocument {
  sizeBytes: number;
  retentionUntil: Date | null;
  legalHold: boolean;
}

interface CachedIndex {
  signature: string;
  index: DocumentIndex;
  documents: Map<string, IndexedDocument>;
}

// Insertion order doubles as the LRU order: re-inserting moves an entry to the end.
const indexCache = new Map<string, CachedIndex>();

/** Test seam: drop the cached indexes. */
export function resetDocumentSearchCache(): void {
  indexCache.clear();
}

/** Current warm-index count (health/metrics). */
export function documentSearchCacheSize(): number {
  return indexCache.size;
}

/**
 * A signature that changes exactly when the searchable set changes: a new
 * upload, a new revision, or a finished/failed extraction.
 */
async function indexSignature(engagementId: string, organizationId: string): Promise<string> {
  const aggregate = await prisma.clientPortalUpload.aggregate({
    where: { engagementId, organizationId, deletedAt: null, purgedAt: null },
    _count: { _all: true },
    _max: { uploadedAt: true, processedAt: true, version: true },
  });
  return [
    aggregate._count._all,
    aggregate._max.uploadedAt?.getTime() ?? 0,
    aggregate._max.processedAt?.getTime() ?? 0,
    aggregate._max.version ?? 0,
  ].join(":");
}

function touch(engagementId: string, cached: CachedIndex): void {
  indexCache.delete(engagementId);
  indexCache.set(engagementId, cached);
  while (indexCache.size > INDEX_CACHE_LIMIT) {
    const oldest = indexCache.keys().next().value;
    if (oldest === undefined) break;
    indexCache.delete(oldest);
  }
}

async function loadIndex(engagementId: string, organizationId: string): Promise<CachedIndex> {
  const signature = await indexSignature(engagementId, organizationId);
  const cached = indexCache.get(engagementId);
  if (cached && cached.signature === signature) {
    touch(engagementId, cached);
    return cached;
  }

  const documents = await prisma.clientPortalUpload.findMany({
    where: { engagementId, organizationId, deletedAt: null, purgedAt: null },
    orderBy: { uploadedAt: "desc" },
    take: 2000,
    select: {
      id: true,
      filename: true,
      note: true,
      category: true,
      extractedText: true,
      version: true,
      sizeBytes: true,
      uploadedAt: true,
      retentionUntil: true,
      legalHold: true,
    },
  });

  const byId = new Map<string, IndexedDocument>();
  const searchable: SearchableDocument[] = documents.map((document) => {
    const entry: IndexedDocument = {
      id: document.id,
      filename: document.filename,
      note: document.note,
      category: document.category,
      // Snippets only need the head of the document; keeping 200 kB of text
      // per row in a warm cache would cost far more memory than it saves.
      text: document.extractedText ? document.extractedText.slice(0, MAX_INDEXED_TEXT_CHARS) : null,
      version: document.version,
      sizeBytes: document.sizeBytes,
      uploadedAt: document.uploadedAt.toISOString(),
      retentionUntil: document.retentionUntil,
      legalHold: document.legalHold,
    };
    byId.set(document.id, entry);
    return entry;
  });

  const next: CachedIndex = {
    signature,
    index: buildDocumentIndex(searchable),
    documents: byId,
  };
  touch(engagementId, next);
  return next;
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

  const cached = await loadIndex(engagement.id, engagement.organizationId);
  const ranked = searchDocumentIndex(cached.index, trimmed, {
    limit: Math.min(Math.max(opts.limit ?? 50, 1), 200),
  });

  const results: DocumentSearchHit[] = ranked.matches.flatMap((match) => {
    const document = cached.documents.get(match.id);
    if (!document) return [];
    const retention = documentRetentionView({
      uploadedAt: document.uploadedAt ?? "",
      retentionUntil: document.retentionUntil,
      legalHold: document.legalHold,
    });
    return [
      {
        id: document.id,
        filename: document.filename,
        category: document.category ?? "",
        version: document.version ?? 1,
        sizeBytes: document.sizeBytes ?? 0,
        uploadedAt: document.uploadedAt ?? "",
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
