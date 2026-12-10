"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import { adminFetch, apiErrorCode } from "@/shared/lib/http/admin-fetch";
import { useT } from "@/shared/lib/i18n/client";
import { retryErrorKey } from "../_internal/view";

const BUTTON = `inline-flex h-10 w-full items-center justify-center gap-2 rounded-[12px] border border-[var(--tone-red-solid)] bg-[var(--tone-red-bg)] px-4 text-[14px] font-semibold text-[var(--tone-red-ink)] hover:brightness-95 disabled:opacity-60 ${FOCUS_RING}`;

/**
 * "ทำดัชนีที่ล้มเหลวใหม่ (N)": queues every published translation whose index FAILED, then reloads the numbers. The
 * component stays on the page when nothing is failed (it then draws no button), so the line that says what happened
 * survives the reload that takes the button away. That reload would leave the keyboard focus on a button that is gone
 * (the browser then drops it to <body>), so after a success the focus moves to the status line first.
 */
export function RetryFailed({ failed }: { failed: number }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const status = useRef<HTMLParagraphElement>(null);

  async function retry() {
    setBusy(true);
    setResult(null);
    try {
      const { queued } = await adminFetch<{ queued: number }>("POST", "/api/v1/admin/articles/reindex-failed");
      setResult({ ok: true, text: queued > 0 ? t("dash.index.retry.done", { n: queued }) : t("dash.index.retry.none") });
      status.current?.focus();
      router.refresh();
    } catch (err) {
      setResult({ ok: false, text: t(retryErrorKey(apiErrorCode(err))) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {failed > 0 ? (
        <button type="button" onClick={retry} disabled={busy} className={BUTTON} data-testid="dash-retry-failed">
          <RefreshCw className="size-4" aria-hidden />
          {t("dash.index.retry", { n: failed })}
        </button>
      ) : null}
      {/* Always rendered, also while empty (it keeps its line height): a live region must be in the page before its
          text arrives, or a screen reader says nothing. */}
      <p
        ref={status}
        role="status"
        tabIndex={-1}
        className={`min-h-5 rounded-[6px] text-[13px] font-semibold ${FOCUS_RING} ${result?.ok === false ? "text-[var(--tone-red-ink)]" : "text-[var(--tone-green-ink)]"}`}
        data-testid="dash-retry-result"
      >
        {result?.text}
      </p>
    </div>
  );
}
