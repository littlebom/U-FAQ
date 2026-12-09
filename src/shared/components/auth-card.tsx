"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { BrandMark } from "./brand-mark";
import { LanguageSwitcher } from "./language-switcher";

/** The centred card of the login and account pages, on Liyon's `.auth.auth-solo` page background. */
export function AuthCard({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  const t = useT();
  const locale = useLocale();
  return (
    <div className="auth auth-solo">
      <section className="flex w-full max-w-[480px] flex-col gap-6 rounded-[16px] bg-surface px-6 pb-7 pt-7 text-ink shadow-[var(--shadow-float)] sm:px-9">
        <header className="flex items-center justify-between gap-3">
          <BrandMark />
          <LanguageSwitcher />
        </header>
        <div className="flex flex-col gap-1">
          <h1 className="text-[26px] font-bold">{title}</h1>
          {sub ? <p className="text-[14.5px] text-ink-muted">{sub}</p> : null}
        </div>
        {children}
        <footer className="text-[13.5px]">
          <Link href={`/${locale}`} className="font-semibold text-brand-ink hover:underline">
            {t("auth.backHome")}
          </Link>
        </footer>
      </section>
    </div>
  );
}
