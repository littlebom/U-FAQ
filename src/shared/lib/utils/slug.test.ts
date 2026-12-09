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
});
