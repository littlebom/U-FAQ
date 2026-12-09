"use client";

import Link from "next/link";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { FOCUS_RING } from "./ui";

/** The Portal's 404 view. A client component: not-found.tsx gets no params, so the language comes from the layout's provider. */
export function NotFoundView() {
  const locale = useLocale();
  const t = useT();
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center gap-3 px-6" data-testid="portal-not-found">
      <h1 className="text-[24px] font-bold">{t("portal.notFound.title")}</h1>
      <p className="text-ink-2">{t("portal.notFound.body")}</p>
      <Link href={`/${locale}`} className={`self-start font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
        {t("portal.back.home")}
      </Link>
    </main>
  );
}
