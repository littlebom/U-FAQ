import type { ArticleStatus } from "../../_internal/types";

/** Liyon's status chip: green for published, grey for a draft. The label comes from the caller's language. */
export function StatusChip({ status, label }: { status: ArticleStatus; label: string }) {
  return <span className={`st ${status === "PUBLISHED" ? "ok" : "off"}`}>{label}</span>;
}
