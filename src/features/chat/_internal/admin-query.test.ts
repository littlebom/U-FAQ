import { describe, expect, it } from "vitest";
import { conversationsQuery, dayRange, pageBeyondLast, unansweredQuery } from "./admin-query";

describe("the queries of /admin/chat (spec 3 §9)", () => {
  it("reads a page and two days, and ignores what it cannot read", () => {
    expect(unansweredQuery.parse({})).toEqual({ page: 1 });
    expect(unansweredQuery.parse({ page: "3", from: "2026-12-01", to: "2026-12-15" })).toEqual({ page: 3, from: "2026-12-01", to: "2026-12-15" });
    expect(unansweredQuery.parse({ page: "0", from: "yesterday", to: "2026-13-40" })).toEqual({ page: 1 });
    expect(unansweredQuery.parse({ page: "abc" })).toEqual({ page: 1 });
  });

  it("ignores a year outside 2000 to 2099, which the database may refuse", () => {
    expect(unansweredQuery.parse({ from: "0000-01-01", to: "9999-12-31" })).toEqual({ page: 1 });
    expect(unansweredQuery.parse({ from: "1999-12-31", to: "2100-01-01" })).toEqual({ page: 1 });
    expect(unansweredQuery.parse({ from: "2000-01-01", to: "2099-12-31" })).toEqual({ page: 1, from: "2000-01-01", to: "2099-12-31" });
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

  it("sends a page beyond the last to the last page, or to the first when there is none", () => {
    expect(pageBeyondLast({ page: 1, totalPages: 0 })).toBeNull();
    expect(pageBeyondLast({ page: 2, totalPages: 2 })).toBeNull();
    expect(pageBeyondLast({ page: 7, totalPages: 2 })).toBe(2);
    expect(pageBeyondLast({ page: 3, totalPages: 0 })).toBe(1);
  });
});
