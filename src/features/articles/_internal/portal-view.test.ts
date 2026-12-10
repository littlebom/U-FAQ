import { describe, expect, it } from "vitest";
import { articleCount, groupByType, hreflangPaths } from "./portal-view";
import type { PublicArticleLink } from "./types";

const link = (id: string, type: "FAQ" | "GUIDE"): PublicArticleLink => ({
  id,
  type,
  title: id,
  slug: id,
  excerpt: null,
  updatedAt: "2026-12-01T00:00:00.000Z",
  contentLocale: "th",
  category: null,
});

describe("groupByType", () => {
  it("puts FAQ before guides and keeps the order inside each group", () => {
    expect(groupByType([link("g1", "GUIDE"), link("f1", "FAQ"), link("g2", "GUIDE"), link("f2", "FAQ")])).toEqual([
      { type: "FAQ", items: [link("f1", "FAQ"), link("f2", "FAQ")] },
      { type: "GUIDE", items: [link("g1", "GUIDE"), link("g2", "GUIDE")] },
    ]);
  });

  it("leaves out an empty group", () => {
    expect(groupByType([link("g1", "GUIDE")])).toEqual([{ type: "GUIDE", items: [link("g1", "GUIDE")] }]);
    expect(groupByType([])).toEqual([]);
  });
});

describe("hreflangPaths", () => {
  it("lists both languages, with Thai as the default, when both are published", () => {
    expect(hreflangPaths({ th: "วิธี-ab12cd", en: "how-ef34gh" })).toEqual({
      th: "/th/a/%E0%B8%A7%E0%B8%B4%E0%B8%98%E0%B8%B5-ab12cd",
      en: "/en/a/how-ef34gh",
      "x-default": "/th/a/%E0%B8%A7%E0%B8%B4%E0%B8%98%E0%B8%B5-ab12cd",
    });
  });

  it("returns null when only one language is published", () => {
    expect(hreflangPaths({ th: "only-thai" })).toBeNull();
    expect(hreflangPaths({})).toBeNull();
  });
});

describe("articleCount", () => {
  it("uses the singular in English for one article only", () => {
    expect(articleCount("en", 1)).toBe("1 article");
    expect(articleCount("en", 0)).toBe("0 articles");
    expect(articleCount("en", 2)).toBe("2 articles");
  });

  it("has one form in Thai", () => {
    expect(articleCount("th", 1)).toBe("1 บทความ");
    expect(articleCount("th", 5)).toBe("5 บทความ");
  });
});
