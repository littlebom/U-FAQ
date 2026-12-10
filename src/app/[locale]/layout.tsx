import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import "../globals.css";
import { LOCALES, isLocale } from "@/shared/lib/i18n/config";
import { I18nProvider } from "@/shared/lib/i18n/client";
import { translate } from "@/shared/lib/i18n/translate";
import { fontVariables } from "@/shared/lib/fonts";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { ThemeProvider } from "@/shared/components/theme-provider";

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

// Only /th and /en exist under this segment: any other first segment is a 404 without rendering this layout.
export const dynamicParams = false;

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    ...(process.env.APP_URL ? { metadataBase: new URL(process.env.APP_URL) } : {}),
    title: siteNameOf(await getSettings(), locale),
    description: translate(locale, "site.tagline"),
  };
}

/** The root layout of the Portal: there is no src/app/layout.tsx, so `<html lang>` can follow the URL. */
export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  // The site name comes from the settings table: render at request time, never at build time.
  await connection();
  const siteName = siteNameOf(await getSettings(), locale);

  return (
    <html lang={locale} data-palette="chula-pink" data-portal suppressHydrationWarning>
      <body className={`${fontVariables} font-sans antialiased`}>
        <ThemeProvider>
          <I18nProvider locale={locale} overrides={{ "site.name": siteName }}>
            {children}
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
