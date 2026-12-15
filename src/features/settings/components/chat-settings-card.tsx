"use client";

import { useId, useState, type FormEvent } from "react";
import { BTN_PRIMARY } from "@/shared/components/ui";
import { adminFetch, apiErrorCode } from "@/shared/lib/http/admin-fetch";
import { useT } from "@/shared/lib/i18n/client";
import { CHAT_DAILY_LIMIT_MAX, type ChatSettings } from "../_internal/chat-settings";

const CHAT_SETTINGS_API = "/api/v1/admin/settings/chat";

const errorKey = (code: string): string =>
  code === "UNAUTHORIZED" || code === "FORBIDDEN"
    ? "cset.error.forbidden"
    : code === "NETWORK"
      ? "cset.error.network"
      : code === "VALIDATION_ERROR"
        ? "cset.error.limit"
        : "cset.error.generic";

/** The "Chatbot" card of /admin/settings (spec 3 §3): on or off, and the questions per day. Saved on its own. */
export function ChatSettingsCard({ initial }: { initial: ChatSettings }) {
  const t = useT();
  const limitId = useId();
  const hintId = useId();
  const [chatEnabled, setChatEnabled] = useState(initial.chatEnabled);
  const [limitText, setLimitText] = useState(String(initial.chatDailyLimit));
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [problem, setProblem] = useState<string | null>(null);

  const touched = () => setState((current) => (current === "saved" ? "idle" : current));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const chatDailyLimit = Number(limitText);
    if (!/^\d+$/.test(limitText.trim()) || chatDailyLimit < 1 || chatDailyLimit > CHAT_DAILY_LIMIT_MAX) {
      setProblem("cset.error.limit");
      return;
    }
    setState("saving");
    setProblem(null);
    try {
      await adminFetch<ChatSettings>("PUT", CHAT_SETTINGS_API, { chatEnabled, chatDailyLimit });
      setState("saved");
    } catch (error) {
      setProblem(errorKey(apiErrorCode(error)));
      setState("idle");
    }
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      className="flex flex-col gap-5 rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]"
      data-testid="chat-settings"
    >
      <div>
        <h2 className="text-card font-bold">{t("cset.title")}</h2>
        <p className="text-body text-ink-2">{t("cset.hint")}</p>
      </div>

      <label className="flex cursor-pointer items-start gap-3 rounded-[12px] border border-line px-4 py-3 has-[:checked]:border-brand has-[:checked]:bg-soft">
        <input
          type="checkbox"
          checked={chatEnabled}
          onChange={(event) => {
            setChatEnabled(event.target.checked);
            touched();
          }}
          className="mt-1 size-4 shrink-0 accent-[var(--brand-deep)]"
          data-testid="chat-settings-enabled"
        />
        <span className="flex flex-col">
          <span className="text-body font-semibold text-ink">{t("cset.enabled")}</span>
          <span className="text-note text-ink-2">{t("cset.enabled.hint")}</span>
        </span>
      </label>

      <div className="field max-w-md">
        <label htmlFor={limitId}>{t("cset.limit")}</label>
        <input
          id={limitId}
          className="input"
          inputMode="numeric"
          value={limitText}
          onChange={(event) => {
            setLimitText(event.target.value);
            touched();
          }}
          aria-describedby={hintId}
          data-testid="chat-settings-limit"
        />
        <span className="hint" id={hintId}>
          {t("cset.limit.hint")}
        </span>
      </div>

      {problem ? (
        <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]" data-testid="chat-settings-problem">
          {t(problem)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={state === "saving"} className={BTN_PRIMARY}>
          {state === "saving" ? t("cset.saving") : t("cset.save")}
        </button>
        {state === "saved" ? (
          <span role="status" className="text-body text-ink-2" data-testid="chat-settings-saved">
            {t("cset.saved")}
          </span>
        ) : null}
      </div>
    </form>
  );
}
