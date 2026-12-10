/** Splits `text` into plain and matching parts: the whole query and each of its words (2+ characters), ignoring case. */
export function highlightParts(text: string, query: string): Array<{ text: string; match: boolean }> {
  const terms = [...new Set([query, ...query.split(/\s+/)])].filter((term) => Array.from(term).length >= 2);
  if (terms.length === 0) return [{ text, match: false }];
  // Longest first, so the whole query wins over one of its words.
  const escaped = terms.sort((a, b) => b.length - a.length).map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  // With a capture group, split() keeps the matches: they are the odd items.
  return text
    .split(new RegExp(`(${escaped.join("|")})`, "giu"))
    .map((part, index) => ({ text: part, match: index % 2 === 1 }))
    .filter((part) => part.text !== "");
}
