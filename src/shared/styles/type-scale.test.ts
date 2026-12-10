import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// `text-` followed by a bracketed size, or one of Tailwind's own sizes: both bypass the scale in type-scale.css.
const OFF_SCALE = /\btext-(?:\[[\d.]+(?:px|rem|em)\]|(?:xs|sm|base|lg|xl|\dxl)\b)/g;

describe("type scale", () => {
  it("is the only source of font sizes in components", () => {
    const found = globSync("src/**/*.{ts,tsx}")
      .filter((file) => !file.includes(".test."))
      .flatMap((file) => (readFileSync(file, "utf8").match(OFF_SCALE) ?? []).map((size) => `${file}: ${size}`));
    expect(found).toEqual([]);
  });
});
