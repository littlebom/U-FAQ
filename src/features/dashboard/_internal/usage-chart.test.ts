import { describe, expect, it } from "vitest";
import type { UsageDay } from "./types";
import { axisLabelIndexes, busiestDay, dayCalls, fillUsageDays, usageBars, usageTotals } from "./usage-chart";

const day = (name: string, index: number, search: number, translate: number, tokens = 0): UsageDay => ({
  day: name,
  calls: { EMBED_DOCUMENT: index, EMBED_QUERY: search, TRANSLATE: translate, CHAT: 0 },
  tokens: { EMBED_DOCUMENT: 0, EMBED_QUERY: 0, TRANSLATE: tokens, CHAT: 0 },
});

describe("fillUsageDays", () => {
  it("gives every day an entry, in order, and zeros for a day without rows", () => {
    const days = fillUsageDays(
      ["2026-12-08", "2026-12-09", "2026-12-10"],
      [
        { day: "2026-12-10", feature: "TRANSLATE", calls: 2, tokens: 1514 },
        { day: "2026-12-08", feature: "EMBED_QUERY", calls: 3, tokens: 0 },
        { day: "2026-12-10", feature: "EMBED_DOCUMENT", calls: 18, tokens: 0 },
      ],
    );
    expect(days).toEqual([day("2026-12-08", 0, 3, 0), day("2026-12-09", 0, 0, 0), day("2026-12-10", 18, 0, 2, 1514)]);
  });

  it("drops rows of a day outside the list and of an unknown feature", () => {
    const days = fillUsageDays(
      ["2026-12-10"],
      [
        { day: "2026-12-01", feature: "TRANSLATE", calls: 9, tokens: 9 },
        { day: "2026-12-10", feature: "SOMETHING_NEW", calls: 9, tokens: 9 },
      ],
    );
    expect(days).toEqual([day("2026-12-10", 0, 0, 0)]);
  });
});

describe("totals", () => {
  const days = [day("a", 1, 2, 3, 100), day("b", 10, 0, 1, 50), day("c", 0, 0, 0)];

  it("adds calls and tokens per feature and overall", () => {
    expect(dayCalls(days[0])).toBe(6);
    expect(usageTotals(days)).toEqual({
      calls: { EMBED_DOCUMENT: 11, EMBED_QUERY: 2, TRANSLATE: 4, CHAT: 0 },
      tokens: { EMBED_DOCUMENT: 0, EMBED_QUERY: 0, TRANSLATE: 150, CHAT: 0 },
      allCalls: 17,
      allTokens: 150,
    });
  });

  it("finds the busiest day, the earliest of equals, and none when nothing was called", () => {
    expect(busiestDay(days)?.day).toBe("b");
    expect(busiestDay([day("a", 1, 0, 0), day("b", 0, 1, 0)])?.day).toBe("a");
    expect(busiestDay([day("c", 0, 0, 0)])).toBeNull();
  });
});

describe("usageBars", () => {
  it("stacks indexing at the bottom, then search, then translation, and lets the tallest day fill the height", () => {
    const { max, bars } = usageBars([day("a", 2, 1, 1), day("b", 1, 0, 0)], { width: 100, height: 80, gap: 4 });
    expect(max).toBe(4);
    expect(bars.map((bar) => [bar.x, bar.width, bar.total])).toEqual([
      [0, 48, 4],
      [52, 48, 1],
    ]);
    expect(bars[0].segments).toEqual([
      { feature: "EMBED_DOCUMENT", calls: 2, y: 40, height: 40 },
      { feature: "EMBED_QUERY", calls: 1, y: 20, height: 20 },
      { feature: "TRANSLATE", calls: 1, y: 0, height: 20 },
    ]);
    expect(bars[1].segments).toEqual([{ feature: "EMBED_DOCUMENT", calls: 1, y: 60, height: 20 }]);
  });

  it("counts chatbot calls and draws them as the top segment", () => {
    const days = fillUsageDays(
      ["2026-12-15"],
      [
        { day: "2026-12-15", feature: "CHAT", calls: 1, tokens: 900 },
        { day: "2026-12-15", feature: "EMBED_QUERY", calls: 3, tokens: 0 },
      ],
    );
    expect(days[0].calls).toEqual({ EMBED_DOCUMENT: 0, EMBED_QUERY: 3, TRANSLATE: 0, CHAT: 1 });
    expect(days[0].tokens.CHAT).toBe(900);
    expect(usageTotals(days)).toMatchObject({ allCalls: 4, allTokens: 900 });
    const { bars } = usageBars(days, { width: 100, height: 80, gap: 4 });
    expect(bars[0].segments).toEqual([
      { feature: "EMBED_QUERY", calls: 3, y: 20, height: 60 },
      { feature: "CHAT", calls: 1, y: 0, height: 20 },
    ]);
  });

  it("draws no segment when nothing was called", () => {
    const { max, bars } = usageBars([day("a", 0, 0, 0)], { width: 100, height: 80, gap: 4 });
    expect(max).toBe(0);
    expect(bars[0].segments).toEqual([]);
    expect(usageBars([], { width: 100, height: 80, gap: 4 })).toEqual({ max: 0, bars: [] });
  });
});

describe("axisLabelIndexes", () => {
  it("labels every seventh bar and the last one", () => {
    expect(axisLabelIndexes(30)).toEqual([0, 7, 14, 21, 29]);
    expect(axisLabelIndexes(1)).toEqual([0]);
    expect(axisLabelIndexes(0)).toEqual([]);
  });
});
