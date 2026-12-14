import type { QuestionStatus } from "../../_internal/transitions";

const CLASS: Record<QuestionStatus, string> = {
  PENDING_VERIFY: "st off",
  OPEN: "st warn",
  ASSIGNED: "st info",
  IN_REVIEW: "st warn",
  ANSWERED: "st ok",
  CLOSED: "st off",
};

/** Liyon's status chip for a question on the desk. The label comes from the caller's language. */
export function QuestionStatusChip({ status, label }: { status: QuestionStatus; label: string }) {
  return <span className={CLASS[status]}>{label}</span>;
}
