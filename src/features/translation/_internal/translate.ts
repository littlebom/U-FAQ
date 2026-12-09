import type { AiProvider } from "@/shared/lib/ai/types";
import { stripHtml } from "@/shared/lib/utils/text";
import { EXCERPT_MAX_CHARS, PIECE_TRIES, TITLE_MAX_CHARS } from "./constants";
import { cleanLine, EXCERPT_SYSTEM, HTML_SYSTEM, stripFence, TITLE_SYSTEM } from "./prompt";
import { blockShape, linkTargets, packSegments } from "./segments";

export interface ThaiText {
  title: string;
  excerpt: string | null;
  /** sanitized HTML, as stored */
  content: string;
}
export type EnglishText = ThaiText;

/** The model answered, but not with something usable. The message names the piece and never quotes the article. */
export class TranslationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TranslationError";
  }
}

/** Plan 1E decision 5: same block tags in the same order, same link targets, and text where the source has text. */
function sameMarkup(source: string, answer: string): boolean {
  if (blockShape(source) !== blockShape(answer)) return false;
  if (linkTargets(source).join("\n") !== linkTargets(answer).join("\n")) return false;
  return stripHtml(source) === "" || stripHtml(answer) !== "";
}

/** One piece: ask, check, ask once more when the answer is not usable (SRC translate-caption.service.ts). */
async function translatePiece(ai: AiProvider, system: string, prompt: string, label: string, accept: (answer: string) => string | null): Promise<string> {
  for (let attempt = 1; attempt <= PIECE_TRIES; attempt++) {
    const { text } = await ai.generateText({ system, prompt });
    const accepted = accept(text);
    if (accepted !== null) return accepted;
  }
  throw new TranslationError(`the model's answer for ${label} was not usable after ${PIECE_TRIES} tries`);
}

/**
 * Thai title, excerpt and HTML → an English draft (spec §6 step 3). One call per piece, one after another. The HTML is
 * translated segment by segment; every answer passes `sanitize` and must keep the segment's markup.
 */
export async function translateArticle(ai: AiProvider, source: ThaiText, sanitize: (html: string) => string): Promise<EnglishText> {
  const title = await translatePiece(ai, TITLE_SYSTEM, source.title, "the title", (answer) => cleanLine(answer, TITLE_MAX_CHARS) || null);
  const excerpt = source.excerpt
    ? await translatePiece(ai, EXCERPT_SYSTEM, source.excerpt, "the excerpt", (answer) => cleanLine(answer, EXCERPT_MAX_CHARS) || null)
    : null;

  const segments = packSegments(source.content);
  const parts: string[] = [];
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index];
    parts.push(
      await translatePiece(ai, HTML_SYSTEM, segment, `segment ${index + 1} of ${segments.length}`, (answer) => {
        const html = sanitize(stripFence(answer));
        return sameMarkup(segment, html) ? html : null;
      }),
    );
  }
  return { title, excerpt, content: parts.join("") };
}
