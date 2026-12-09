import { SEGMENT_MAX_CHARS } from "./constants";

/**
 * Stored article HTML cut into pieces a model can translate in one call (plan 1E decision 4). The HTML was sanitized
 * when it was saved, so its tags are well formed and regular expressions are enough here.
 */
const BLOCK_TAGS = new Set(["p", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "pre", "hr"]);
// Only br and hr: stored HTML is sanitized, and its allow-list admits no other void tag. If it ever admits img, add it here.
const VOID_TAGS = new Set(["br", "hr"]);
const TAG = /<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi;

/** The top-level pieces of the HTML in order: each block element whole, and any run of text or inline tags between blocks. */
export function topLevelBlocks(html: string): string[] {
  const blocks: string[] = [];
  let start = 0;
  let depth = 0;
  const cutAt = (end: number) => {
    const piece = html.slice(start, end);
    if (piece.trim()) blocks.push(piece);
    start = end;
  };
  for (const match of html.matchAll(TAG)) {
    const closing = match[1] === "/";
    const name = match[2].toLowerCase();
    const end = match.index + match[0].length;
    if (VOID_TAGS.has(name)) {
      if (depth === 0 && name === "hr") {
        cutAt(match.index);
        cutAt(end);
      }
      continue;
    }
    if (!closing) {
      if (depth === 0 && BLOCK_TAGS.has(name)) cutAt(match.index);
      depth++;
      continue;
    }
    depth = Math.max(0, depth - 1);
    if (depth === 0 && BLOCK_TAGS.has(name)) cutAt(end);
  }
  cutAt(html.length);
  return blocks;
}

/** Whole top-level blocks packed in order into segments of at most `maxChars`. A longer block is a segment of its own. */
export function packSegments(html: string, maxChars = SEGMENT_MAX_CHARS): string[] {
  const segments: string[] = [];
  let buffer = "";
  for (const block of topLevelBlocks(html)) {
    if (buffer && buffer.length + block.length > maxChars) {
      segments.push(buffer);
      buffer = "";
    }
    buffer += block;
  }
  if (buffer) segments.push(buffer);
  return segments;
}

/**
 * The block tags of the HTML in the order they open, for comparing a translation with its source. A `p` directly inside
 * an `li` is left out: the editor stores `<li><p>…</p></li>`, and a model that answers `<li>…</li>` kept the structure.
 */
export function blockShape(html: string): string {
  const names: string[] = [];
  const open: string[] = [];
  for (const match of html.matchAll(TAG)) {
    const name = match[2].toLowerCase();
    if (VOID_TAGS.has(name)) {
      if (BLOCK_TAGS.has(name)) names.push(name);
      continue;
    }
    if (match[1] === "/") {
      open.pop();
      continue;
    }
    if (BLOCK_TAGS.has(name) && !(name === "p" && open[open.length - 1] === "li")) names.push(name);
    open.push(name);
  }
  return names.join(" ");
}

/** The href of every link, sorted. */
export function linkTargets(html: string): string[] {
  return [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/gi)].map((match) => match[1]).sort();
}
