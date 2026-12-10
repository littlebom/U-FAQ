import { describe, expect, it } from "vitest";
import { highlightParts } from "./highlight";

const marked = (text: string, query: string) =>
  highlightParts(text, query)
    .map((part) => (part.match ? `[${part.text}]` : part.text))
    .join("");

describe("highlightParts", () => {
  it("marks the query inside Thai text, which has no spaces between words", () => {
    expect(marked("หน่วยตรวจสอบภายใน", "ตรวจสอบ")).toBe("หน่วย[ตรวจสอบ]ภายใน");
  });
  it("marks the whole query before its words, ignoring case", () => {
    expect(marked("Course registration: a course", "course registration")).toBe("[Course registration]: a [course]");
  });
  it("takes special characters literally and ignores one-letter words", () => {
    expect(marked("C++ (a) and a.b", "C++ a")).toBe("[C++] (a) and a.b");
  });
  it("returns the text unmarked when nothing matches", () => {
    expect(highlightParts("ข้อความ", "อื่น")).toEqual([{ text: "ข้อความ", match: false }]);
  });
});
