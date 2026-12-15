"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthCard } from "@/shared/components/auth-card";
import { LOCALES, type Locale } from "@/shared/lib/i18n/config";
import { useT } from "@/shared/lib/i18n/client";
import { authClient } from "../auth-client";

export interface AccountPanelUser {
  name: string;
  email: string;
  role: "USER" | "STAFF" | "SUPERVISOR" | "ADMIN";
  locale: Locale;
}

const FIELD =
  "h-11 w-full rounded-[10px] border border-transparent bg-soft px-3.5 text-field text-ink outline-none focus:border-brand focus:bg-surface";
const BUTTON = "flex h-11 items-center justify-center rounded-[12px] px-5 text-body font-bold disabled:opacity-60";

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

/**
 * Spec §9: name, language, sign out, delete account. Staff also get a link to /admin. `chat`: the chatbot is on, so the
 * card to the person's conversations with it shows (spec 3 §8).
 */
export function AccountPanel({ user, locale, chat }: { user: AccountPanelUser; locale: Locale; chat: boolean }) {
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
    <AuthCard title={t("account.title")} sub={t("account.sub")}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-[12px] bg-soft px-4 py-3 text-body">
        <dt className="text-ink-muted">{t("account.email")}</dt>
        <dd className="font-semibold break-all" data-testid="account-email">
          {user.email}
        </dd>
        <dt className="text-ink-muted">{t("account.role")}</dt>
        <dd className="font-semibold">{t(`account.role.${user.role}`)}</dd>
      </dl>

      <form onSubmit={(event) => void saveName(event)} className="flex flex-col gap-2">
        <label className="flex flex-col gap-1.5 text-body font-semibold">
          {t("account.name")}
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} className={FIELD} />
        </label>
        <div className="flex items-center gap-3">
          <button type="submit" disabled={nameState === "saving"} className={`${BUTTON} bg-brand-deep text-on-brand`}>
            {t("account.save")}
          </button>
          <span role="status" className="text-note text-ink-muted">
            {nameState === "saved" ? t("account.saved") : nameState === "failed" ? t("account.saveFailed") : ""}
          </span>
        </div>
      </form>

      <div className="flex flex-col gap-1.5">
        <label className="flex flex-col gap-1.5 text-body font-semibold">
          {t("account.language")}
          <select
            value={user.locale}
            disabled={languageState === "saving"}
            onChange={(e) => void changeLanguage(e.target.value as Locale)}
            className={FIELD}
          >
            {LOCALES.map((option) => (
              <option key={option} value={option}>
                {t(`lang.${option}`)}
              </option>
            ))}
          </select>
        </label>
        <span role="status" className="text-note text-ink-muted">
          {languageState === "failed" ? t("account.languageFailed") : ""}
        </span>
      </div>

      <div className="flex flex-wrap gap-3">
        {user.role !== "USER" ? (
          <Link href="/admin" className={`${BUTTON} bg-soft text-brand-ink`}>
            {t("account.admin")}
          </Link>
        ) : null}
        <button type="button" onClick={() => void signOut()} className={`${BUTTON} bg-soft text-ink`}>
          {t("account.signOut")}
        </button>
      </div>

      <section aria-labelledby="account-questions-title" className="flex flex-col gap-2 rounded-[12px] bg-soft px-4 py-4">
        <h2 id="account-questions-title" className="text-body font-bold text-ink">
          {t("account.questions.title")}
        </h2>
        <p className="text-body text-ink-2">{t("account.questions.body")}</p>
        <Link href={`/${locale}/account/questions`} data-testid="account-questions" className={`${BUTTON} self-start bg-surface text-brand-ink`}>
          {t("account.questions.open")}
        </Link>
      </section>

      {chat ? (
        <section aria-labelledby="account-chat-title" className="flex flex-col gap-2 rounded-[12px] bg-soft px-4 py-4">
          <h2 id="account-chat-title" className="text-body font-bold text-ink">
            {t("account.chat.title")}
          </h2>
          <p className="text-body text-ink-2">{t("account.chat.body")}</p>
          <Link href={`/${locale}/chat`} data-testid="account-chat" className={`${BUTTON} self-start bg-surface text-brand-ink`}>
            {t("account.chat.open")}
          </Link>
        </section>
      ) : null}

      <div className="flex flex-col gap-3 border-t border-line pt-5">
        {!confirming ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className={`${BUTTON} self-start border border-[var(--tone-red-ink)] text-[var(--tone-red-ink)]`}
          >
            {t("account.delete")}
          </button>
        ) : (
          <div className="flex flex-col gap-3 rounded-[12px] bg-[var(--tone-red-bg)] px-4 py-4" data-testid="delete-confirm">
            <p className="text-body font-semibold text-[var(--tone-red-ink)]">{t("account.delete.warning")}</p>
            <label className="flex items-center gap-2 text-body">
              <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
              {t("account.delete.understand")}
            </label>
            {deleteError ? (
              <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]">
                {t(deleteError)}
              </p>
            ) : null}
            <div className="flex gap-3">
              <button
                type="button"
                disabled={!understood || deleting}
                onClick={() => void deleteAccount()}
                className={`${BUTTON} bg-[var(--tone-red-ink)] text-white dark:text-[#1a0b0b]`}
              >
                {t("account.delete.confirm")}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className={`${BUTTON} bg-surface text-ink`}>
                {t("account.delete.cancel")}
              </button>
            </div>
          </div>
        )}
      </div>
    </AuthCard>
  );
}
