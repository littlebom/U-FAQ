"use client";

import { useState, type FormEvent } from "react";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { authClient } from "../auth-client";

const FIELD =
  "h-11 w-full rounded-[10px] border border-transparent bg-soft px-3.5 text-[15px] text-ink outline-none focus:border-brand focus:bg-surface";
const SUBMIT =
  "flex h-12 items-center justify-center rounded-[12px] bg-brand-deep px-6 text-[15.5px] font-bold text-on-brand shadow-[var(--shadow-btn)] hover:brightness-110 disabled:opacity-60";

export function MagicLinkForm({ callbackPath, onError, onStart }: { callbackPath: string; onError: (code: string) => void; onStart: () => void }) {
  const t = useT();
  const locale = useLocale();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    onStart();
    setState("sending");
    try {
      const { error } = await authClient.signIn.magicLink({
        email: email.trim(),
        callbackURL: callbackPath,
        errorCallbackURL: `/${locale}/login`,
      });
      if (error) {
        onError(error.status === 429 ? "too_many" : (error.code ?? "generic"));
        setState("idle");
        return;
      }
      setState("sent");
    } catch {
      onError("generic");
      setState("idle");
    }
  };

  if (state === "sent") {
    return (
      <div className="flex flex-col gap-2 rounded-[12px] bg-soft px-4 py-4" role="status" data-testid="magic-link-sent">
        <p className="text-[16px] font-bold">{t("auth.email.sentTitle")}</p>
        <p className="text-[14px] text-ink-2">{t("auth.email.sentBody", { email: email.trim() })}</p>
        <p className="text-[13.5px] text-ink-muted">{t("auth.email.sentRetry")}</p>
        <button type="button" onClick={() => setState("idle")} className="self-start text-[13.5px] font-semibold text-brand-ink hover:underline">
          {t("auth.email.again")}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-[13.5px] font-semibold">
        {t("auth.email.label")}
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={t("auth.email.placeholder")}
          className={FIELD}
        />
      </label>
      <p className="text-[13px] text-ink-muted">{t("auth.email.hint")}</p>
      <button type="submit" disabled={state === "sending"} className={SUBMIT}>
        {state === "sending" ? t("auth.email.sending") : t("auth.email.submit")}
      </button>
    </form>
  );
}
