import { describe, expect, it } from "vitest";
import type { Role } from "@/features/auth/roles";
import { assignable, transition, type QuestionAction, type QuestionStatus, type TransitionActor, type TransitionResult } from "./transitions";

const STATUSES: QuestionStatus[] = ["PENDING_VERIFY", "OPEN", "ASSIGNED", "IN_REVIEW", "ANSWERED", "CLOSED"];
const actor = (role: Role, id = role.toLowerCase()) => ({ id, role });
const NO_REVIEW = { answerReview: false };
const REVIEW = { answerReview: true };
const at = (status: QuestionStatus, assignedToId: string | null = null) => ({ status, assignedToId });

/** Every status the action is allowed from, with the status it leads to; every other status must answer wrong_status. */
function expectTable(action: QuestionAction, who: TransitionActor, allowed: Partial<Record<QuestionStatus, QuestionStatus>>, assignedToId: string | null = null) {
  for (const status of STATUSES) {
    const result = transition(at(status, assignedToId), action, who, NO_REVIEW);
    if (status in allowed) expect(result, `${action} from ${status}`).toEqual({ ok: true, next: allowed[status] });
    else expect(result, `${action} from ${status}`).toEqual({ ok: false, reason: "wrong_status" });
  }
}

describe("verify", () => {
  it("opens a question that waits for its email, whoever holds the link, and the system", () => {
    expectTable("verify", null, { PENDING_VERIFY: "OPEN" });
    expectTable("verify", "system", { PENDING_VERIFY: "OPEN" });
    expectTable("verify", actor("USER"), { PENDING_VERIFY: "OPEN" });
  });
});

describe("assign", () => {
  it("is for supervisors and admins, from waiting, being answered or in review", () => {
    for (const role of ["SUPERVISOR", "ADMIN"] as const) {
      expectTable("assign", actor(role), { OPEN: "ASSIGNED", ASSIGNED: "ASSIGNED", IN_REVIEW: "ASSIGNED" });
    }
  });

  it("is refused to staff, users, no one and the system", () => {
    for (const who of [actor("STAFF"), actor("USER"), null, "system"] as const) {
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
    for (const who of [actor("STAFF", "other"), actor("SUPERVISOR", "other"), actor("ADMIN", "other"), null, "system"] as const) {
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
    for (const who of [actor("STAFF", "writer"), actor("USER"), null, "system"] as const) {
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
    expectTable("unassign", "system", { ASSIGNED: "OPEN" }, "gone");
  });

  it("is refused to the holder of a question's link", () => {
    for (const status of STATUSES) {
      expect(transition(at(status, "gone"), "unassign", null, NO_REVIEW), status).toEqual({ ok: false, reason: "forbidden" });
    }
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
        const who = action === "unassign" || action === "verify" ? "system" : actor("ADMIN", "me");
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

/**
 * Spec 2 §5 restated plainly, independent of RULES: every status x action x actor x answerReview must agree with it.
 * Who may act is judged first (forbidden); then the status (wrong_status).
 */
function oracle(status: QuestionStatus, action: QuestionAction, who: TransitionActor, assignedToId: string | null, answerReview: boolean): TransitionResult {
  const person = who !== null && who !== "system" ? who : null;
  const isManager = person !== null && (person.role === "SUPERVISOR" || person.role === "ADMIN");
  const isAssignee = person !== null && person.id === assignedToId && (person.role === "STAFF" || person.role === "SUPERVISOR" || person.role === "ADMIN");
  let permitted: boolean;
  let next: QuestionStatus | undefined;
  if (action === "verify") {
    permitted = true;
    if (status === "PENDING_VERIFY") next = "OPEN";
  } else if (action === "assign") {
    permitted = isManager;
    if (status === "OPEN" || status === "ASSIGNED" || status === "IN_REVIEW") next = "ASSIGNED";
  } else if (action === "saveDraft") {
    permitted = isAssignee;
    if (status === "ASSIGNED") next = "ASSIGNED";
  } else if (action === "submit") {
    permitted = isAssignee;
    if (status === "ASSIGNED") next = answerReview && person?.role === "STAFF" ? "IN_REVIEW" : "ANSWERED";
  } else if (action === "approve") {
    permitted = isManager;
    if (status === "IN_REVIEW") next = "ANSWERED";
  } else if (action === "return") {
    permitted = isManager;
    if (status === "IN_REVIEW") next = "ASSIGNED";
  } else if (action === "close") {
    permitted = isManager;
    if (status === "PENDING_VERIFY" || status === "OPEN" || status === "ASSIGNED" || status === "IN_REVIEW") next = "CLOSED";
  } else {
    permitted = who === "system";
    if (status === "ASSIGNED") next = "OPEN";
  }
  if (!permitted) return { ok: false, reason: "forbidden" };
  if (next === undefined) return { ok: false, reason: "wrong_status" };
  return { ok: true, next };
}

describe("the whole table", () => {
  it("agrees with spec 2 §5 for every status, action, actor and review setting", () => {
    const actions: QuestionAction[] = ["verify", "assign", "saveDraft", "submit", "approve", "return", "close", "unassign"];
    const actors: TransitionActor[] = [
      null,
      "system",
      actor("USER", "other"),
      actor("STAFF", "other"),
      actor("SUPERVISOR", "other"),
      actor("ADMIN", "other"),
      actor("STAFF", "me"),
      actor("SUPERVISOR", "me"),
      actor("ADMIN", "me"),
      actor("USER", "me"),
    ];
    let cases = 0;
    for (const status of STATUSES) {
      for (const action of actions) {
        for (const who of actors) {
          for (const answerReview of [false, true]) {
            const label = `${action} from ${status} by ${who === null ? "null" : who === "system" ? "system" : `${who.role}:${who.id}`} review=${answerReview}`;
            expect(transition(at(status, "me"), action, who, { answerReview }), label).toEqual(oracle(status, action, who, "me", answerReview));
            cases++;
          }
        }
      }
    }
    expect(cases).toBe(6 * 8 * 10 * 2);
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
