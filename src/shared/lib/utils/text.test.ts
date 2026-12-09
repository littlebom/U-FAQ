import { describe, expect, it } from "vitest";
import { stripHtml } from "./text";

describe("stripHtml", () => {
  it("removes tags, decodes entities and collapses whitespace", () => {
    expect(stripHtml("<h2>หัวข้อ</h2>\n<p>A &amp; B&nbsp;&lt;c&gt;</p>")).toBe("หัวข้อ A & B <c>");
  });
});
