"use client";

import { useState, type FormEvent } from "react";
import { MailCheck } from "lucide-react";
import { BTN_PRIMARY, LINK, PORTAL_FIELD } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { authClient } from "../auth-client";

export function MagicLinkForm({
  callbackPath,
  onError,
  onStart,
}: {
  callbackPath: string;
  onError: (code: string) => void;
  onStart: () => void;
}) {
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
      <div className="flex flex-col gap-2" role="status" data-testid="magic-link-sent">
        <p className="flex items-center gap-2.5 text-card font-bold text-ink">
          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-soft">
            <MailCheck className="size-[18px]" />
          </span>
          {t("auth.email.sentTitle")}
        </p>
        <p className="mt-1 text-body text-ink-2 [overflow-wrap:anywhere]">{t("auth.email.sentBody", { email: email.trim() })}</p>
        <p className="text-note text-ink-muted">{t("auth.email.sentRetry")}</p>
        <button type="button" onClick={() => setState("idle")} className={`min-h-11 self-start text-left text-body ${LINK}`}>
          {t("auth.email.again")}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-body font-semibold">
        {t("auth.email.label")}
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={t("auth.email.placeholder")}
          className={PORTAL_FIELD}
        />
      </label>
      <p className="text-note text-ink-muted">{t("auth.email.hint")}</p>
      <button type="submit" disabled={state === "sending"} className={`${BTN_PRIMARY} h-11`}>
        {state === "sending" ? t("auth.email.sending") : t("auth.email.submit")}
      </button>
    </form>
  );
}
