"use client";

import { useState, type FormEvent } from "react";
import { useT } from "@/shared/lib/i18n/client";
import { authClient } from "../auth-client";

const FIELD =
  "h-11 w-full rounded-[10px] border border-transparent bg-soft px-3.5 text-field text-ink outline-none focus:border-brand focus:bg-surface";

/** Email + password, the sign-in card's first tab: only for accounts made by `npm run admin:create` (there is no sign-up or reset page). */
export function PasswordForm({ callbackPath, onError, onStart }: { callbackPath: string; onError: (code: string) => void; onStart: () => void }) {
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    onStart();
    setBusy(true);
    setInvalid(false);
    try {
      const { error } = await authClient.signIn.email({ email: email.trim(), password, callbackURL: callbackPath });
      if (!error) {
        window.location.assign(callbackPath);
        return;
      }
      if (error.status === 401) setInvalid(true);
      else onError(error.status === 429 ? "too_many" : (error.code ?? "generic"));
    } catch {
      onError("generic");
    }
    setBusy(false);
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3" data-testid="password-login">
      <label className="flex flex-col gap-1.5 text-body font-semibold">
        {t("auth.email.label")}
        <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={FIELD} />
      </label>
      <label className="flex flex-col gap-1.5 text-body font-semibold">
        {t("auth.password.label")}
        <input
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={FIELD}
        />
      </label>
      {invalid ? (
        <p className="text-body font-semibold text-[var(--tone-red-ink)]" role="alert">
          {t("auth.password.invalid")}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={busy}
        className="flex h-11 items-center justify-center rounded-[12px] bg-ink px-5 text-body font-bold text-surface hover:brightness-110 disabled:opacity-60"
      >
        {t("auth.password.submit")}
      </button>
      <p className="text-note text-ink-muted">{t("auth.password.note")}</p>
    </form>
  );
}
