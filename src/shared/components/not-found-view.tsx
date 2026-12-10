"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { PortalShell } from "./portal-shell";
import { SearchBox } from "./search-box";
import { LINK } from "./ui";

/** The Portal's 404 view. A client component: not-found.tsx gets no params, so the language comes from the layout's provider. */
export function NotFoundView() {
  const locale = useLocale();
  const t = useT();
  return (
    <PortalShell locale={locale}>
      <div className="flex min-h-[55vh] flex-col items-center justify-center text-center" data-testid="portal-not-found">
        <h1 className="text-title font-bold leading-[1.5] text-ink">{t("portal.notFound.title")}</h1>
        <p className="mt-1 text-body text-ink-2">{t("portal.notFound.body")}</p>
        <SearchBox locale={locale} className="mt-6 text-left" />
        <Link href={`/${locale}`} className={`mt-4 inline-flex min-h-11 items-center gap-1.5 text-body ${LINK}`}>
          <ArrowLeft aria-hidden className="size-4" />
          {t("portal.back.home")}
        </Link>
      </div>
    </PortalShell>
  );
}
