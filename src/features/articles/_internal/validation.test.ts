import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  articleListQuery,
  cleanQuery,
  createArticleInput,
  createCategoryInput,
  publicArticlesQuery,
  reorderCategoriesInput,
  updateArticleInput,
  updateCategoryInput,
} from "./validation";
import { slugifyLatin } from "./category-slug";

describe("slugifyLatin", () => {
  it("makes a lowercase Latin slug and drops everything else", () => {
    expect(slugifyLatin("  Student Registration & Fees  ")).toBe("student-registration-fees");
    expect(slugifyLatin("ทะเบียน Registration 2026")).toBe("registration-2026");
    expect(slugifyLatin("ภาษาไทยล้วน")).toBe("");
  });
});

describe("createCategoryInput", () => {
  it("needs a Latin slug and a Thai name; English is optional", () => {
    const parsed = createCategoryInput.parse({ slug: " Registration ", th: { name: " ทะเบียน " } });
    expect(parsed).toEqual({ slug: "registration", icon: null, isActive: true, th: { name: "ทะเบียน", description: null }, en: null });
    expect(createCategoryInput.safeParse({ slug: "ทะเบียน", th: { name: "ทะเบียน" } }).success).toBe(false);
    expect(createCategoryInput.safeParse({ slug: "a--b", th: { name: "ก" } }).success).toBe(false);
    expect(createCategoryInput.safeParse({ slug: "ok", th: { name: " " } }).success).toBe(false);
  });

  it("turns empty optional texts into null", () => {
    const parsed = createCategoryInput.parse({ slug: "x", icon: "", th: { name: "ก", description: "" }, en: { name: "A", description: " d " } });
    expect(parsed.icon).toBeNull();
    expect(parsed.th.description).toBeNull();
    expect(parsed.en).toEqual({ name: "A", description: "d" });
  });
});

describe("updateCategoryInput", () => {
  it("accepts partial changes, null to remove English, and refuses an empty body", () => {
    expect(updateCategoryInput.parse({ isActive: false })).toEqual({ isActive: false });
    expect(updateCategoryInput.parse({ en: null, icon: "" })).toEqual({ en: null, icon: null });
    expect(updateCategoryInput.safeParse({}).success).toBe(false);
    expect(updateCategoryInput.safeParse({ slug: "new-slug" }).success).toBe(false);
  });
});

describe("reorderCategoriesInput", () => {
  it("takes a list of uuids", () => {
    const ids = [randomUUID(), randomUUID()];
    expect(reorderCategoriesInput.parse({ ids })).toEqual({ ids });
    expect(reorderCategoriesInput.safeParse({ ids: ["x"] }).success).toBe(false);
    expect(reorderCategoriesInput.safeParse({ ids: [] }).success).toBe(false);
  });
});

describe("createArticleInput", () => {
  it("fills the defaults and leaves the status to the service when it is not given", () => {
    expect(createArticleInput.parse({ th: { title: " หัวข้อ ", content: "<p>x</p>" } })).toEqual({
      type: "FAQ",
      categoryId: null,
      sortOrder: 0,
      th: { title: "หัวข้อ", excerpt: null, content: "<p>x</p>" },
      en: null,
    });
  });

  it("needs a Thai title, and refuses an unknown type or status", () => {
    expect(createArticleInput.safeParse({ th: { title: " ", content: "" } }).success).toBe(false);
    expect(createArticleInput.safeParse({ en: { title: "E", content: "" } }).success).toBe(false);
    expect(createArticleInput.safeParse({ type: "NEWS", th: { title: "ก", content: "" } }).success).toBe(false);
    expect(createArticleInput.safeParse({ th: { title: "ก", content: "", status: "ARCHIVED" } }).success).toBe(false);
  });
});

describe("updateArticleInput", () => {
  it("accepts partial changes and null to remove English, and refuses an empty body", () => {
    expect(updateArticleInput.parse({ sortOrder: 3 })).toEqual({ sortOrder: 3 });
    expect(updateArticleInput.parse({ en: null, categoryId: null })).toEqual({ en: null, categoryId: null });
    expect(updateArticleInput.safeParse({}).success).toBe(false);
    expect(updateArticleInput.safeParse({ sortOrder: -1 }).success).toBe(false);
  });
});

describe("cleanQuery and articleListQuery", () => {
  it("drops empty values, takes the first of a repeated one, and fills paging defaults", () => {
    const cleaned = cleanQuery({ status: "", type: "GUIDE", categoryId: ["none", "x"], page: undefined });
    expect(cleaned).toEqual({ type: "GUIDE", categoryId: "none" });
    expect(articleListQuery.parse(cleaned)).toEqual({ type: "GUIDE", categoryId: "none", page: 1, perPage: 20 });
  });

  it("reads URLSearchParams and coerces numbers", () => {
    expect(articleListQuery.parse(cleanQuery(new URLSearchParams("status=DRAFT&page=2&perPage=5")))).toEqual({
      status: "DRAFT",
      page: 2,
      perPage: 5,
    });
    expect(articleListQuery.safeParse({ perPage: "500" }).success).toBe(false);
  });
});

describe("publicArticlesQuery", () => {
  it("defaults to Thai and refuses another language", () => {
    expect(publicArticlesQuery.parse({})).toEqual({ locale: "th" });
    expect(publicArticlesQuery.parse({ locale: "en", category: "registration", type: "FAQ" })).toEqual({
      locale: "en",
      category: "registration",
      type: "FAQ",
    });
    expect(publicArticlesQuery.safeParse({ locale: "fr" }).success).toBe(false);
  });
});

describe("articleListQuery indexStatus", () => {
  it("accepts the four index states and nothing else", () => {
    expect(articleListQuery.parse({ indexStatus: "FAILED" }).indexStatus).toBe("FAILED");
    expect(articleListQuery.safeParse({ indexStatus: "DONE" }).success).toBe(false);
  });
});

describe("articleListQuery needs", () => {
  it("accepts the three groups and any, and refuses anything else", () => {
    for (const needs of ["any", "noEnglish", "aiDraft", "indexFailed"]) {
      expect(articleListQuery.parse({ needs })).toMatchObject({ needs });
    }
    expect(articleListQuery.parse({}).needs).toBeUndefined();
    expect(articleListQuery.safeParse({ needs: "everything" }).success).toBe(false);
  });
});
