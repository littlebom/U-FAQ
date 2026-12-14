import type { CloseReason } from "./desk.validation";
import type { QuestionStatus } from "./transitions";

export interface DeskListItem {
  id: string;
  number: number;
  title: string;
  status: QuestionStatus;
  categoryName: string | null; // Thai name of the category (the desk reads Thai, like the article list)
  assignedTo: { id: string; name: string } | null;
  createdAt: string;
  /** the moment the question started waiting in its present state: createdAt, assignedAt, answeredAt or closedAt */
  since: string;
  emailFailed: boolean; // answerEmailStatus === "FAILED"
  /** answerEmailStatus is PENDING for longer than EMAIL_PENDING_STALE_MS: taken as lost, the email can be sent again */
  emailStale: boolean;
}

export interface DeskQuestion extends DeskListItem {
  locale: "th" | "en";
  body: string;
  askerName: string;
  askerEmail: string;
  verifiedAt: string | null;
  attachments: Array<{ id: string; fileName: string; size: number }>;
  answerHtml: string | null; // sanitized
  answeredBy: { id: string; name: string } | null;
  answeredAt: string | null;
  reviewNote: string | null;
  closedReason: CloseReason | null;
  closedNote: string | null;
  closedAt: string | null;
  answerEmailStatus: "NONE" | "PENDING" | "SENT" | "FAILED";
  /** when the question last changed (ISO): the page sends it back with approve and return as `seen` */
  updatedAt: string;
  /** in review, for a viewer who may approve: the assignee left the desk (gone, closed, or no longer staff), so it cannot be returned */
  writerGone: boolean;
  /** the FAQ article made from this question (plan 2D), or null */
  article: { id: string } | null;
  events: Array<{ id: string; type: string; note: string | null; actorName: string | null; createdAt: string }>;
  /** what this viewer may do now, from transition(): the page draws only these */
  can: { assign: boolean; saveDraft: boolean; submit: boolean; approve: boolean; return: boolean; close: boolean; resend: boolean; convert: boolean };
  /** "review": this viewer's submit goes to a supervisor first */
  submitGoesTo: "asker" | "review";
}

/** The numbers of the "คำถาม" card on the admin home: each the total of the desk tab of the same name. */
export interface DeskCounts {
  /** a supervisor or admin: all four numbers are shown; otherwise only `mine` */
  manager: boolean;
  open: number;
  answering: number;
  review: number;
  mine: number;
}
