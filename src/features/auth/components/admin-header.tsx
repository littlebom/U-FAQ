"use client";

import { BrandMark } from "@/shared/components/brand-mark";
import { LanguageSwitcher } from "@/shared/components/language-switcher";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { authClient } from "../auth-client";

export function AdminHeader({ user }: { user: { name: string; role: "USER" | "STAFF" | "ADMIN" } }) {
  const t = useT();
  const locale = useLocale();

  const signOut = async () => {
    try {
      await authClient.signOut();
    } finally {
      window.location.assign(`/${locale}`);
    }
  };

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-6 py-3">
      <div className="flex items-center gap-4">
        <BrandMark />
        <span className="rounded-[8px] bg-soft px-2.5 py-1 text-[13px] font-semibold text-brand-ink">{t("admin.title")}</span>
      </div>
      <nav className="flex items-center gap-2 text-[13.5px] font-semibold">
        <span className="px-2 text-ink-2">
          {user.name} · {t(`account.role.${user.role}`)}
        </span>
        <a href={`/${locale}`} className="rounded-[10px] px-3 py-2 text-ink-2 hover:bg-soft">
          {t("admin.portal")}
        </a>
        <a href={`/${locale}/account`} className="rounded-[10px] px-3 py-2 text-ink-2 hover:bg-soft">
          {t("admin.account")}
        </a>
        <LanguageSwitcher />
        <button type="button" onClick={() => void signOut()} className="rounded-[10px] px-3 py-2 text-ink-2 hover:bg-soft">
          {t("account.signOut")}
        </button>
      </nav>
    </header>
  );
}
