import type { DocumentSearchHit, DocumentSearchMatch } from "@formd/shared";
import type { DocumentService, ListDocumentsOptions } from "./documents";

export interface SearchDocumentsOptions extends ListDocumentsOptions {
  limit?: number;
  maxMatchesPerDoc?: number;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const DEFAULT_MAX_MATCHES = 5;
const MAX_SNIPPET_LENGTH = 200;

function extractSnippet(line: string, terms: string[]): string {
  const trimmed = line.trim();
  if (trimmed.length <= MAX_SNIPPET_LENGTH) return trimmed;
  const lower = trimmed.toLowerCase();
  let firstIdx = -1;

  for (const term of terms) {
    const idx = lower.indexOf(term);
    if (idx !== -1 && (firstIdx === -1 || idx < firstIdx)) firstIdx = idx;
  }

  if (firstIdx <= 40) return trimmed.slice(0, MAX_SNIPPET_LENGTH - 1) + "…";
  const start = Math.max(0, firstIdx - 40);
  const end = Math.min(trimmed.length, start + MAX_SNIPPET_LENGTH - 2);

  return "…" + trimmed.slice(start, end) + (end < trimmed.length ? "…" : "");
}

export async function searchDocuments(
  documents: DocumentService,
  userId: string,
  rawQuery: string,
  options: SearchDocumentsOptions = {},
): Promise<DocumentSearchHit[]> {
  const normalized = rawQuery.trim().toLowerCase();
  if (!normalized) return [];
  const terms = [...new Set(normalized.split(/\s+/).filter(Boolean))];
  if (terms.length === 0) return [];

  const limit = Math.max(1, Math.min(options.limit ?? DEFAULT_LIMIT, MAX_LIMIT));
  const maxMatches = Math.max(1, Math.min(options.maxMatchesPerDoc ?? DEFAULT_MAX_MATCHES, 20));
  const accessible = await documents.list(userId, {
    folderId: options.folderId,
    pinned: options.pinned,
    favorited: options.favorited,
    scope: options.scope,
  });

  const hits: DocumentSearchHit[] = [];

  for (const doc of accessible) {
    const titleLower = doc.title.toLowerCase();
    const content = documents.getYDoc(doc.id)?.getText("content").toString() ?? "";
    const contentLower = content.toLowerCase();

    // Every query term must appear in either the title or the content.
    const allTermsMatched = terms.every(
      (term) => titleLower.includes(term) || contentLower.includes(term),
    );
    if (!allTermsMatched) continue;

    const titleMatch = terms.some((term) => titleLower.includes(term));
    let score = 0;

    if (titleLower === normalized) score += 100;
    else if (titleLower.startsWith(normalized)) score += 60;
    else if (titleLower.includes(normalized)) score += 40;
    else if (titleMatch) score += 20;

    const matches: DocumentSearchMatch[] = [];
    const lines = content.split(/\r?\n/);

    for (let i = 0; i < lines.length; i++) {
      const lineLower = lines[i].toLowerCase();

      if (terms.some((term) => lineLower.includes(term))) {
        score += lineLower.includes(normalized) ? 8 : 3;

        if (matches.length < maxMatches) {
          matches.push({
            line: i + 1,
            text: extractSnippet(lines[i], terms),
          });
        }
      }
    }

    if (doc.isPinned) score += 2;

    hits.push({
      document: doc,
      titleMatch,
      score,
      matches,
    });
  }

  hits.sort(
    (a, b) =>
      b.score - a.score || b.document.updatedAt.localeCompare(a.document.updatedAt),
  );

  return hits.slice(0, limit);
}
