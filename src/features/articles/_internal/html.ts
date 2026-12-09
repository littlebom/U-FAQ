import "server-only";
import DOMPurify from "isomorphic-dompurify";
import { stripHtml } from "@/shared/lib/utils/text";
import type { TocItem } from "./types";

/** What the editor can produce (TipTap StarterKit with headings 2 and 3), plus h4 for pasted text. Nothing else is stored. */
const ALLOWED_TAGS = ["p", "br", "strong", "em", "u", "s", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "code", "pre", "hr", "a"];
const ALLOWED_ATTR = ["href", "target", "rel"];
/** http(s), mailto, a path on this site or an anchor. Browsers read `/\` like `//` (another host), so neither may follow the first slash. */
const ALLOWED_URI = /^(?:https?:|mailto:|\/(?![\/\\])|#)/i;

let hooked = false;

/** Every link: never leaks the opener; web links open in a new tab, site links in the same one. */
function purifier() {
  if (!hooked) {
    // In development this module is evaluated again on reload while DOMPurify stays loaded: start from no hooks.
    DOMPurify.removeHooks("afterSanitizeAttributes");
    DOMPurify.addHook("afterSanitizeAttributes", (node) => {
      if (node.tagName !== "A") return;
      node.setAttribute("rel", "noopener noreferrer");
      if (/^https?:/i.test(node.getAttribute("href") ?? "")) node.setAttribute("target", "_blank");
      else node.removeAttribute("target");
    });
    hooked = true;
  }
  return DOMPurify;
}

/** Spec §10: article HTML passes through here before it is saved and again before it is shown. */
export function sanitizeHtml(html: string): string {
  // DOMPurify lets data-* and aria-* through unless told not to; article HTML carries only the three attributes above.
  return purifier().sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP: ALLOWED_URI,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
}

/** The plain text of sanitized HTML: the `contentText` column (spec §4). */
export function toPlainText(html: string): string {
  return stripHtml(html);
}

/** The excerpt to show: what staff typed, else the first 200 characters of the text (spec §4), else null. */
export function makeExcerpt(excerpt: string | null, contentText: string): string | null {
  const typed = excerpt?.trim();
  if (typed) return typed;
  return Array.from(contentText).slice(0, 200).join("") || null;
}

/**
 * Stored HTML made ready for the article page: sanitized again, with an id on each h2/h3 that has text, and the table
 * of contents those ids feed. Sanitized headings carry no attributes, so the pattern below matches all of them.
 */
export function prepareArticle(raw: string): { html: string; toc: TocItem[] } {
  const toc: TocItem[] = [];
  const html = sanitizeHtml(raw).replace(/<(h[23])>([\s\S]*?)<\/\1>/g, (whole, tag: string, inner: string) => {
    const text = stripHtml(inner);
    if (!text) return whole;
    const id = `sec-${toc.length + 1}`;
    toc.push({ id, text, level: tag === "h2" ? 2 : 3 });
    return `<${tag} id="${id}">${inner}</${tag}>`;
  });
  return { html, toc };
}
