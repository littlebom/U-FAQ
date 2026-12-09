"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";
import { draftProblem, draftWaitExpired } from "../../_internal/form-state";
import type { AdminArticle, DraftStatus } from "../../_internal/types";
import { adminFetch, errorKey } from "./api";

/** How often the form asks for the state of a running draft (plan 1E decision 8). */
export const DRAFT_POLL_MS = 2000;

const ARTICLES = "/api/v1/admin/articles";

/** `since`: when this page started or picked up the running draft (ms), to bound the wait (`draftWaitExpired`). */
type View = { kind: "idle" } | { kind: "running"; since: number } | { kind: "done" } | { kind: "failed"; message: string };

/** The message key for a failed call: the API's own message when it has one, else the general "draft failed". */
function failureKey(error: unknown): string {
  const key = errorKey(error);
  return key === "content.error.generic" ? "art.draft.failed.MODEL" : key;
}

/**
 * "ร่างคำแปลด้วย AI" on the English tab (spec §6). It queues the translate-draft job of the saved article, polls its
 * state, and hands the article with the finished draft to the form. Three states are shown: translating, done, and
 * failed with "ลองใหม่". `onRunning` tells the form to lock saving meanwhile; `onRunning` and `onDrafted` must be
 * stable functions (a state setter, a useCallback).
 */
export function DraftButton({
  article,
  dirty,
  onRunning,
  onDrafted,
}: {
  /** the article as last saved; null on /admin/articles/new */
  article: AdminArticle | null;
  /** the form holds changes that are not saved */
  dirty: boolean;
  onRunning: (running: boolean) => void;
  onDrafted: (article: AdminArticle) => void;
}) {
  const t = useT();
  const [view, setView] = useState<View>({ kind: "idle" });
  const [starting, setStarting] = useState(false);
  const articleId = article?.id ?? null;
  const runningSince = view.kind === "running" ? view.since : null;
  const running = runningSince !== null;

  // A draft requested before this page was opened may still be running: pick it up. An old "done" or "failed" is not shown.
  useEffect(() => {
    if (!articleId) return;
    let stopped = false;
    adminFetch<DraftStatus>("GET", `${ARTICLES}/${articleId}/translation-draft`)
      .then((status) => {
        if (stopped || status.state !== "running") return;
        setView({ kind: "running", since: Date.now() });
        onRunning(true);
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
    };
  }, [articleId, onRunning]);

  useEffect(() => {
    if (runningSince === null || !articleId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (next: View) => {
      setView(next);
      onRunning(false);
    };
    const check = async () => {
      try {
        const status = await adminFetch<DraftStatus>("GET", `${ARTICLES}/${articleId}/translation-draft`);
        if (stopped) return;
        if (status.state === "running") {
          // The worker may be down or a model call hung: unlock the form after a while. "ลองใหม่" rejoins the same job.
          if (draftWaitExpired(runningSince, Date.now())) finish({ kind: "failed", message: "art.draft.failed.TIMEOUT" });
          else timer = setTimeout(() => void check(), DRAFT_POLL_MS);
          return;
        }
        if (status.state === "done") {
          const fresh = await adminFetch<AdminArticle>("GET", `${ARTICLES}/${articleId}`);
          if (stopped) return;
          onDrafted(fresh);
          finish({ kind: "done" });
          return;
        }
        // "idle" here means the job is gone without an outcome: show it as a failure.
        finish({ kind: "failed", message: `art.draft.failed.${status.state === "failed" ? status.reason : "MODEL"}` });
      } catch (error) {
        if (!stopped) finish({ kind: "failed", message: failureKey(error) });
      }
    };
    timer = setTimeout(() => void check(), DRAFT_POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [runningSince, articleId, onRunning, onDrafted]);

  const start = async () => {
    if (!article) return;
    const overwrite = article.en !== null;
    // Spec §6 step 2: ask before writing over an English text that exists.
    if (overwrite && !window.confirm(t("art.draft.confirm"))) return;
    setStarting(true);
    onRunning(true);
    try {
      await adminFetch<DraftStatus>("POST", `${ARTICLES}/${article.id}/translation-draft`, { overwrite });
      setView({ kind: "running", since: Date.now() });
    } catch (error) {
      setView({ kind: "failed", message: failureKey(error) });
      onRunning(false);
    }
    setStarting(false);
  };

  const problem = draftProblem(article, dirty);
  const working = starting || running;
  // "Done" is shown while the saved English is still the AI draft. After the review save (aiDrafted false) the view is
  // back to idle. Derived here, not set in an effect: the saved article is the source of truth.
  const shown: View = view.kind === "done" && article?.en?.aiDrafted !== true ? { kind: "idle" } : view;

  return (
    <div className="flex flex-col items-start gap-2 rounded-[12px] bg-soft px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={`btn-sm ${FOCUS_RING}`} disabled={problem !== null || working} onClick={() => void start()}>
          <Sparkles className="size-4" aria-hidden />
          {shown.kind === "failed" ? t("art.draft.retry") : t("art.draft.button")}
        </button>
        {working ? (
          <span role="status" className="text-[14px] font-semibold text-ink-2" data-testid="draft-status">
            {t("art.draft.running")}
          </span>
        ) : null}
        {!working && shown.kind === "done" ? (
          <span role="status" className="text-[14px] font-semibold text-ink-2" data-testid="draft-status">
            {t("art.draft.done")}
          </span>
        ) : null}
      </div>
      {!working && shown.kind === "failed" ? (
        <p role="alert" className="text-[14px] font-semibold text-[var(--tone-red-ink)]" data-testid="draft-failed">
          {t(shown.message)}
        </p>
      ) : null}
      <p className="text-[13.5px] text-ink-2">{t(problem ?? "art.draft.hint")}</p>
    </div>
  );
}
