import { describe, expect, it } from "vitest";
import { contrastRatio, readCustomProperties } from "./contrast";

describe("contrastRatio", () => {
  it("is 21 for black on white and 1 for a colour on itself", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#DA5F8E", "#DA5F8E")).toBeCloseTo(1, 5);
  });

  it("is symmetric and accepts #RGB", () => {
    expect(contrastRatio("#fff", "#DA5F8E")).toBeCloseTo(contrastRatio("#DA5F8E", "#FFFFFF"), 5);
  });

  it("matches the known value for Chula pink on white (3.50)", () => {
    expect(contrastRatio("#DA5F8E", "#FFFFFF")).toBeCloseTo(3.5, 1);
  });

  it("rejects anything but a hex colour", () => {
    expect(() => contrastRatio("rgba(0,0,0,.5)", "#FFFFFF")).toThrow(/hex/);
  });
});

describe("readCustomProperties", () => {
  const css = `/* a comment { } */
[data-x]{ --a:#111111; --b: linear-gradient(90deg, rgba(1,2,3,.5) 0%, #fff 100%); }
[data-x].dark,
[data-x][data-theme="dark"]{ --a:#EEEEEE; }`;

  it("reads the custom properties of the block whose selector list matches", () => {
    expect(readCustomProperties(css, "[data-x]")).toEqual({
      "--a": "#111111",
      "--b": "linear-gradient(90deg, rgba(1,2,3,.5) 0%, #fff 100%)",
    });
    expect(readCustomProperties(css, '[data-x].dark,[data-x][data-theme="dark"]')).toEqual({ "--a": "#EEEEEE" });
  });

  it("throws when no block has that selector", () => {
    expect(() => readCustomProperties(css, ".nope")).toThrow(/\.nope/);
  });
});
