import type { AiFeatureName } from "@/shared/lib/ai/metered";
import type { UsageDay, UsageTotals } from "./types";

/** The features in stacking order (the first is at the bottom of a bar), which is also the order of the legend. */
export const USAGE_FEATURES: readonly AiFeatureName[] = ["EMBED_DOCUMENT", "EMBED_QUERY", "TRANSLATE", "CHAT"];

/** One row of the usage query: a Bangkok day, a feature, its calls and tokens. */
export interface UsageRow {
  day: string;
  feature: string;
  calls: number;
  tokens: number;
}

const zero = (): Record<AiFeatureName, number> => ({ EMBED_DOCUMENT: 0, EMBED_QUERY: 0, TRANSLATE: 0, CHAT: 0 });
const isFeature = (value: string): value is AiFeatureName => (USAGE_FEATURES as readonly string[]).includes(value);

/** One entry per day of `days`, in that order; a day without rows is all zeros. Rows of other days or features are dropped. */
export function fillUsageDays(days: readonly string[], rows: readonly UsageRow[]): UsageDay[] {
  const byDay = new Map<string, UsageDay>(days.map((day) => [day, { day, calls: zero(), tokens: zero() }]));
  for (const row of rows) {
    const slot = byDay.get(row.day);
    if (!slot || !isFeature(row.feature)) continue;
    slot.calls[row.feature] += row.calls;
    slot.tokens[row.feature] += row.tokens;
  }
  return [...byDay.values()];
}

/** The calls of one day, every feature together. */
export function dayCalls(day: UsageDay): number {
  return USAGE_FEATURES.reduce((sum, feature) => sum + day.calls[feature], 0);
}

export function usageTotals(days: readonly UsageDay[]): UsageTotals {
  const calls = zero();
  const tokens = zero();
  for (const day of days) {
    for (const feature of USAGE_FEATURES) {
      calls[feature] += day.calls[feature];
      tokens[feature] += day.tokens[feature];
    }
  }
  const all = (values: Record<AiFeatureName, number>) => USAGE_FEATURES.reduce((sum, feature) => sum + values[feature], 0);
  return { calls, tokens, allCalls: all(calls), allTokens: all(tokens) };
}

/** The day with the most calls (the earliest of equals); null when no day has a call. */
export function busiestDay(days: readonly UsageDay[]): UsageDay | null {
  let best: UsageDay | null = null;
  for (const day of days) if (dayCalls(day) > (best ? dayCalls(best) : 0)) best = day;
  return best;
}

export interface UsageSegment {
  feature: AiFeatureName;
  calls: number;
  y: number;
  height: number;
}

export interface UsageBar {
  day: string;
  total: number;
  x: number;
  width: number;
  /** bottom first; a feature without calls that day has no segment */
  segments: UsageSegment[];
}

/**
 * The stacked bars of the chart inside a box of `width` by `height` units, `gap` units between bars. The tallest day
 * fills the height; y grows downwards as in SVG, so a segment's `y` is its top edge.
 */
export function usageBars(days: readonly UsageDay[], box: { width: number; height: number; gap: number }): { max: number; bars: UsageBar[] } {
  const max = Math.max(0, ...days.map(dayCalls));
  const width = days.length > 0 ? (box.width - box.gap * (days.length - 1)) / days.length : 0;
  const bars = days.map((day, index): UsageBar => {
    let top = box.height;
    const segments: UsageSegment[] = [];
    for (const feature of USAGE_FEATURES) {
      const calls = day.calls[feature];
      if (calls === 0) continue;
      const height = (calls / max) * box.height;
      top -= height;
      segments.push({ feature, calls, y: top, height });
    }
    return { day: day.day, total: dayCalls(day), x: index * (width + box.gap), width, segments };
  });
  return { max, bars };
}

/** Which bars get a date under them: every seventh from the first, and the last (30 days: 0, 7, 14, 21, 29). */
export function axisLabelIndexes(count: number): number[] {
  if (count <= 0) return [];
  const indexes: number[] = [];
  for (let index = 0; index < count - 4; index += 7) indexes.push(index);
  if (indexes[indexes.length - 1] !== count - 1) indexes.push(count - 1);
  return indexes;
}
