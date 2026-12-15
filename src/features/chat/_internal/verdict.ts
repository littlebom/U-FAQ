import { z } from "zod";
import { ANSWER_MAX_CHARS } from "./constants";

/** What a model reply comes to (spec 3 §5 step 6). `sources` are passage numbers, from 1, in the order the model gave. */
export type Verdict = { outcome: "ANSWERED"; answer: string; sources: number[] } | { outcome: "NO_ANSWER" } | { outcome: "ERROR" };

const reply = z.object({ answerable: z.boolean(), answer: z.string().optional(), sources: z.array(z.number()).optional() });

/** A model may wrap its JSON in a code fence even when told not to. */
function unfence(raw: string): string {
  const text = raw.trim();
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n?```$/.exec(text);
  return fenced ? fenced[1] : text;
}

/**
 * The one place that decides whether a model reply may be shown. Shown only when the model says it can answer, cites
 * at least one passage it was given, and wrote an answer of usable length. A reply that is not the JSON object asked
 * for is an ERROR (the person may try again); "cannot answer" and "cites nothing" are NO_ANSWER (staff see those).
 */
export function judge(raw: string, passageCount: number): Verdict {
  let parsed: z.infer<typeof reply>;
  try {
    const checked = reply.safeParse(JSON.parse(unfence(raw)));
    if (!checked.success) return { outcome: "ERROR" };
    parsed = checked.data;
  } catch {
    return { outcome: "ERROR" };
  }
  if (!parsed.answerable) return { outcome: "NO_ANSWER" };
  const sources = [...new Set((parsed.sources ?? []).filter((n) => Number.isInteger(n) && n >= 1 && n <= passageCount))];
  if (sources.length === 0) return { outcome: "NO_ANSWER" };
  // PostgreSQL cannot store NUL; it goes before the length is judged.
  const answer = (parsed.answer ?? "").replace(/\u0000/g, "").trim();
  if (answer === "" || Array.from(answer).length > ANSWER_MAX_CHARS) return { outcome: "ERROR" };
  return { outcome: "ANSWERED", answer, sources };
}
