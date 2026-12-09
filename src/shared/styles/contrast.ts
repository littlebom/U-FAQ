/** WCAG 2.x contrast for hex colours, and a reader for the custom properties of one CSS rule. Used by the palette tests. */

function channels(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`not a hex colour: ${hex}`);
  const digits = m[1].length === 3 ? [...m[1]].map((d) => d + d).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const normalizeSelector = (selector: string) =>
  selector
    .split(",")
    .map((part) => part.trim())
    .join(",");

/** The `--*` declarations of the rule whose selector list equals `selector` (whitespace around commas ignored). */
export function readCustomProperties(css: string, selector: string): Record<string, string> {
  const wanted = normalizeSelector(selector);
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const match of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (normalizeSelector(match[1]) !== wanted) continue;
    const props: Record<string, string> = {};
    for (const declaration of match[2].split(";")) {
      const colon = declaration.indexOf(":");
      const name = declaration.slice(0, colon).trim();
      if (colon < 0 || !name.startsWith("--")) continue;
      props[name] = declaration.slice(colon + 1).trim();
    }
    return props;
  }
  throw new Error(`no rule with selector ${selector}`);
}
