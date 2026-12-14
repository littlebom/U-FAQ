import { describe, expect, it } from "vitest";
import { canConvert, canSeeQuestion, defaultDeskTab, deskTabsFor, deskTabWhere } from "./visibility";

const me = (role: "USER" | "STAFF" | "SUPERVISOR" | "ADMIN") => ({ id: "me", role });
const question = (assignedToId: string | null, answeredById: string | null) => ({ assignedToId, answeredById });

describe("canSeeQuestion (spec 2 §2)", () => {
  it("lets a supervisor and an admin see every question", () => {
    for (const role of ["SUPERVISOR", "ADMIN"] as const) {
      expect(canSeeQuestion(me(role), question(null, null))).toBe(true);
      expect(canSeeQuestion(me(role), question("other", "other"))).toBe(true);
    }
  });

  it("lets a member of staff see what is assigned to them or what they answered, and nothing else", () => {
    expect(canSeeQuestion(me("STAFF"), question("me", null))).toBe(true);
    expect(canSeeQuestion(me("STAFF"), question("other", "me"))).toBe(true);
    expect(canSeeQuestion(me("STAFF"), question(null, null))).toBe(false);
    expect(canSeeQuestion(me("STAFF"), question("other", "other"))).toBe(false);
  });

  it("never lets a USER see a question through the desk, even their own assignment left over", () => {
    expect(canSeeQuestion(me("USER"), question("me", "me"))).toBe(false);
  });
});

describe("desk tabs (spec 2 §8)", () => {
  it("gives managers six tabs and staff two", () => {
    expect(deskTabsFor("SUPERVISOR")).toEqual(["open", "answering", "review", "answered", "closed", "mine"]);
    expect(deskTabsFor("ADMIN")).toEqual(deskTabsFor("SUPERVISOR"));
    expect(deskTabsFor("STAFF")).toEqual(["mine", "mineAnswered"]);
    expect(deskTabsFor("USER")).toEqual([]);
    expect(defaultDeskTab("SUPERVISOR")).toBe("open");
    expect(defaultDeskTab("STAFF")).toBe("mine");
  });

  it("turns a tab into a filter", () => {
    const boss = me("SUPERVISOR");
    expect(deskTabWhere("open", boss, false)).toEqual({ status: "OPEN" });
    expect(deskTabWhere("open", boss, true)).toEqual({ status: "PENDING_VERIFY" });
    expect(deskTabWhere("answering", boss, false)).toEqual({ status: "ASSIGNED" });
    expect(deskTabWhere("review", boss, false)).toEqual({ status: "IN_REVIEW" });
    expect(deskTabWhere("answered", boss, false)).toEqual({ status: "ANSWERED" });
    expect(deskTabWhere("closed", boss, false)).toEqual({ status: "CLOSED" });
    expect(deskTabWhere("mine", boss, false)).toEqual({ assignedToId: "me", status: { in: ["ASSIGNED", "IN_REVIEW"] } });
    expect(deskTabWhere("mineAnswered", me("STAFF"), false)).toEqual({ answeredById: "me", status: "ANSWERED" });
  });

  it("answers null for a tab the role does not have", () => {
    expect(deskTabWhere("open", me("STAFF"), false)).toBeNull();
    expect(deskTabWhere("closed", me("STAFF"), false)).toBeNull();
    expect(deskTabWhere("mineAnswered", me("SUPERVISOR"), false)).toBeNull();
    expect(deskTabWhere("mine", me("USER"), false)).toBeNull();
  });
});

describe("canConvert (plan 2D decision 5)", () => {
  const answered = (answeredById: string | null) => ({ status: "ANSWERED" as const, answeredById });

  it("lets a supervisor and an admin convert any ANSWERED question, also one without a writer", () => {
    for (const role of ["SUPERVISOR", "ADMIN"] as const) {
      expect(canConvert(me(role), answered("other"))).toBe(true);
      expect(canConvert(me(role), answered(null))).toBe(true);
    }
  });

  it("lets a member of staff convert only what they answered", () => {
    expect(canConvert(me("STAFF"), answered("me"))).toBe(true);
    expect(canConvert(me("STAFF"), answered("other"))).toBe(false);
    expect(canConvert(me("STAFF"), answered(null))).toBe(false);
  });

  it("lets nobody convert a question that is not ANSWERED", () => {
    for (const status of ["PENDING_VERIFY", "OPEN", "ASSIGNED", "IN_REVIEW", "CLOSED"] as const) {
      for (const role of ["STAFF", "SUPERVISOR", "ADMIN"] as const) {
        expect(canConvert(me(role), { status, answeredById: "me" })).toBe(false);
      }
    }
  });

  it("never lets a USER convert", () => {
    expect(canConvert(me("USER"), answered("me"))).toBe(false);
  });
});
