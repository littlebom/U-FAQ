"use client";

import { useId, useState, type FormEvent } from "react";
import { BTN_PRIMARY } from "@/shared/components/ui";
import { adminFetch, apiErrorCode } from "@/shared/lib/http/admin-fetch";
import { useT } from "@/shared/lib/i18n/client";
import { QUESTION_MODES, type QuestionMode, type QuestionSettings } from "../_internal/question-settings";

const QUESTION_SETTINGS_API = "/api/v1/admin/settings/questions";

const errorKey = (code: string): string =>
  code === "UNAUTHORIZED" || code === "FORBIDDEN" ? "qset.error.forbidden" : code === "NETWORK" ? "qset.error.network" : "qset.error.generic";

const OPTION = "flex cursor-pointer items-start gap-3 rounded-[12px] border border-line px-4 py-3 has-[:checked]:border-brand has-[:checked]:bg-soft";

/** The "ระบบคำถาม" card of /admin/settings (spec 2 §3): who may ask, and whether a supervisor reviews answers. Saved on its own. */
export function QuestionSettingsCard({ initial }: { initial: QuestionSettings }) {
  const t = useT();
  const modeName = useId();
  const reviewName = useId();
  const [questionMode, setQuestionMode] = useState<QuestionMode>(initial.questionMode);
  const [answerReview, setAnswerReview] = useState(initial.answerReview);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [problem, setProblem] = useState<string | null>(null);

  const touched = () => setState((current) => (current === "saved" ? "idle" : current));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setState("saving");
    setProblem(null);
    try {
      await adminFetch<QuestionSettings>("PUT", QUESTION_SETTINGS_API, { questionMode, answerReview });
      setState("saved");
    } catch (error) {
      setProblem(errorKey(apiErrorCode(error)));
      setState("idle");
    }
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-5 rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]"
      data-testid="question-settings"
    >
      <div>
        <h2 className="text-card font-bold">{t("qset.title")}</h2>
        <p className="text-body text-ink-2">{t("qset.hint")}</p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-body font-semibold">{t("qset.mode.legend")}</legend>
        {QUESTION_MODES.map((mode) => (
          <label key={mode} className={OPTION}>
            <input
              type="radio"
              name={modeName}
              value={mode}
              checked={questionMode === mode}
              onChange={() => {
                setQuestionMode(mode);
                touched();
              }}
              className="mt-1 size-4 shrink-0 accent-[var(--brand-deep)]"
            />
            <span className="flex flex-col">
              <span className="text-body font-semibold text-ink">{t(`qset.mode.${mode}`)}</span>
              <span className="text-note text-ink-2">{t(`qset.mode.${mode}.hint`)}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-body font-semibold">{t("qset.review.legend")}</legend>
        {([false, true] as const).map((review) => {
          const key = review ? "qset.review.on" : "qset.review.off";
          return (
            <label key={key} className={OPTION}>
              <input
                type="radio"
                name={reviewName}
                checked={answerReview === review}
                onChange={() => {
                  setAnswerReview(review);
                  touched();
                }}
                className="mt-1 size-4 shrink-0 accent-[var(--brand-deep)]"
              />
              <span className="flex flex-col">
                <span className="text-body font-semibold text-ink">{t(key)}</span>
                <span className="text-note text-ink-2">{t(`${key}.hint`)}</span>
              </span>
            </label>
          );
        })}
      </fieldset>

      {problem ? (
        <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]" data-testid="question-settings-problem">
          {t(problem)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={state === "saving"} className={BTN_PRIMARY}>
          {state === "saving" ? t("qset.saving") : t("qset.save")}
        </button>
        {state === "saved" ? (
          <span role="status" className="text-body text-ink-2" data-testid="question-settings-saved">
            {t("qset.saved")}
          </span>
        ) : null}
      </div>
    </form>
  );
}
