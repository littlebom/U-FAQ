import { describe, expect, it } from "vitest";
import { draftBlock, pickTranslation, publishFields, resolveEnglishStatus } from "./rules";

describe("resolveEnglishStatus (spec §4)", () => {
  it("refuses to publish English while Thai is a draft", () => {
    expect(resolveEnglishStatus({ currentEn: null, nextTh: "DRAFT", requestedEn: "PUBLISHED" })).toEqual({
      ok: false,
      code: "EN_NEEDS_TH_PUBLISHED",
    });
    expect(resolveEnglishStatus({ currentEn: "PUBLISHED", nextTh: "DRAFT", requestedEn: "PUBLISHED" }).ok).toBe(false);
  });

  it("lets English be published with Thai, and stay a draft beside a published Thai", () => {
    expect(resolveEnglishStatus({ currentEn: "DRAFT", nextTh: "PUBLISHED", requestedEn: "PUBLISHED" })).toEqual({
      ok: true,
      en: "PUBLISHED",
      cascaded: false,
    });
    expect(resolveEnglishStatus({ currentEn: null, nextTh: "PUBLISHED", requestedEn: "DRAFT" })).toEqual({
      ok: true,
      en: "DRAFT",
      cascaded: false,
    });
  });

  it("sets a published English back to draft when Thai goes back to draft and English is not mentioned", () => {
    expect(resolveEnglishStatus({ currentEn: "PUBLISHED", nextTh: "DRAFT" })).toEqual({ ok: true, en: "DRAFT", cascaded: true });
  });

  it("leaves English as it is otherwise, including when there is none", () => {
    expect(resolveEnglishStatus({ currentEn: "PUBLISHED", nextTh: "PUBLISHED" })).toEqual({ ok: true, en: "PUBLISHED", cascaded: false });
    expect(resolveEnglishStatus({ currentEn: "DRAFT", nextTh: "DRAFT" })).toEqual({ ok: true, en: "DRAFT", cascaded: false });
    expect(resolveEnglishStatus({ currentEn: null, nextTh: "DRAFT" })).toEqual({ ok: true, en: null, cascaded: false });
  });
});

describe("publishFields", () => {
  const now = new Date("2026-12-09T10:00:00Z");
  const earlier = new Date("2026-01-01T00:00:00Z");

  it("stamps the first publication and queues the translation for indexing", () => {
    expect(publishFields(null, "PUBLISHED", now)).toEqual({ publishedAt: now, indexStatus: "PENDING", indexError: null });
  });

  it("keeps the first publication date on a later save", () => {
    expect(publishFields({ publishedAt: earlier }, "PUBLISHED", now).publishedAt).toBe(earlier);
  });

  it("clears the index state of a draft, and keeps the date it was first published", () => {
    expect(publishFields({ publishedAt: earlier }, "DRAFT", now)).toEqual({
      publishedAt: earlier,
      indexStatus: "NONE",
      indexError: null,
      indexedAt: null,
    });
    expect(publishFields(null, "DRAFT", now).publishedAt).toBeNull();
  });
});

describe("pickTranslation", () => {
  const th = { locale: "th" as const, title: "ไทย" };
  const en = { locale: "en" as const, title: "English" };

  it("returns the requested language when it is there", () => {
    expect(pickTranslation([th, en], "en")).toBe(en);
    expect(pickTranslation([th, en], "th")).toBe(th);
  });

  it("falls back to Thai, and to null when nothing is published", () => {
    expect(pickTranslation([th], "en")).toBe(th);
    expect(pickTranslation([], "en")).toBeNull();
  });
});

describe("draftBlock (plan 1E decision 6)", () => {
  const draft = { status: "DRAFT" as const, aiDrafted: false, version: "2026-12-09T01:00:00.000Z" };

  it("lets a draft be written when there is no English, or English is the version the person confirmed", () => {
    expect(draftBlock(null, null)).toBeNull();
    expect(draftBlock(draft, "2026-12-09T01:00:00.000Z")).toBeNull();
  });

  it("never lets a published English be written", () => {
    expect(draftBlock({ ...draft, status: "PUBLISHED" }, draft.version)).toBe("EN_PUBLISHED");
    expect(draftBlock({ ...draft, status: "PUBLISHED", aiDrafted: true }, null)).toBe("EN_PUBLISHED");
  });

  it("stops when a person saved or deleted English after the request, but not for an unreviewed AI draft", () => {
    expect(draftBlock(null, "2026-12-09T01:00:00.000Z")).toBe("EN_CHANGED");
    expect(draftBlock(draft, "2026-12-09T00:00:00.000Z")).toBe("EN_CHANGED");
    expect(draftBlock(draft, null)).toBe("EN_CHANGED");
    expect(draftBlock({ ...draft, aiDrafted: true }, "2026-12-09T00:00:00.000Z")).toBeNull();
  });
});
