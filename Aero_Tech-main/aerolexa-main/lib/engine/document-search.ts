/**
 * Document search — a small, deterministic ranking engine.
 *
 * Scope is deliberately local: a CA firm's document set is small (hundreds to
 * a few thousand per engagement) and the app is self-hosted, so a full search
 * server would add an operational dependency for little gain. This engine
 * builds an in-memory term index per query and ranks by field-weighted term
 * frequency with prefix matching, so "gstr" still finds "GSTR-2B".
 *
 * The ranking is stable and testable: no clock, no randomness, no stemming
 * beyond a conservative suffix trim.
 */

export interface SearchableDocument {
  id: string;
  filename: string;
  note?: string | null;
  category?: string | null;
  text?: string | null;
  version?: number;
  uploadedAt?: string | null;
}

export interface DocumentSearchMatch {
  id: string;
  score: number;
  matchedTerms: string[];
  /** Short excerpt of the best matching field, for the result list. */
  snippet: string;
}

export interface DocumentSearchResult {
  query: string;
  terms: string[];
  matches: DocumentSearchMatch[];
}

const FIELD_WEIGHTS = {
  filename: 5,
  note: 3,
  category: 2,
  text: 1,
} as const;

const MAX_QUERY_TERMS = 8;
const MAX_TERMS_PER_DOC = 400;

/** Lowercase, strip punctuation, split on whitespace. */
export function tokenize(input: string): string[] {
  return (input ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9\u0900-\u097f]+/u)
    .filter((term) => term.length > 0);
}

/** Conservative suffix trim so "invoices" also matches "invoice". */
function stem(term: string): string {
  if (term.length > 4 && term.endsWith("ies")) return `${term.slice(0, -3)}y`;
  if (term.length > 4 && term.endsWith("es")) return term.slice(0, -2);
  if (term.length > 3 && term.endsWith("s") && !term.endsWith("ss")) return term.slice(0, -1);
  return term;
}

function fieldTerms(doc: SearchableDocument): { field: keyof typeof FIELD_WEIGHTS; terms: string[] }[] {
  return [
    { field: "filename", terms: tokenize(doc.filename) },
    { field: "note", terms: tokenize(doc.note ?? "") },
    { field: "category", terms: tokenize(doc.category ?? "") },
    { field: "text", terms: tokenize(doc.text ?? "").slice(0, MAX_TERMS_PER_DOC) },
  ];
}

function snippetFor(doc: SearchableDocument, terms: string[]): string {
  const sources = [doc.note ?? "", doc.text ?? "", doc.filename].filter(Boolean);
  for (const source of sources) {
    const lower = source.toLowerCase();
    for (const term of terms) {
      const at = lower.indexOf(term);
      if (at === -1) continue;
      const start = Math.max(0, at - 45);
      const end = Math.min(source.length, at + term.length + 75);
      return `${start > 0 ? "…" : ""}${source.slice(start, end).trim()}${end < source.length ? "…" : ""}`;
    }
  }
  return doc.filename;
}

/**
 * A document index tokenises each document once. The server keeps it between
 * queries (see lib/server/document-search.ts), so a repeated search does not
 * re-tokenise thousands of extracted-text pages.
 */
export interface DocumentIndexEntry {
  doc: SearchableDocument;
  fields: { field: keyof typeof FIELD_WEIGHTS; terms: string[] }[];
}

export interface DocumentIndex {
  entries: DocumentIndexEntry[];
  /** Number of tokenised terms across every document and field. */
  termCount: number;
}

/** Tokenise every document once, up front. */
export function buildDocumentIndex(documents: SearchableDocument[]): DocumentIndex {
  const entries = documents.map((doc) => ({ doc, fields: fieldTerms(doc) }));
  const termCount = entries.reduce(
    (sum, entry) => sum + entry.fields.reduce((fieldSum, field) => fieldSum + field.terms.length, 0),
    0,
  );
  return { entries, termCount };
}

/**
 * Search a pre-built index against a query.
 *
 * Rules:
 *  - a term matches exactly, by stem, or as a prefix of a document term
 *    (so a partially typed "bank sta" finds "bank statement");
 *  - a term that matches nothing in a document does not add score (OR search);
 *  - terms in the filename weigh most, then note, category, extracted text;
 *  - a document matching every query term gets a 1.5x boost.
 */
export function searchDocumentIndex(
  index: DocumentIndex,
  query: string,
  opts: { limit?: number } = {},
): DocumentSearchResult {
  const queryTerms = [...new Set(tokenize(query))].slice(0, MAX_QUERY_TERMS);
  if (queryTerms.length === 0) return { query, terms: [], matches: [] };

  const matches: DocumentSearchMatch[] = [];

  for (const entry of index.entries) {
    const { doc, fields } = entry;
    const scores = new Map<string, number>();
    const matched = new Set<string>();

    for (const { field, terms } of fields) {
      const weight = FIELD_WEIGHTS[field];
      for (const docTerm of terms) {
        const docStem = stem(docTerm);
        for (const queryTerm of queryTerms) {
          const queryStem = stem(queryTerm);
          const exact = docTerm === queryTerm;
          const stemmed = docStem === queryStem;
          const prefix = queryTerm.length >= 2 && docTerm.startsWith(queryTerm);
          if (!exact && !stemmed && !prefix) continue;
          const termScore = exact ? 1 : stemmed ? 0.85 : 0.6;
          scores.set(queryTerm, (scores.get(queryTerm) ?? 0) + termScore * weight);
          matched.add(queryTerm);
        }
      }
    }

    if (matched.size === 0) continue;

    let score = [...scores.values()].reduce((sum, value) => sum + value, 0);
    if (matched.size === queryTerms.length) score *= 1.5;

    matches.push({
      id: doc.id,
      score: Math.round(score * 100) / 100,
      matchedTerms: queryTerms.filter((term) => matched.has(term)),
      snippet: snippetFor(doc, queryTerms.filter((term) => matched.has(term))),
    });
  }

  matches.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return {
    query,
    terms: queryTerms,
    matches: opts.limit ? matches.slice(0, opts.limit) : matches,
  };
}

/** Convenience: build an index for a one-off search. */
export function searchDocuments(
  documents: SearchableDocument[],
  query: string,
  opts: { limit?: number } = {},
): DocumentSearchResult {
  return searchDocumentIndex(buildDocumentIndex(documents), query, opts);
}
