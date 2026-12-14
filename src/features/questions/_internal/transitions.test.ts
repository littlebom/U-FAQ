import { describe, expect, it } from "vitest";
import type { Role } from "@/features/auth/roles";
import { assignable, transition, type QuestionAction, type QuestionStatus } from "./transitions";

const STATUSES: QuestionStatus[] = ["PENDING_VERIFY", "OPEN", "ASSIGNED", "IN_REVIEW", "ANSWERED", "CLOSED"];
const actor = (role: Role, id = role.toLowerCase()) => ({ id, role });
const NO_REVIEW = { answerReview: false };
const REVIEW = { answerReview: true };
const at = (status: QuestionStatus, assignedToId: string | null = null) => ({ status, assignedToId });

/** Every status the action is allowed from, with the status it leads to; every other status must answer wrong_status. */
function expectTable(action: QuestionAction, who: ReturnType<typeof actor> | null, allowed: Partial<Record<QuestionStatus, QuestionStatus>>, assignedToId: string | null = null) {
  for (const status of STATUSES) {
    const result = transition(at(status, assignedToId), action, who, NO_REVIEW);
    if (status in allowed) expect(result, `${action} from ${status}`).toEqual({ ok: true, next: allowed[status] });
    else expect(result, `${action} from ${status}`).toEqual({ ok: false, reason: "wrong_status" });
  }
}

describe("verify", () => {
  it("opens a question that waits for its email, whoever holds the link", () => {
    expectTable("verify", null, { PENDING_VERIFY: "OPEN" });
    expectTable("verify", actor("USER"), { PENDING_VERIFY: "OPEN" });
  });
});

describe("assign", () => {
  it("is for supervisors and admins, from waiting, being answered or in review", () => {
    for (const role of ["SUPERVISOR", "ADMIN"] as const) {
      expectTable("assign", actor(role), { OPEN: "ASSIGNED", ASSIGNED: "ASSIGNED", IN_REVIEW: "ASSIGNED" });
    }
  });

  it("is refused to staff, users and no one", () => {
    for (const who of [actor("STAFF"), actor("USER"), null]) {
      expect(transition(at("OPEN"), "assign", who, NO_REVIEW)).toEqual({ ok: false, reason: "forbidden" });
    }
  });
});

describe("saveDraft and submit", () => {
  it("belong to the person the question is assigned to", () => {
    for (const role of ["STAFF", "SUPERVISOR", "ADMIN"] as const) {
      const me = actor(role, "me");
      expectTable("saveDraft", me, { ASSIGNED: "ASSIGNED" }, "me");
      expectTable("submit", me, { ASSIGNED: "ANSWERED" }, "me");
    }
  });

  it("are refused to anyone else, a supervisor included", () => {
    for (const who of [actor("STAFF", "other"), actor("SUPERVISOR", "other"), actor("ADMIN", "other"), null]) {
      expect(transition(at("ASSIGNED", "me"), "saveDraft", who, NO_REVIEW)).toEqual({ ok: false, reason: "forbidden" });
      expect(transition(at("ASSIGNED", "me"), "submit", who, NO_REVIEW)).toEqual({ ok: false, reason: "forbidden" });
    }
  });

  it("are refused to an assignee who is no longer staff", () => {
    expect(transition(at("ASSIGNED", "me"), "submit", actor("USER", "me"), NO_REVIEW)).toEqual({ ok: false, reason: "forbidden" });
    expect(transition(at("ASSIGNED", "me"), "saveDraft", actor("USER", "me"), NO_REVIEW)).toEqual({ ok: false, reason: "forbidden" });
  });

  it("send a STAFF answer to review when review is on, and everyone else's answer straight out", () => {
    expect(transition(at("ASSIGNED", "me"), "submit", actor("STAFF", "me"), REVIEW)).toEqual({ ok: true, next: "IN_REVIEW" });
    expect(transition(at("ASSIGNED", "me"), "submit", actor("SUPERVISOR", "me"), REVIEW)).toEqual({ ok: true, next: "ANSWERED" });
    expect(transition(at("ASSIGNED", "me"), "submit", actor("ADMIN", "me"), REVIEW)).toEqual({ ok: true, next: "ANSWERED" });
    expect(transition(at("ASSIGNED", "me"), "saveDraft", actor("STAFF", "me"), REVIEW)).toEqual({ ok: true, next: "ASSIGNED" });
  });
});

describe("approve and return", () => {
  it("are for supervisors and admins, on a question in review", () => {
    for (const role of ["SUPERVISOR", "ADMIN"] as const) {
      expectTable("approve", actor(role), { IN_REVIEW: "ANSWERED" }, "writer");
      expectTable("return", actor(role), { IN_REVIEW: "ASSIGNED" }, "writer");
    }
  });

  it("are refused to the writer and to users", () => {
    for (const who of [actor("STAFF", "writer"), actor("USER"), null]) {
      expect(transition(at("IN_REVIEW", "writer"), "approve", who, REVIEW)).toEqual({ ok: false, reason: "forbidden" });
      expect(transition(at("IN_REVIEW", "writer"), "return", who, REVIEW)).toEqual({ ok: false, reason: "forbidden" });
    }
  });
});

describe("close", () => {
  it("is for supervisors and admins, from every status before an answer", () => {
    for (const role of ["SUPERVISOR", "ADMIN"] as const) {
      expectTable("close", actor(role), { PENDING_VERIFY: "CLOSED", OPEN: "CLOSED", ASSIGNED: "CLOSED", IN_REVIEW: "CLOSED" });
    }
  });

  it("is refused to staff, even on their own question", () => {
    expect(transition(at("ASSIGNED", "me"), "close", actor("STAFF", "me"), NO_REVIEW)).toEqual({ ok: false, reason: "forbidden" });
  });
});

describe("unassign", () => {
  it("is the system's: it sends a question whose writer left back to the queue", () => {
    expectTable("unassign", null, { ASSIGNED: "OPEN" }, "gone");
  });

  it("is refused to every person", () => {
    for (const role of ["USER", "STAFF", "SUPERVISOR", "ADMIN"] as const) {
      expect(transition(at("ASSIGNED", "gone"), "unassign", actor(role), NO_REVIEW)).toEqual({ ok: false, reason: "forbidden" });
    }
  });
});

describe("an answered or closed question", () => {
  it("accepts no action at all", () => {
    const actions: QuestionAction[] = ["verify", "assign", "saveDraft", "submit", "approve", "return", "close", "unassign"];
    for (const status of ["ANSWERED", "CLOSED"] as const) {
      for (const action of actions) {
        const who = action === "unassign" || action === "verify" ? null : actor("ADMIN", "me");
        expect(transition(at(status, "me"), action, who, REVIEW), `${action} from ${status}`).toEqual({ ok: false, reason: "wrong_status" });
      }
    }
  });
});

describe("permission comes before status", () => {
  const forbidden = { ok: false, reason: "forbidden" };
  it("refuses close to staff on an answered question as forbidden", () => {
    expect(transition(at("ANSWERED"), "close", actor("STAFF"), NO_REVIEW)).toEqual(forbidden);
  });
  it("refuses approve to a user on an open question as forbidden", () => {
    expect(transition(at("OPEN"), "approve", actor("USER"), NO_REVIEW)).toEqual(forbidden);
  });
  it("refuses assign to staff on a closed question as forbidden", () => {
    expect(transition(at("CLOSED"), "assign", actor("STAFF"), NO_REVIEW)).toEqual(forbidden);
  });
  it("refuses unassign to an admin on an open question as forbidden", () => {
    expect(transition(at("OPEN"), "unassign", actor("ADMIN"), NO_REVIEW)).toEqual(forbidden);
  });
});

describe("assignable", () => {
  it("is every active member of staff", () => {
    for (const role of ["STAFF", "SUPERVISOR", "ADMIN"] as const) expect(assignable({ role, isActive: true }), role).toBe(true);
  });

  it("is never a user, and never a closed account", () => {
    expect(assignable({ role: "USER", isActive: true })).toBe(false);
    expect(assignable({ role: "STAFF", isActive: false })).toBe(false);
  });
});
