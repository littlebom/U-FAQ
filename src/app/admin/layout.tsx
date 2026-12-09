import type { Metadata } from "next";
import { redirect } from "next/navigation";
import "../globals.css";
import { AdminHeader } from "@/features/auth";
import { authorize, getCurrentUser, STAFF_ROLES } from "@/features/auth/server";
import { ThemeProvider } from "@/shared/components/theme-provider";
import { fontVariables } from "@/shared/lib/fonts";
import { I18nProvider } from "@/shared/lib/i18n/client";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { translate } from "@/shared/lib/i18n/translate";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getCookieLocale();
  return { title: `${translate(locale, "admin.title")} · ${translate(locale, "site.name")}`, robots: { index: false } };
}

/**
 * The root layout of /admin (there is no app/layout.tsx; the Portal's root is [locale]/layout.tsx). The language comes
 * from the NEXT_LOCALE cookie. Access: STAFF and ADMIN (spec §5). This check hides the pages; every /api/v1/admin route
 * checks again with requireRole, which is what protects the data.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const locale = await getCookieLocale();
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/login?callbackURL=${encodeURIComponent("/admin")}`);
  const allowed = authorize(user, STAFF_ROLES).ok;

  return (
    <html lang={locale} data-palette="chula-pink" suppressHydrationWarning>
      <body className={`${fontVariables} min-h-screen bg-bg-light font-sans text-ink antialiased`}>
        <ThemeProvider>
          <I18nProvider locale={locale}>
            {allowed ? (
              <>
                <AdminHeader user={{ name: user.name, role: user.role }} />
                <main className="mx-auto w-full max-w-6xl px-6 py-8">{children}</main>
              </>
            ) : (
              <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-3 px-6" data-testid="admin-forbidden">
                <h1 className="text-[24px] font-bold">{translate(locale, "admin.forbidden.title")}</h1>
                <p className="text-ink-2">{translate(locale, "admin.forbidden.body")}</p>
                <a href={`/${locale}`} className="font-semibold text-brand-ink hover:underline">
                  {translate(locale, "auth.backHome")}
                </a>
              </main>
            )}
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
