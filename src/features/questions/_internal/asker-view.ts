import type { QuestionStatus } from "./transitions";

/** What an asker is told (spec 2 §6): who has the question, and whether it is in review, is the desk's own business. */
export type AskerStatus = "PENDING_VERIFY" | "RECEIVED" | "ANSWERED" | "CLOSED";

export function askerStatus(status: QuestionStatus): AskerStatus {
  if (status === "OPEN" || status === "ASSIGNED" || status === "IN_REVIEW") return "RECEIVED";
  return status;
}

/** A question as its asker sees it. No staff name, no review note, no draft: `answerHtml` is set only once ANSWERED. */
export interface AskerQuestion {
  id: string;
  number: number;
  status: AskerStatus;
  locale: "th" | "en";
  title: string;
  body: string;
  categoryName: string | null;
  createdAt: string;
  attachments: Array<{ id: string; fileName: string; size: number }>;
  answerHtml: string | null;
  answeredAt: string | null;
  /** The desk's note on closing, only when the asker was told of it (spec 2 §10). */
  closedNote: string | null;
}
