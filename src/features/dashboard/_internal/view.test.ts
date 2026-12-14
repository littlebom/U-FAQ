import { describe, expect, it } from "vitest";
import { articlesIn, latestPerArticle, NEED_KINDS, needsHref, retryErrorKey, summaryKey, visibleNeeds } from "./view";

const items = [
  { kind: "aiDraft" as const, id: 1 },
  { kind: "noEnglish" as const, id: 2 },
  { kind: "indexFailed" as const, id: 3 },
  { kind: "noEnglish" as const, id: 4 },
];

describe("the needs-action card", () => {
  it("orders the groups as the design's pills: no English, AI draft, index failed", () => {
    expect(NEED_KINDS).toEqual(["noEnglish", "aiDraft", "indexFailed"]);
  });

  it("shows every kind under 'all' and one kind under its pill, in the order given, up to the limit", () => {
    expect(visibleNeeds(items, "all").map((item) => item.id)).toEqual([1, 2, 3, 4]);
    expect(visibleNeeds(items, "noEnglish").map((item) => item.id)).toEqual([2, 4]);
    expect(visibleNeeds(items, "all", 2).map((item) => item.id)).toEqual([1, 2]);
    expect(visibleNeeds(items, "indexFailed", 0)).toEqual([]);
  });

  it("links to the article list with the same filter", () => {
    expect(needsHref("all")).toBe("/admin/articles?needs=any");
    expect(needsHref("aiDraft")).toBe("/admin/articles?needs=aiDraft");
  });
});

describe("articlesIn", () => {
  it("counts an article once when it has a row in two groups", () => {
    const rows = [
      { kind: "noEnglish" as const, articleId: "a" },
      { kind: "indexFailed" as const, articleId: "a" },
      { kind: "aiDraft" as const, articleId: "b" },
    ];
    expect(articlesIn(visibleNeeds(rows, "all"))).toBe(2);
    expect(articlesIn(visibleNeeds(rows, "noEnglish"))).toBe(1);
    expect(articlesIn([])).toBe(0);
  });
});

describe("latestPerArticle", () => {
  it("keeps the first row of each article and stops at the limit", () => {
    const rows = [
      { articleId: "a", n: 1 },
      { articleId: "a", n: 2 },
      { articleId: "b", n: 3 },
      { articleId: "c", n: 4 },
    ];
    expect(latestPerArticle(rows, 2)).toEqual([
      { articleId: "a", n: 1 },
      { articleId: "b", n: 3 },
    ]);
    expect(latestPerArticle(rows, 5).map((row) => row.n)).toEqual([1, 3, 4]);
  });
});

describe("retryErrorKey", () => {
  it("names a lost session, a lost connection and anything else", () => {
    expect(retryErrorKey("UNAUTHORIZED")).toBe("dash.error.forbidden");
    expect(retryErrorKey("FORBIDDEN")).toBe("dash.error.forbidden");
    expect(retryErrorKey("NETWORK")).toBe("dash.error.network");
    expect(retryErrorKey("INTERNAL_ERROR")).toBe("dash.error.generic");
  });
});

describe("summaryKey", () => {
  it("says nothing needs action only when no question waits either", () => {
    expect(summaryKey(0, 0)).toBe("dash.summary.none");
    expect(summaryKey(0, 0, undefined)).toBe("dash.summary.none");
  });

  it("names the questions waiting when they are the only work, in the singular for one", () => {
    expect(summaryKey(0, 0, 1)).toBe("dash.summary.questionsOne");
    expect(summaryKey(0, 0, 4)).toBe("dash.summary.questions");
  });

  it("keeps the content summary when there is content work", () => {
    expect(summaryKey(3, 0, 4)).toBe("dash.summary.needs");
    expect(summaryKey(3, 2, 4)).toBe("dash.summary.both");
    expect(summaryKey(3, 2)).toBe("dash.summary.both");
  });
});
