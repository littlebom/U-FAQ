"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ChevronDown, LayoutDashboard, LogOut } from "lucide-react";
import { BTN_PRIMARY, BTN_SECONDARY, FOCUS_RING, PORTAL_CARD, PORTAL_FIELD } from "@/shared/components/ui";
import { LOCALES, type Locale } from "@/shared/lib/i18n/config";
import { useT } from "@/shared/lib/i18n/client";
import { authClient } from "../auth-client";

export interface AccountPanelUser {
  name: string;
  email: string;
  role: "USER" | "STAFF" | "ADMIN";
  locale: Locale;
}

/** One setting: its label beside the control, above it on a phone. */
const ROW = "grid gap-1 py-4 sm:grid-cols-[160px_minmax(0,1fr)] sm:items-center sm:gap-4";
const ROW_LABEL = "text-body font-semibold text-ink";
const NEUTRAL = `flex h-11 items-center justify-center gap-2 rounded-[12px] border border-line px-5 text-body font-bold text-ink-2 hover:bg-soft hover:text-ink ${FOCUS_RING}`;

/** true when the server saved the change; false on a refusal or a network failure (never throws) */
async function patchAccount(body: { name?: string; locale?: Locale }): Promise<boolean> {
  try {
    const res = await fetch("/api/v1/account", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Spec §9: name, language, sign out, delete account. Staff also get a link to /admin. */
export function AccountPanel({ user, locale }: { user: AccountPanelUser; locale: Locale }) {
  const t = useT();
  const [name, setName] = useState(user.name);
  const [nameState, setNameState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [languageState, setLanguageState] = useState<"idle" | "saving" | "failed">("idle");
  const [confirming, setConfirming] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    setNameState("saving");
    setNameState((await patchAccount({ name })) ? "saved" : "failed");
  };

  const changeLanguage = async (next: Locale) => {
    if (next === user.locale) return;
    setLanguageState("saving");
    if (await patchAccount({ locale: next })) window.location.assign(`/${next}/account`);
    else setLanguageState("failed");
  };

  const signOut = async () => {
    try {
      await authClient.signOut();
    } finally {
      window.location.assign(`/${locale}`);
    }
  };

  const deleteAccount = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      const { error } = await authClient.deleteUser({ callbackURL: `/${locale}` });
      if (!error) {
        window.location.assign(`/${locale}`);
        return;
      }
      setDeleteError(
        error.code === "LAST_ADMIN"
          ? "account.delete.lastAdmin"
          : error.code === "SESSION_EXPIRED"
            ? "account.delete.reauth"
            : "account.delete.failed",
      );
    } catch {
      setDeleteError("account.delete.failed");
    }
    setDeleting(false);
  };

  return (
    <div className="mx-auto w-full max-w-[720px]">
      <h1 className="text-title font-bold leading-[1.5] text-ink">{t("account.title")}</h1>
      <p className="mt-1 text-body text-ink-2">{t("account.sub")}</p>

      <section className={`${PORTAL_CARD} mt-5 divide-y divide-line px-4 py-1 sm:px-6`}>
        <dl className="divide-y divide-line">
          <div className={ROW}>
            <dt className={ROW_LABEL}>{t("account.email")}</dt>
            <dd className="break-all text-body text-ink-2" data-testid="account-email">
              {user.email}
            </dd>
          </div>
          <div className={ROW}>
            <dt className={ROW_LABEL}>{t("account.role")}</dt>
            <dd className="text-body text-ink-2">{t(`account.role.${user.role}`)}</dd>
          </div>
        </dl>

        <form onSubmit={(event) => void saveName(event)} className={ROW}>
          <label htmlFor="account-name" className={ROW_LABEL}>
            {t("account.name")}
          </label>
          <div className="min-w-0">
            <div className="flex gap-2">
              <input
                id="account-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={100}
                className={PORTAL_FIELD}
              />
              <button type="submit" disabled={nameState === "saving"} className={`${BTN_PRIMARY} h-11 shrink-0`}>
                {t("account.save")}
              </button>
            </div>
            <p role="status" className="text-note text-ink-muted [&:not(:empty)]:mt-1.5">
              {nameState === "saved" ? t("account.saved") : nameState === "failed" ? t("account.saveFailed") : ""}
            </p>
          </div>
        </form>

        <div className={ROW}>
          <label htmlFor="account-language" className={ROW_LABEL}>
            {t("account.language")}
          </label>
          <div className="min-w-0">
            <div className="relative sm:max-w-[200px]">
              <select
                id="account-language"
                value={user.locale}
                disabled={languageState === "saving"}
                onChange={(e) => void changeLanguage(e.target.value as Locale)}
                className={`${PORTAL_FIELD} appearance-none pr-10`}
              >
                {LOCALES.map((option) => (
                  <option key={option} value={option}>
                    {t(`lang.${option}`)}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-ink" />
            </div>
            <p role="status" className="text-note text-ink-muted [&:not(:empty)]:mt-1.5">
              {languageState === "failed" ? t("account.languageFailed") : ""}
            </p>
          </div>
        </div>
      </section>

      <div className="mt-5 flex flex-col gap-2.5 sm:mt-6 sm:flex-row sm:gap-3">
        {user.role !== "USER" ? (
          <Link href="/admin" className={`${BTN_SECONDARY} h-11`}>
            <LayoutDashboard aria-hidden className="size-4" />
            {t("account.admin")}
          </Link>
        ) : null}
        <button type="button" onClick={() => void signOut()} className={NEUTRAL}>
          <LogOut aria-hidden className="size-4" />
          {t("account.signOut")}
        </button>
      </div>

      <section
        aria-labelledby="account-delete-title"
        className={`mt-7 rounded-[16px] border bg-surface p-4 shadow-[var(--shadow-float)] sm:mt-10 sm:p-6 ${
          confirming ? "border-[color-mix(in_srgb,var(--tone-red-ink)_35%,transparent)]" : "border-line"
        }`}
      >
        <h2 id="account-delete-title" className="text-card font-bold text-ink">
          {t("account.delete")}
        </h2>
        <p className="mt-1 text-body text-ink-2">{t("account.delete.warning")}</p>
        {!confirming ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className={`mt-3 flex h-11 w-full items-center justify-center rounded-[12px] border border-[var(--tone-red-ink)] px-5 text-body font-bold text-[var(--tone-red-ink)] hover:bg-[var(--tone-red-bg)] sm:w-auto ${FOCUS_RING}`}
          >
            {t("account.delete")}
          </button>
        ) : (
          <div className="mt-2 flex flex-col gap-3" data-testid="delete-confirm">
            <label className="flex min-h-11 items-center gap-2.5 text-body text-ink">
              <input
                type="checkbox"
                checked={understood}
                onChange={(e) => setUnderstood(e.target.checked)}
                className="size-5 shrink-0 accent-[var(--tone-red-ink)]"
              />
              {t("account.delete.understand")}
            </label>
            {deleteError ? (
              <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]">
                {t(deleteError)}
              </p>
            ) : null}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:gap-3">
              <button
                type="button"
                disabled={!understood || deleting}
                onClick={() => void deleteAccount()}
                className={`flex h-11 items-center justify-center rounded-[12px] bg-[var(--tone-red-ink)] px-5 text-body font-bold text-white disabled:opacity-50 dark:text-[#1a0b0b] ${FOCUS_RING}`}
              >
                {t("account.delete.confirm")}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className={NEUTRAL}>
                {t("account.delete.cancel")}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
