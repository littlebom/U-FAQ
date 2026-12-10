import { describe, expect, it } from "vitest";
import { needRows } from "./need-rows";
import type { NeedItem } from "./types";

const now = new Date("2026-12-10T03:00:00.000Z");
const item = (over: Partial<NeedItem>): NeedItem => ({
  kind: "noEnglish",
  articleId: "11111111-1111-4111-8111-111111111111",
  title: "ค่าเทอม",
  categoryName: "การเงิน",
  locale: null,
  at: "2026-12-09T22:00:00.000Z",
  ...over,
});

describe("needRows", () => {
  it("links to the article's edit page and says what is wrong after the category", () => {
    expect(needRows("th", [item({})], now)).toEqual([
      {
        key: "noEnglish-11111111-1111-4111-8111-111111111111-th",
        kind: "noEnglish",
        articleId: "11111111-1111-4111-8111-111111111111",
        href: "/admin/articles/11111111-1111-4111-8111-111111111111",
        title: "ค่าเทอม",
        detail: "การเงิน · มีเฉพาะภาษาไทย",
      },
    ]);
  });

  it("says when the AI wrote a draft and which language failed to index", () => {
    const rows = needRows("th", [item({ kind: "aiDraft", locale: "en" }), item({ kind: "indexFailed", locale: "en" }), item({ kind: "indexFailed", locale: "th" }), item({ kind: "indexFailed", locale: "both" })], now);
    expect(rows.map((row) => row.detail)).toEqual([
      "การเงิน · AI ร่างฉบับ English เมื่อ 5 ชั่วโมงที่แล้ว",
      "การเงิน · ฉบับ English ทำดัชนีไม่สำเร็จ",
      "การเงิน · ฉบับภาษาไทยทำดัชนีไม่สำเร็จ",
      "การเงิน · ฉบับภาษาไทยและ English ทำดัชนีไม่สำเร็จ",
    ]);
    expect(new Set(rows.map((row) => row.key)).size).toBe(4);
  });

  it("names a missing category and speaks English", () => {
    expect(needRows("th", [item({ categoryName: null })], now)[0].detail).toBe("ไม่มีหมวดหมู่ · มีเฉพาะภาษาไทย");
    expect(needRows("en", [item({ categoryName: null })], now)[0].detail).toBe("No category · Thai only");
  });
});
