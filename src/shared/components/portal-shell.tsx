import type { ReactNode } from "react";
import type { Locale } from "@/shared/lib/i18n/config";
import { PortalFooter } from "./portal-footer";
import { PortalHeader } from "./portal-header";

/** The frame of every Portal page: the header, the content at the Portal's width, and the closing strip. */
export function PortalShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--isl-page)]">
      <PortalHeader locale={locale} />
      <main className="mx-auto w-[calc(100%-32px)] max-w-[1296px] flex-1 pb-10 pt-8 lg:w-[calc(100%-96px)] lg:pt-11">{children}</main>
      <PortalFooter locale={locale} />
    </div>
  );
}

/** Two columns on a wide screen, the main one first; one column on a phone. */
export const PORTAL_COLUMNS = "grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_407px] lg:gap-6";
