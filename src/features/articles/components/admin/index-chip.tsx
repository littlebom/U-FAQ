import type { IndexStatus } from "../../_internal/types";

const TONE: Record<IndexStatus, string> = { NONE: "off", PENDING: "warn", READY: "ok", FAILED: "bad" };

/** Liyon's status chip for the search index of one language. The label comes from the caller's language. */
export function IndexChip({ status, label, testId }: { status: IndexStatus; label: string; testId?: string }) {
  return (
    <span className={`st ${TONE[status]}`} data-testid={testId}>
      {label}
    </span>
  );
}
