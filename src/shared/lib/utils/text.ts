/**
 * Plain-text extractors for excerpts, search indexing, and LLM context.
 * Single source of truth — previously duplicated in the AI-tutor chat route
 * (`tiptapToPlainText`) and the knowledge-base service (`stripHtml`).
 */

const TIPTAP_BLOCK_TYPES = [
  "paragraph",
  "heading",
  "blockquote",
  "listItem",
  "bulletList",
  "orderedList",
  "codeBlock",
];

/** Recursively flatten a Tiptap JSON node to plain text (block nodes add a newline). */
export function tiptapToPlainText(node: unknown, maxLen = 4000): string {
  if (!node || typeof node !== "object") return "";
  const n = node as Record<string, unknown>;

  if (n.type === "text") return typeof n.text === "string" ? n.text : "";

  const children = Array.isArray(n.content)
    ? (n.content as unknown[]).map((c) => tiptapToPlainText(c, maxLen)).join("")
    : "";

  const text = TIPTAP_BLOCK_TYPES.includes(n.type as string) ? children + "\n" : children;
  return text.slice(0, maxLen);
}

/** Strip HTML tags + decode common entities → plain text. */
export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}
