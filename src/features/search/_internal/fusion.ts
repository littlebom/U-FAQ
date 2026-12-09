import { RRF_K } from "./constants";

/**
 * Reciprocal Rank Fusion (spec §8 step 4): every list adds 1 / (k + rank) for each id in it, rank counted from 1. Highest
 * score first; equal scores keep the order in which ids were first seen (the sort is stable). An id counts once per list.
 */
export function fuseRanks(lists: ReadonlyArray<readonly string[]>, k = RRF_K): Array<{ id: string; score: number }> {
  const scores = new Map<string, number>();
  for (const list of lists) {
    const seen = new Set<string>();
    let rank = 0;
    for (const id of list) {
      if (seen.has(id)) continue;
      seen.add(id);
      rank++;
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + rank));
    }
  }
  return [...scores].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score);
}
