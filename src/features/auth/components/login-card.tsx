"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AuthCard } from "@/shared/components/auth-card";
import { FOCUS_RING } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";
import { initialLoginTab, LOGIN_TABS, loginErrorKey, tabForKey, withoutErrorParam, type LoginTab } from "../_internal/login-helpers";
import { MagicLinkForm } from "./magic-link-form";
import { MicrosoftButton } from "./microsoft-button";
import { PasswordForm } from "./password-form";

export interface LoginCardProps {
  microsoftEnabled: boolean;
  callbackPath: string;
  /** `?error=` from a redirect after a failed link or Microsoft sign-in */
  initialError: string | null;
}

/**
 * Spec §9: the Microsoft 365 button (when configured), then two tabs: the password (accounts made by an administrator)
 * and the email link; a failed email link opens on the email-link tab. Both panels stay mounted, so what was typed in one tab, and a sent-link confirmation, survive a switch.
 */
export function LoginCard({ microsoftEnabled, callbackPath, initialError }: LoginCardProps) {
  const t = useT();
  const [error, setError] = useState<string | null>(initialError);
  const [tab, setTab] = useState<LoginTab>(() => initialLoginTab(initialError));
  const tabRefs = useRef<Partial<Record<LoginTab, HTMLButtonElement | null>>>({});
  const idBase = useId();
  const tabId = (name: LoginTab) => `${idBase}-tab-${name}`;
  const panelId = (name: LoginTab) => `${idBase}-panel-${name}`;
  const message = error ? t(error === "too_many" ? "auth.error.tooMany" : loginErrorKey(error)) : null;

  /** A new attempt starts: clear the message, and take `?error=` out of the address so a reload does not show it again. */
  const clearError = () => {
    setError(null);
    const search = withoutErrorParam(window.location.search);
    if (search !== window.location.search) window.history.replaceState(null, "", window.location.pathname + search);
  };

  const select = (name: LoginTab) => {
    if (name === tab) return;
    clearError();
    setTab(name);
  };

  /** WAI-ARIA tabs: the arrows, Home and End move the focus and select the tab they land on. */
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const next = tabForKey(tab, event.key);
    if (!next) return;
    event.preventDefault();
    select(next);
    tabRefs.current[next]?.focus();
  };

  const forms: Record<LoginTab, ReactNode> = {
    password: <PasswordForm callbackPath={callbackPath} onError={setError} onStart={clearError} />,
    emailLink: <MagicLinkForm callbackPath={callbackPath} onError={setError} onStart={clearError} />,
  };

  return (
    <AuthCard title={t("auth.login.title")} sub={t("auth.login.sub")}>
      {message ? (
        <p className="rounded-[10px] bg-[var(--tone-red-bg)] px-3.5 py-3 text-body font-semibold text-[var(--tone-red-ink)]" role="alert">
          {message}
        </p>
      ) : null}

      {microsoftEnabled ? (
        <>
          <MicrosoftButton callbackPath={callbackPath} onError={setError} onStart={clearError} />
          <p className="text-note text-ink-muted">{t("auth.staffNote")}</p>
          <div className="flex items-center gap-3 text-tag text-ink-muted">
            <span className="h-px flex-1 bg-line" aria-hidden />
            {t("auth.or")}
            <span className="h-px flex-1 bg-line" aria-hidden />
          </div>
        </>
      ) : null}

      <div className="tabs mb-0" role="tablist" aria-label={t("auth.tabs.label")}>
        {LOGIN_TABS.map((name) => (
          <button
            key={name}
            ref={(element) => {
              tabRefs.current[name] = element;
            }}
            type="button"
            role="tab"
            id={tabId(name)}
            aria-selected={tab === name}
            aria-controls={panelId(name)}
            tabIndex={tab === name ? 0 : -1}
            className={`tab ${tab === name ? "on" : ""} ${FOCUS_RING}`}
            onClick={() => select(name)}
            onKeyDown={onTabKey}
          >
            {t(`auth.tab.${name}`)}
          </button>
        ))}
      </div>

      {LOGIN_TABS.map((name) => (
        <div key={name} role="tabpanel" id={panelId(name)} aria-labelledby={tabId(name)} hidden={tab !== name} data-testid={`login-panel-${name}`}>
          {forms[name]}
        </div>
      ))}
    </AuthCard>
  );
}
