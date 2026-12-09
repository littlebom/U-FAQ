"use client";

import { useState, type FormEvent } from "react";
import { useT } from "@/shared/lib/i18n/client";
import { authClient } from "../auth-client";

const FIELD =
  "h-11 w-full rounded-[10px] border border-transparent bg-soft px-3.5 text-[15px] text-ink outline-none focus:border-brand focus:bg-surface";

/** Email + password: only for accounts made by `npm run admin:create` (there is no sign-up or reset page). */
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
    <details className="rounded-[12px] bg-soft px-4 py-3" data-testid="password-login">
      <summary className="cursor-pointer text-[13.5px] font-semibold text-ink-2">{t("auth.password.toggle")}</summary>
      <form onSubmit={(event) => void submit(event)} className="mt-3 flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-[13.5px] font-semibold">
          {t("auth.email.label")}
          <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={FIELD} />
        </label>
        <label className="flex flex-col gap-1.5 text-[13.5px] font-semibold">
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
          <p className="text-[13.5px] font-semibold text-[var(--tone-red-ink)]" role="alert">
            {t("auth.password.invalid")}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy}
          className="flex h-11 items-center justify-center rounded-[12px] bg-ink px-5 text-[15px] font-bold text-surface hover:brightness-110 disabled:opacity-60"
        >
          {t("auth.password.submit")}
        </button>
      </form>
    </details>
  );
}
