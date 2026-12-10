"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/shared/components/brand-mark";
import { LanguageSwitcher } from "@/shared/components/language-switcher";
import { FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { isCurrentNav, navFor } from "../_internal/admin-nav";
import { authClient } from "../auth-client";

const ITEM = `rounded-[10px] px-3 py-2 text-ink-2 hover:bg-soft ${FOCUS_RING}`;

export function AdminHeader({ user }: { user: { name: string; role: "USER" | "STAFF" | "ADMIN" } }) {
  const t = useT();
  const locale = useLocale();
  const pathname = usePathname();

  const signOut = async () => {
    try {
      await authClient.signOut();
    } finally {
      window.location.assign(`/${locale}`);
    }
  };

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-6 py-3 text-[13.5px] font-semibold">
      <div className="flex flex-wrap items-center gap-4">
        <BrandMark />
        <span className="rounded-[8px] bg-soft px-2.5 py-1 text-[13px] text-brand-ink">{t("admin.title")}</span>
        <nav aria-label={t("admin.nav.label")} className="flex items-center gap-1">
          {navFor(user.role).map((item) => {
            const current = isCurrentNav(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={`${ITEM} ${current ? "bg-soft text-ink" : ""}`}
              >
                {t(item.key)}
              </Link>
            );
          })}
        </nav>
      </div>
      <div role="group" aria-label={t("admin.tools.label")} className="flex flex-wrap items-center gap-2">
        <span className="px-2 text-ink-2">
          {user.name} · {t(`account.role.${user.role}`)}
        </span>
        <a href={`/${locale}`} className={ITEM}>
          {t("admin.portal")}
        </a>
        <a href={`/${locale}/account`} className={ITEM}>
          {t("admin.account")}
        </a>
        <LanguageSwitcher />
        <button type="button" onClick={() => void signOut()} className={ITEM}>
          {t("account.signOut")}
        </button>
      </div>
    </header>
  );
}
