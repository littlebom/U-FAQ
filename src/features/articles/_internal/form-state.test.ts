import { describe, expect, it } from "vitest";
import { DRAFT_WAIT_MS, draftProblem, draftWaitExpired, formProblem, hasEnglish, isBlankHtml, toFormState, toPayload, withStatus } from "./form-state";
import type { AdminArticle } from "./types";

const article: AdminArticle = {
  id: "a1",
  type: "GUIDE",
  categoryId: "c1",
  sortOrder: 4,
  viewCount: 0,
  updatedAt: "2026-12-09T00:00:00.000Z",
  th: { title: "ไทย", slug: "ไทย-ab12cd", excerpt: null, content: "<p>ไทย</p>", status: "PUBLISHED", aiDrafted: false, publishedAt: null, updatedAt: "" },
  en: { title: "English", slug: "english-ab12cd", excerpt: "Short", content: "<p>English</p>", status: "DRAFT", aiDrafted: false, publishedAt: null, updatedAt: "" },
};

describe("toFormState", () => {
  it("starts a new article as an FAQ draft without a category", () => {
    expect(toFormState(null)).toEqual({
      type: "FAQ",
      categoryId: "",
      sortOrder: 0,
      th: { title: "", excerpt: "", content: "", status: "DRAFT" },
      en: { title: "", excerpt: "", content: "", status: "DRAFT" },
    });
  });

  it("copies a saved article, with empty English fields when there is no English", () => {
    expect(toFormState(article)).toMatchObject({
      type: "GUIDE",
      categoryId: "c1",
      sortOrder: 4,
      th: { title: "ไทย", excerpt: "", content: "<p>ไทย</p>", status: "PUBLISHED" },
      en: { title: "English", excerpt: "Short", status: "DRAFT" },
    });
    expect(toFormState({ ...article, categoryId: null, en: null })).toMatchObject({ categoryId: "", en: { title: "", content: "" } });
  });
});

describe("toFormState with a seed", () => {
  it("starts a new FAQ draft from the seed's title, content and category, with English empty", () => {
    const seed = { title: "ขอใบรับรองได้ที่ไหน", content: "<p>ที่ฝ่ายทะเบียน</p>", categoryId: "c9" };
    expect(toFormState(null, seed)).toEqual({
      type: "FAQ",
      categoryId: "c9",
      sortOrder: 0,
      th: { title: "ขอใบรับรองได้ที่ไหน", excerpt: "", content: "<p>ที่ฝ่ายทะเบียน</p>", status: "DRAFT" },
      en: { title: "", excerpt: "", content: "", status: "DRAFT" },
    });
    expect(toFormState(null, { ...seed, categoryId: null }).categoryId).toBe("");
  });

  it("ignores the seed for a saved article", () => {
    expect(toFormState(article, { title: "x", content: "<p>x</p>", categoryId: null })).toEqual(toFormState(article));
  });
});

describe("isBlankHtml and hasEnglish", () => {
  it("treats the editor's empty document as blank", () => {
    expect(isBlankHtml("")).toBe(true);
    expect(isBlankHtml("<p></p>")).toBe(true);
    expect(isBlankHtml("<p>&nbsp; </p><p><br></p>")).toBe(true);
    expect(isBlankHtml("<p>ก</p>")).toBe(false);
  });

  it("says English exists once it has a title or content", () => {
    const empty = toFormState(null);
    expect(hasEnglish(empty)).toBe(false);
    expect(hasEnglish({ ...empty, en: { ...empty.en, content: "<p></p>", title: " " } })).toBe(false);
    expect(hasEnglish({ ...empty, en: { ...empty.en, title: "T" } })).toBe(true);
    expect(hasEnglish({ ...empty, en: { ...empty.en, content: "<p>x</p>" } })).toBe(true);
  });
});

describe("withStatus", () => {
  it("takes English back to draft with Thai, and ignores publishing English beside a Thai draft", () => {
    const both = withStatus(withStatus(toFormState(article), "th", "PUBLISHED"), "en", "PUBLISHED");
    expect(both.en.status).toBe("PUBLISHED");
    const draft = withStatus(both, "th", "DRAFT");
    expect([draft.th.status, draft.en.status]).toEqual(["DRAFT", "DRAFT"]);
    expect(withStatus(draft, "en", "PUBLISHED").en.status).toBe("DRAFT");
  });
});

describe("formProblem", () => {
  const filled = toFormState(article);

  it("accepts a complete form and a new Thai draft with only a title", () => {
    expect(formProblem(filled)).toBeNull();
    const draft = toFormState(null);
    expect(formProblem({ ...draft, th: { ...draft.th, title: "ก" } })).toBeNull();
  });

  it("names what is missing", () => {
    expect(formProblem({ ...filled, th: { ...filled.th, title: " " } })).toBe("art.problem.thTitle");
    expect(formProblem({ ...filled, en: { ...filled.en, title: "" } })).toBe("art.problem.enTitle");
    expect(formProblem({ ...filled, th: { ...filled.th, content: "<p></p>" } })).toBe("content.error.contentRequired");
    expect(formProblem({ ...filled, en: { ...filled.en, status: "PUBLISHED", content: "<p></p>" } })).toBe("content.error.contentRequired");
    expect(formProblem({ ...filled, th: { ...filled.th, status: "DRAFT" }, en: { ...filled.en, status: "PUBLISHED" } })).toBe(
      "content.error.enNeedsTh",
    );
  });
});

describe("toPayload", () => {
  it("sends both languages when English is filled", () => {
    expect(toPayload(toFormState(article), true)).toEqual({
      type: "GUIDE",
      categoryId: "c1",
      sortOrder: 4,
      th: { title: "ไทย", excerpt: "", content: "<p>ไทย</p>", status: "PUBLISHED" },
      en: { title: "English", excerpt: "Short", content: "<p>English</p>", status: "DRAFT" },
    });
  });

  it("leaves English out when it was never there, and sends null to delete one that was", () => {
    const thaiOnly = toFormState({ ...article, categoryId: null, en: null });
    expect(toPayload(thaiOnly, false)).toEqual({
      type: "GUIDE",
      categoryId: null,
      sortOrder: 4,
      th: { title: "ไทย", excerpt: "", content: "<p>ไทย</p>", status: "PUBLISHED" },
    });
    expect(toPayload(thaiOnly, true).en).toBeNull();
  });
});

describe("draftProblem (spec §6 step 1)", () => {
  it("allows a draft only for a saved article without unsaved changes, with Thai content, whose English is not published", () => {
    expect(draftProblem(null, false)).toBe("art.draft.needSave");
    expect(draftProblem(article, true)).toBe("art.draft.needSave");
    expect(draftProblem({ ...article, th: { ...article.th, content: "<p></p>" } }, false)).toBe("art.draft.needThai");
    expect(draftProblem({ ...article, en: { ...article.en!, status: "PUBLISHED" } }, false)).toBe("art.draft.enPublished");
    expect(draftProblem(article, false)).toBeNull();
    expect(draftProblem({ ...article, en: null }, false)).toBeNull();
  });
});

describe("draftWaitExpired (plan 1E final review: the save lock of a running draft is bounded)", () => {
  it("lets the form wait five minutes for a running draft, and no longer", () => {
    const startedAt = 1_000_000;
    expect(DRAFT_WAIT_MS).toBe(5 * 60_000);
    expect(draftWaitExpired(startedAt, startedAt)).toBe(false);
    expect(draftWaitExpired(startedAt, startedAt + DRAFT_WAIT_MS - 1)).toBe(false);
    expect(draftWaitExpired(startedAt, startedAt + DRAFT_WAIT_MS)).toBe(true);
    expect(draftWaitExpired(startedAt, startedAt + 60 * 60_000)).toBe(true);
  });
});
