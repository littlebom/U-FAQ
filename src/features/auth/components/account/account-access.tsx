"use client";

import Link from "next/link";
import { useState } from "react";
import type { Locale } from "@/shared/lib/i18n/config";
import { useT } from "@/shared/lib/i18n/client";
import { authClient } from "../../auth-client";
import { ACCOUNT_BUTTON as BUTTON } from "./account-classes";

/**
 * Spec §9, the "Access" card of the account page: the admin area (staff roles), sign out, and deleting the account
 * behind a confirm step.
 */
export function AccountAccess({ staff, locale }: { staff: boolean; locale: Locale }) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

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
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-3">
        {staff ? (
          <Link href="/admin" className={`${BUTTON} bg-soft text-brand-ink`}>
            {t("account.admin")}
          </Link>
        ) : null}
        <button type="button" onClick={() => void signOut()} className={`${BUTTON} bg-soft text-ink`}>
          {t("account.signOut")}
        </button>
      </div>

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
            <div className="flex flex-wrap gap-3">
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
    </div>
  );
}
