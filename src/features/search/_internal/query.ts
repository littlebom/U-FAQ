import { QUERY_MAX_CHARS, QUERY_MIN_CHARS } from "./constants";

export type QueryCheck = { ok: true; query: string } | { ok: false; reason: "short" | "long" };

/** Spec §8 step 1: spaces collapsed and trimmed, 2–200 characters (code points, so Thai marks count as the database does). */
export function normalizeQuery(raw: string): QueryCheck {
  const query = raw.replace(/\s+/g, " ").trim();
  const length = Array.from(query).length;
  if (length < QUERY_MIN_CHARS) return { ok: false, reason: "short" };
  if (length > QUERY_MAX_CHARS) return { ok: false, reason: "long" };
  return { ok: true, query };
}
