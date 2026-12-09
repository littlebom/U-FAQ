"use client";

import { useState } from "react";
import { AuthCard } from "@/shared/components/auth-card";
import { useT } from "@/shared/lib/i18n/client";
import { loginErrorKey, withoutErrorParam } from "../_internal/login-helpers";
import { MagicLinkForm } from "./magic-link-form";
import { MicrosoftButton } from "./microsoft-button";
import { PasswordForm } from "./password-form";

export interface LoginCardProps {
  microsoftEnabled: boolean;
  callbackPath: string;
  /** `?error=` from a redirect after a failed link or Microsoft sign-in */
  initialError: string | null;
}

/** Spec §9: the Microsoft 365 button and the email-link form; the password form is folded away for the backup admin. */
export function LoginCard({ microsoftEnabled, callbackPath, initialError }: LoginCardProps) {
  const t = useT();
  const [error, setError] = useState<string | null>(initialError);
  const message = error ? t(error === "too_many" ? "auth.error.tooMany" : loginErrorKey(error)) : null;

  /** A new attempt starts: clear the message, and take `?error=` out of the address so a reload does not show it again. */
  const clearError = () => {
    setError(null);
    const search = withoutErrorParam(window.location.search);
    if (search !== window.location.search) window.history.replaceState(null, "", window.location.pathname + search);
  };

  return (
    <AuthCard title={t("auth.login.title")} sub={t("auth.login.sub")}>
      {message ? (
        <p className="rounded-[10px] bg-[var(--tone-red-bg)] px-3.5 py-3 text-[14px] font-semibold text-[var(--tone-red-ink)]" role="alert">
          {message}
        </p>
      ) : null}

      {microsoftEnabled ? (
        <>
          <MicrosoftButton callbackPath={callbackPath} onError={setError} onStart={clearError} />
          <p className="text-[13px] text-ink-muted">{t("auth.staffNote")}</p>
          <div className="flex items-center gap-3 text-[12.5px] text-ink-muted">
            <span className="h-px flex-1 bg-line" aria-hidden />
            {t("auth.or")}
            <span className="h-px flex-1 bg-line" aria-hidden />
          </div>
        </>
      ) : null}

      <MagicLinkForm callbackPath={callbackPath} onError={setError} onStart={clearError} />
      <PasswordForm callbackPath={callbackPath} onError={setError} onStart={clearError} />
    </AuthCard>
  );
}
