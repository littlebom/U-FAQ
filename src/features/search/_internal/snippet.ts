import { SNIPPET_CHARS } from "./constants";

/** A chunk's text without its first line ("category › title › heading", spec §8 step 3). */
export function chunkBody(chunkText: string): string {
  const newline = chunkText.indexOf("\n");
  return newline === -1 ? chunkText : chunkText.slice(newline + 1);
}

/** At most `max` characters on one line: cut at a space in the last 40% when there is one, never before a combining mark, with "…". */
export function makeSnippet(text: string, max = SNIPPET_CHARS): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(flat);
  if (chars.length <= max) return flat;
  let end = max;
  const space = chars.lastIndexOf(" ", max);
  if (space > max * 0.6) end = space;
  while (end > 1 && /\p{M}/u.test(chars[end])) end--;
  return `${chars.slice(0, end).join("").trimEnd()}…`;
}
