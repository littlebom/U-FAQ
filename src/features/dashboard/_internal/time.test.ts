import { describe, expect, it } from "vitest";
import { bangkokDay, bangkokDayStart, bangkokDaysBetween, usageWindow, USAGE_DAYS } from "./time";

describe("bangkokDay", () => {
  it("changes day at 17:00 UTC, which is midnight in Bangkok", () => {
    expect(bangkokDay(new Date("2026-12-09T16:59:59.999Z"))).toBe("2026-12-09");
    expect(bangkokDay(new Date("2026-12-09T17:00:00.000Z"))).toBe("2026-12-10");
  });

  it("starts a day seven hours before the same UTC date", () => {
    expect(bangkokDayStart("2026-12-10").toISOString()).toBe("2026-12-09T17:00:00.000Z");
  });
});

describe("bangkokDaysBetween", () => {
  const now = new Date("2026-12-10T03:00:00.000Z"); // 10:00 on 10 December in Bangkok

  it("counts calendar days in Bangkok, not 24-hour spans", () => {
    expect(bangkokDaysBetween(new Date("2026-12-09T18:00:00.000Z"), now)).toBe(0); // 01:00 the same day
    expect(bangkokDaysBetween(new Date("2026-12-09T16:00:00.000Z"), now)).toBe(1); // 23:00 the day before
    expect(bangkokDaysBetween(new Date("2026-12-03T10:00:00.000Z"), now)).toBe(7);
  });
});

describe("usageWindow", () => {
  it("lists 30 Bangkok days ending today, with the instants that bound them", () => {
    const window = usageWindow(new Date("2026-12-10T03:00:00.000Z"));
    expect(window.days).toHaveLength(USAGE_DAYS);
    expect(window.days[0]).toBe("2026-11-11");
    expect(window.days[29]).toBe("2026-12-10");
    expect(window.start.toISOString()).toBe("2026-11-10T17:00:00.000Z");
    expect(window.end.toISOString()).toBe("2026-12-10T17:00:00.000Z");
  });

  it("takes today from Bangkok when UTC is still on the day before", () => {
    const window = usageWindow(new Date("2026-12-10T18:30:00.000Z"), 2); // 01:30 on 11 December in Bangkok
    expect(window.days).toEqual(["2026-12-10", "2026-12-11"]);
  });
});
