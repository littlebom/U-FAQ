/** A category slug: Latin letters and digits in hyphen-separated groups. One slug serves both languages (spec §4). */
export const CATEGORY_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A slug suggestion from an English name. Thai letters are dropped, so a Thai-only name gives "". */
export function slugifyLatin(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/, "");
}
