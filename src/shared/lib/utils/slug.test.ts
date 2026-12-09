import { describe, expect, it } from "vitest";
import { generateSlug } from "./slug";

describe("generateSlug", () => {
  it("keeps Thai letters and turns spaces into hyphens", () => {
    expect(generateSlug("วิธี รีเซ็ต รหัสผ่าน")).toMatch(/^วิธี-รีเซ็ต-รหัสผ่าน-[a-z0-9]{1,6}$/);
  });

  it("lowercases Latin text and drops punctuation", () => {
    expect(generateSlug("  Hello, World!  ")).toMatch(/^hello-world-[a-z0-9]{1,6}$/);
  });

  it("gives two different slugs for the same title", () => {
    expect(generateSlug("same")).not.toBe(generateSlug("same"));
  });

  it("returns only the random suffix when the title has no letters or digits", () => {
    expect(generateSlug("!!! ??? ---")).toMatch(/^[a-z0-9]{1,6}$/);
  });

  it("has no leading or trailing hyphen on the base", () => {
    expect(generateSlug("--Hello--")).toMatch(/^hello-[a-z0-9]{1,6}$/);
    expect(generateSlug("- - Hello - -")).toMatch(/^hello-[a-z0-9]{1,6}$/);
  });

  it("caps a 600-character title at 200 characters without a trailing hyphen", () => {
    const slug = generateSlug("word ".repeat(120));
    const base = slug.slice(0, slug.lastIndexOf("-"));
    expect(Array.from(base).length).toBeLessThanOrEqual(200);
    expect(base.endsWith("-")).toBe(false);
    expect(slug).toMatch(/-[a-z0-9]{1,6}$/);
  });

  it("cuts a long Thai title on a code-point boundary", () => {
    const title = "การตั้งค่า ".repeat(60);
    const uncut = title.trim().replace(/\s+/g, "-");
    const slug = generateSlug(title);
    const base = slug.slice(0, slug.lastIndexOf("-"));
    expect(Array.from(base).length).toBeLessThanOrEqual(200);
    expect(uncut.startsWith(base)).toBe(true);
    expect(base).not.toMatch(/\uFFFD/);
  });
});
