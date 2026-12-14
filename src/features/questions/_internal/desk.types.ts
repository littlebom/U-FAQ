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
  events: Array<{ id: string; type: string; note: string | null; actorName: string | null; createdAt: string }>;
  /** what this viewer may do now, from transition(): the page draws only these */
  can: { assign: boolean; saveDraft: boolean; submit: boolean; approve: boolean; return: boolean; close: boolean; resend: boolean };
  /** "review": this viewer's submit goes to a supervisor first */
  submitGoesTo: "asker" | "review";
}
