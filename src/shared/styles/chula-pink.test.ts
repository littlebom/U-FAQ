import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, readCustomProperties } from "./contrast";

const css = readFileSync(join(import.meta.dirname, "chula-pink.css"), "utf8");
const LIGHT = '[data-palette="chula-pink"]';
const DARK = '[data-palette="chula-pink"].dark,[data-palette="chula-pink"][data-theme="dark"]';
const modes = { light: readCustomProperties(css, LIGHT), dark: readCustomProperties(css, DARK) };

/** Text colours, and the surfaces text sits on: every pair must reach WCAG AA for normal text. */
const TEXT = ["--text", "--text-2", "--text-muted", "--brand-ink", "--brand2"];
const SURFACES = ["--bg-base", "--bg-light", "--isl-surface"];

describe("chula-pink palette", () => {
  it("uses the official Chula pink #DA5F8E as --brand in both modes", () => {
    expect(modes.light["--brand"]).toBe("#DA5F8E");
    expect(modes.dark["--brand"]).toBe("#DA5F8E");
  });

  for (const [mode, tokens] of Object.entries(modes)) {
    it(`${mode}: every text colour reaches 4.5:1 on every surface`, () => {
      const failures: string[] = [];
      for (const fg of TEXT) {
        for (const bg of SURFACES) {
          const ratio = contrastRatio(tokens[fg], tokens[bg]);
          if (ratio < 4.5) failures.push(`${fg} on ${bg} = ${ratio.toFixed(2)}`);
        }
      }
      expect(failures).toEqual([]);
    });

    it(`${mode}: button text (--on-brand) reaches 4.5:1 on --brand-deep`, () => {
      expect(contrastRatio(tokens["--on-brand"], tokens["--brand-deep"])).toBeGreaterThanOrEqual(4.5);
    });

    it(`${mode}: every chart series reaches 3:1 as a graphic on cards`, () => {
      for (const series of ["--chart-index", "--chart-search", "--chart-translate", "--chart-chat"]) {
        expect(contrastRatio(tokens[series], tokens["--isl-surface"]), series).toBeGreaterThanOrEqual(3);
      }
    });

    it(`${mode}: white text reaches 4.5:1 on both ends of the sign-out button's gradient (--isl-ink-panel)`, () => {
      const ends = tokens["--isl-ink-panel"].match(/#[0-9a-f]{6}/gi) ?? [];
      expect(ends).toHaveLength(2);
      for (const end of ends) expect(contrastRatio(tokens["--on-brand"], end), end).toBeGreaterThanOrEqual(4.5);
    });

    it(`${mode}: --brand reaches 3:1 as a graphic on the page and on cards`, () => {
      expect(contrastRatio(tokens["--brand"], tokens["--bg-base"])).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(tokens["--brand"], tokens["--isl-surface"])).toBeGreaterThanOrEqual(3);
    });
  }

  it("declares every light token again for dark mode (a light-only token would leak into dark mode)", () => {
    const missing = Object.keys(modes.light).filter((name) => !(name in modes.dark));
    expect(missing).toEqual([]);
  });
});
