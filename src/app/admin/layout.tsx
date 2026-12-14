import type { Metadata } from "next";
import "../globals.css";
import { AdminFrame } from "@/features/auth";
import { authorize, getCurrentUser, STAFF_ROLES } from "@/features/auth/server";
import { countAiDrafts } from "@/features/dashboard/server";
import { countDeskWork } from "@/features/questions/server";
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
 * from the NEXT_LOCALE cookie. This layout decides nothing about access: it draws the frame (top bar and side menu)
 * for staff, and every page calls requireStaffPage() itself (anonymous: login page; not staff: forbidden.tsx with
 * HTTP 403, drawn without the frame). A layout is not rendered again when the person moves between admin pages, so
 * the AI draft count in the menu is as fresh as the last full load or `router.refresh()` (the article form calls it
 * after every save). The same holds for the count of questions waiting for this person on the Questions entry.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const locale = await getCookieLocale();
  const staff = authorize(await getCurrentUser(), STAFF_ROLES);
  const siteName = siteNameOf(await getSettings(), locale);
  const aiDrafts = staff.ok ? await countAiDrafts() : 0;
  const questionCount = staff.ok ? await countDeskWork(staff.user) : 0;

  return (
    <html lang={locale} data-palette="chula-pink" suppressHydrationWarning>
      <body className={`${fontVariables} min-h-screen bg-bg-light font-sans text-ink antialiased`}>
        <ThemeProvider>
          <I18nProvider locale={locale} overrides={{ "site.name": siteName }}>
            {staff.ok ? (
              <AdminFrame user={{ name: staff.user.name, role: staff.user.role }} aiDrafts={aiDrafts} questionCount={questionCount}>
                {children}
              </AdminFrame>
            ) : (
              children
            )}
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
