import type { Metadata } from "next";
import { Inter, Sarabun } from "next/font/google";
import { notFound } from "next/navigation";
import "../globals.css";
import { LOCALES, isLocale } from "@/shared/lib/i18n/config";
import { I18nProvider } from "@/shared/lib/i18n/client";
import { translate } from "@/shared/lib/i18n/translate";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const sarabun = Sarabun({
  variable: "--font-sarabun",
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

// Only /th and /en exist under this segment: any other first segment is a 404 without rendering this layout.
export const dynamicParams = false;

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: translate(locale, "site.name"), description: translate(locale, "site.tagline") };
}

/** The root layout of the Portal: there is no src/app/layout.tsx, so `<html lang>` can follow the URL. */
export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  return (
    <html lang={locale}>
      <body className={`${inter.variable} ${sarabun.variable} font-sans antialiased`}>
        <I18nProvider locale={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
