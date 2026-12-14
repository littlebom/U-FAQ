import { QUESTION_MANAGER_ROLES, STAFF_ROLES, type Role } from "@/features/auth/roles";
import type { QuestionStatus } from "./transitions";

interface Viewer {
  id: string;
  role: Role;
}

/**
 * The one rule of who sees a question at the desk (spec 2 §2). Supervisors and admins see all; a member of staff
 * sees what is assigned to them and what they answered. Every page, API and attachment download asks here.
 */
export function canSeeQuestion(user: Viewer, question: { assignedToId: string | null; answeredById: string | null }): boolean {
  if (QUESTION_MANAGER_ROLES.includes(user.role)) return true;
  if (!STAFF_ROLES.includes(user.role)) return false;
  return question.assignedToId === user.id || question.answeredById === user.id;
}

export const isQuestionManager = (role: Role): boolean => QUESTION_MANAGER_ROLES.includes(role);

/**
 * The one rule of who may turn a question into an FAQ article (plan 2D decision 5): an ANSWERED question, by a
 * supervisor or an admin, or by the member of staff who answered it.
 */
export function canConvert(user: Viewer, question: { status: QuestionStatus; answeredById: string | null }): boolean {
  if (question.status !== "ANSWERED") return false;
  return isQuestionManager(user.role) || (STAFF_ROLES.includes(user.role) && question.answeredById === user.id);
}

export type DeskTab = "open" | "answering" | "review" | "answered" | "closed" | "mine" | "mineAnswered";
export const DESK_TABS: readonly DeskTab[] = ["open", "answering", "review", "answered", "closed", "mine", "mineAnswered"];

const MANAGER_TABS: readonly DeskTab[] = ["open", "answering", "review", "answered", "closed", "mine"];
const STAFF_TABS: readonly DeskTab[] = ["mine", "mineAnswered"];

/** The tabs of /admin/questions for a role, in order (spec 2 §8). */
export function deskTabsFor(role: Role): DeskTab[] {
  if (isQuestionManager(role)) return [...MANAGER_TABS];
  return STAFF_ROLES.includes(role) ? [...STAFF_TABS] : [];
}

export function defaultDeskTab(role: Role): DeskTab {
  return isQuestionManager(role) ? "open" : "mine";
}

/**
 * The filter of a tab, as a Prisma `where`, or null when the role does not have that tab. `unverified` turns the
 * "open" tab into the list of questions whose email is not confirmed yet (spec 2 §8).
 */
export function deskTabWhere(tab: DeskTab, user: Viewer, unverified: boolean): Record<string, unknown> | null {
  if (!deskTabsFor(user.role).includes(tab)) return null;
  switch (tab) {
    case "open":
      return { status: unverified ? "PENDING_VERIFY" : "OPEN" };
    case "answering":
      return { status: "ASSIGNED" };
    case "review":
      return { status: "IN_REVIEW" };
    case "answered":
      return { status: "ANSWERED" };
    case "closed":
      return { status: "CLOSED" };
    case "mine":
      return { assignedToId: user.id, status: { in: ["ASSIGNED", "IN_REVIEW"] } };
    case "mineAnswered":
      return { answeredById: user.id, status: "ANSWERED" };
  }
}
