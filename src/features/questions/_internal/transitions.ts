import { QUESTION_MANAGER_ROLES, STAFF_ROLES, type Role } from "@/features/auth/roles";

export type QuestionStatus = "PENDING_VERIFY" | "OPEN" | "ASSIGNED" | "IN_REVIEW" | "ANSWERED" | "CLOSED";

/**
 * Everything that moves a question (spec 2 §5). "saveDraft" keeps the status; it is here because it shares the rule
 * "only the assignee, only while ASSIGNED". "unassign" is the system's: the assignee's account was closed, deleted
 * or lowered to USER.
 */
export type QuestionAction = "verify" | "assign" | "saveDraft" | "submit" | "approve" | "return" | "close" | "unassign";

export interface QuestionActor {
  id: string;
  role: Role;
}

/** forbidden: this person may never do this here (HTTP 403). wrong_status: someone got there first (HTTP 409). */
export type TransitionResult = { ok: true; next: QuestionStatus } | { ok: false; reason: "forbidden" | "wrong_status" };

type Who = "anyone" | "manager" | "assignee" | "system";

const RULES: Record<QuestionAction, { who: Who; from: Partial<Record<QuestionStatus, QuestionStatus>> }> = {
  verify: { who: "anyone", from: { PENDING_VERIFY: "OPEN" } },
  assign: { who: "manager", from: { OPEN: "ASSIGNED", ASSIGNED: "ASSIGNED", IN_REVIEW: "ASSIGNED" } },
  saveDraft: { who: "assignee", from: { ASSIGNED: "ASSIGNED" } },
  submit: { who: "assignee", from: { ASSIGNED: "ANSWERED" } },
  approve: { who: "manager", from: { IN_REVIEW: "ANSWERED" } },
  return: { who: "manager", from: { IN_REVIEW: "ASSIGNED" } },
  close: { who: "manager", from: { PENDING_VERIFY: "CLOSED", OPEN: "CLOSED", ASSIGNED: "CLOSED", IN_REVIEW: "CLOSED" } },
  unassign: { who: "system", from: { ASSIGNED: "OPEN" } },
};

function allowed(who: Who, actor: QuestionActor | null, assignedToId: string | null): boolean {
  switch (who) {
    case "anyone":
      return true;
    case "system":
      return actor === null;
    case "manager":
      return actor !== null && QUESTION_MANAGER_ROLES.includes(actor.role);
    case "assignee":
      return actor !== null && actor.id === assignedToId && STAFF_ROLES.includes(actor.role);
  }
}

/**
 * The one place that knows the state rules of spec 2 §5. Services call it, then write with
 * `WHERE id = ? AND status = ?` so that a rule checked here cannot be overtaken by another request.
 * `actor` null: the holder of the question's link, or the system.
 */
export function transition(
  question: { status: QuestionStatus; assignedToId: string | null },
  action: QuestionAction,
  actor: QuestionActor | null,
  settings: { answerReview: boolean },
): TransitionResult {
  const rule = RULES[action];
  if (!allowed(rule.who, actor, question.assignedToId)) return { ok: false, reason: "forbidden" };
  const next = rule.from[question.status];
  if (next === undefined) return { ok: false, reason: "wrong_status" };
  // Review is for answers written by STAFF: a supervisor's or an admin's own answer is sent at once (spec 2 §5).
  if (action === "submit" && settings.answerReview && actor?.role === "STAFF") return { ok: true, next: "IN_REVIEW" };
  return { ok: true, next };
}

/** Who a question can be handed to: every active member of staff, supervisors and admins included. */
export function assignable(user: { role: Role; isActive: boolean }): boolean {
  return user.isActive && STAFF_ROLES.includes(user.role);
}
