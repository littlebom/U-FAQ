import { describe, expect, it } from "vitest";
import { articlePath, categoryPath, decodeSlug } from "./paths";

describe("paths", () => {
  it("builds encoded Portal paths", () => {
    expect(articlePath("en", "how-to-enrol-ab12cd")).toBe("/en/a/how-to-enrol-ab12cd");
    expect(articlePath("th", "วิธี-ab12cd")).toBe("/th/a/%E0%B8%A7%E0%B8%B4%E0%B8%98%E0%B8%B5-ab12cd");
    expect(categoryPath("th", "registration")).toBe("/th/c/registration");
  });

  it("decodes the percent-encoded params Next passes, and leaves decoded or broken input alone", () => {
    expect(decodeSlug("%E0%B8%A7%E0%B8%B4%E0%B8%98%E0%B8%B5-ab12cd")).toBe("วิธี-ab12cd");
    expect(decodeSlug("วิธี-ab12cd")).toBe("วิธี-ab12cd");
    expect(decodeSlug("%E0%B8")).toBe("%E0%B8");
  });
});
