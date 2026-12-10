import type { Metadata } from "next";
import "../globals.css";
import { AdminHeader } from "@/features/auth";
import { authorize, getCurrentUser, STAFF_ROLES } from "@/features/auth/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { ThemeProvider } from "@/shared/components/theme-provider";
import { fontVariables } from "@/shared/lib/fonts";
import { I18nProvider } from "@/shared/lib/i18n/client";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { translate } from "@/shared/lib/i18n/translate";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getCookieLocale();
  return { title: `${translate(locale, "admin.title")} · ${siteNameOf(await getSettings(), locale)}`, robots: { index: false } };
}

/**
 * The root layout of /admin (there is no app/layout.tsx; the Portal's root is [locale]/layout.tsx). The language comes
 * from the NEXT_LOCALE cookie. This layout decides nothing about access: it shows the header to staff, and every page
 * calls requireStaffPage() itself (anonymous: login page; not staff: forbidden.tsx with HTTP 403).
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const locale = await getCookieLocale();
  const staff = authorize(await getCurrentUser(), STAFF_ROLES);
  const siteName = siteNameOf(await getSettings(), locale);

  return (
    <html lang={locale} data-palette="chula-pink" suppressHydrationWarning>
      <body className={`${fontVariables} min-h-screen bg-bg-light font-sans text-ink antialiased`}>
        <ThemeProvider>
          <I18nProvider locale={locale} overrides={{ "site.name": siteName }}>
            {staff.ok ? (
              <>
                <AdminHeader user={{ name: staff.user.name, role: staff.user.role }} />
                <main className="mx-auto w-full max-w-6xl px-6 py-8">{children}</main>
              </>
            ) : (
              children
            )}
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
