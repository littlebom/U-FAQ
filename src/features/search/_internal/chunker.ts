import { createHash } from "node:crypto";
import { MAX_CHUNK_CHARS } from "./constants";

/**
 * Article HTML → chunks (spec §8 step 3), ported from SRC's chunkTiptapLesson to take sanitized HTML (spec §12).
 * Sections start at h1–h3; a body holds whole paragraphs up to MAX_CHUNK_CHARS; every chunk starts with a header line
 * "category › title › heading". The HTML was sanitized when it was saved, so regular expressions are enough here.
 */
export interface ChunkDraft {
  chunkIndex: number;
  chunkText: string;
  contentHash: string;
}

const HEADING = /<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1\s*>/gi;
const BLOCK_END = /<\/(?:p|li|h[1-6]|blockquote|pre|ul|ol|div)\s*>|<br\s*\/?>|<hr\b[^>]*>/gi;
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith("#")) {
      const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** The paragraphs of an HTML fragment: one per block element or line break, tags removed, entities decoded, spaces collapsed. */
export function htmlParagraphs(html: string): string[] {
  return decode(html.replace(BLOCK_END, "\n").replace(/<[^>]*>/g, ""))
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

const length = (text: string) => Array.from(text).length;
const isMark = (ch: string | undefined) => ch !== undefined && /\p{M}/u.test(ch);

/** A paragraph longer than the limit, cut at the last space past the middle of each window, else at the limit, never before a combining mark. */
function cut(paragraph: string): string[] {
  const chars = Array.from(paragraph);
  const pieces: string[] = [];
  let start = 0;
  while (chars.length - start > MAX_CHUNK_CHARS) {
    let end = start + MAX_CHUNK_CHARS;
    const space = chars.lastIndexOf(" ", end - 1);
    if (space > start + MAX_CHUNK_CHARS / 2) end = space;
    while (end > start + 1 && isMark(chars[end])) end--;
    pieces.push(chars.slice(start, end).join("").trim());
    start = end;
  }
  pieces.push(chars.slice(start).join("").trim());
  return pieces.filter(Boolean);
}

/** Paragraphs packed in order into bodies of at most MAX_CHUNK_CHARS. */
function pack(paragraphs: string[]): string[] {
  const bodies: string[] = [];
  let buffer = "";
  for (const paragraph of paragraphs.flatMap((p) => (length(p) > MAX_CHUNK_CHARS ? cut(p) : [p]))) {
    if (buffer && length(buffer) + 1 + length(paragraph) > MAX_CHUNK_CHARS) {
      bodies.push(buffer);
      buffer = "";
    }
    buffer = buffer ? `${buffer}\n${paragraph}` : paragraph;
  }
  if (buffer) bodies.push(buffer);
  return bodies;
}

/** The chunks that need an embedding (spec §8 step 4): those whose hash has none yet, each hash once. */
export function missingChunks(drafts: readonly ChunkDraft[], embeddedHashes: ReadonlySet<string>): ChunkDraft[] {
  const out = new Map<string, ChunkDraft>();
  for (const draft of drafts) if (!embeddedHashes.has(draft.contentHash) && !out.has(draft.contentHash)) out.set(draft.contentHash, draft);
  return [...out.values()];
}

/** SHA-256 of a chunk's text (spec §4 `contentHash`). */
export function contentHash(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function chunkArticle(input: { categoryName: string | null; title: string; html: string }): ChunkDraft[] {
  const sections: Array<{ heading: string | null; html: string }> = [];
  let last = 0;
  let heading: string | null = null;
  for (const match of input.html.matchAll(HEADING)) {
    sections.push({ heading, html: input.html.slice(last, match.index) });
    heading = htmlParagraphs(match[2]).join(" ") || null;
    last = match.index + match[0].length;
  }
  sections.push({ heading, html: input.html.slice(last) });

  const chunks: ChunkDraft[] = [];
  for (const section of sections) {
    const header = [input.categoryName, input.title, section.heading]
      .map((part) => part?.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join(" › ");
    for (const body of pack(htmlParagraphs(section.html))) {
      const chunkText = `${header}\n${body}`;
      chunks.push({ chunkIndex: chunks.length, chunkText, contentHash: contentHash(chunkText) });
    }
  }
  return chunks;
}
