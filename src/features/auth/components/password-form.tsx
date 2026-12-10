"use client";

import { useState, type FormEvent } from "react";
import { ChevronDown } from "lucide-react";
import { FOCUS_RING, PORTAL_FIELD } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";
import { authClient } from "../auth-client";

/** Email + password: only for accounts made by `npm run admin:create` (there is no sign-up or reset page). */
export function PasswordForm({
  callbackPath,
  onError,
  onStart,
}: {
  callbackPath: string;
  onError: (code: string) => void;
  onStart: () => void;
}) {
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
    <details className="group border-t border-line pt-2" data-testid="password-login">
      <summary
        className={`flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-[10px] text-body text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden ${FOCUS_RING}`}
      >
        {t("auth.password.toggle")}
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-ink transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <form onSubmit={(event) => void submit(event)} className="mt-2 flex flex-col gap-3 pb-3">
        <label className="flex flex-col gap-1.5 text-body font-semibold">
          {t("auth.email.label")}
          <input
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={PORTAL_FIELD}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-body font-semibold">
          {t("auth.password.label")}
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={PORTAL_FIELD}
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
      </form>
    </details>
  );
}
