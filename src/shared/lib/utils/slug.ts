/**
 * A URL slug: a kebab-case base that keeps letters, combining marks and numbers of every script (Thai vowel and tone
 * marks are combining marks), plus a short random suffix for uniqueness.
 */
export function generateSlug(title: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, "") // keep letters, marks, numbers, spaces, hyphens
    .replace(/[\s_]+/g, "-") // spaces and underscores become hyphens
    .replace(/-+/g, "-") // collapse repeated hyphens
    .replace(/^-|-$/g, ""); // trim leading and trailing hyphens

  const suffix = Math.random().toString(36).substring(2, 8);
  return `${base}-${suffix}`;
}
