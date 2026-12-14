import type { NeedKind } from "./types";

/** The filter pills of the "needs action" card. */
export type NeedFilter = "all" | NeedKind;

/** The groups in the order of their pills (the approved design). */
export const NEED_KINDS: readonly NeedKind[] = ["noEnglish", "aiDraft", "indexFailed"];

/** Rows the "needs action" card shows at once, and rows the service reads per kind. */
export const NEEDS_SHOWN = 6;

/** The rows to show under a filter pill: the first `limit` of that kind, in the order given. */
export function visibleNeeds<T extends { kind: NeedKind }>(items: readonly T[], filter: NeedFilter, limit: number = NEEDS_SHOWN): T[] {
  return items.filter((item) => filter === "all" || item.kind === filter).slice(0, limit);
}

/** How many articles `rows` covers: under "all" an article in two groups has a row in each, but it counts once. */
export function articlesIn(rows: readonly { articleId: string }[]): number {
  return new Set(rows.map((row) => row.articleId)).size;
}

/** The article list with the same filter: where "see all" leads. */
export function needsHref(filter: NeedFilter): string {
  return `/admin/articles?needs=${filter === "all" ? "any" : filter}`;
}

/** The first row of each article, in the order given, at most `limit` articles. */
export function latestPerArticle<T extends { articleId: string }>(rows: readonly T[], limit: number): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of rows) {
    if (seen.has(row.articleId)) continue;
    seen.add(row.articleId);
    out.push(row);
    if (out.length === limit) break;
  }
  return out;
}

/** The message to show when "re-index the failed ones" was refused or did not arrive. `code` is the API's error code. */
export function retryErrorKey(code: string): string {
  if (code === "UNAUTHORIZED" || code === "FORBIDDEN") return "dash.error.forbidden";
  if (code === "NETWORK") return "dash.error.network";
  return "dash.error.generic";
}

/**
 * The line under the greeting. `waitingQuestions`: the questions waiting on the desk for this person (passed in by the
 * page; the dashboard does not read questions). With no content work they are named instead of "nothing needs action".
 */
export function summaryKey(needs: number, drafts: number, waitingQuestions = 0): string {
  if (needs > 0) return drafts > 0 ? "dash.summary.both" : "dash.summary.needs";
  if (waitingQuestions > 0) return waitingQuestions === 1 ? "dash.summary.questionsOne" : "dash.summary.questions";
  return "dash.summary.none";
}
