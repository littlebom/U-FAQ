import { describe, expect, it } from "vitest";
import { conversationsQuery, dayRange, unansweredQuery } from "./admin-query";

describe("the queries of /admin/chat (spec 3 §9)", () => {
  it("reads a page and two days, and ignores what it cannot read", () => {
    expect(unansweredQuery.parse({})).toEqual({ page: 1 });
    expect(unansweredQuery.parse({ page: "3", from: "2026-12-01", to: "2026-12-15" })).toEqual({ page: 3, from: "2026-12-01", to: "2026-12-15" });
    expect(unansweredQuery.parse({ page: "0", from: "yesterday", to: "2026-13-40" })).toEqual({ page: 1 });
    expect(unansweredQuery.parse({ page: "abc" })).toEqual({ page: 1 });
  });

  it("reads a flag, and ignores an unknown one", () => {
    expect(conversationsQuery.parse({ flag: "down", page: "2" })).toEqual({ flag: "down", page: 2 });
    expect(conversationsQuery.parse({ flag: "noAnswer" })).toEqual({ flag: "noAnswer", page: 1 });
    expect(conversationsQuery.parse({ flag: "drop table" })).toEqual({ page: 1 });
  });

  it("turns two Bangkok days into instants, the last day included", () => {
    expect(dayRange("2026-12-01", "2026-12-01")).toEqual({ gte: new Date("2026-11-30T17:00:00.000Z"), lt: new Date("2026-12-01T17:00:00.000Z") });
    expect(dayRange("2026-12-01")).toEqual({ gte: new Date("2026-11-30T17:00:00.000Z") });
    expect(dayRange(undefined, "2026-12-31")).toEqual({ lt: new Date("2026-12-31T17:00:00.000Z") });
    expect(dayRange()).toEqual({});
  });
});
