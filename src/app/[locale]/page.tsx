import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale, type Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

export default async function PortalHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const t = makeT(locale);
  const other: Locale = locale === "th" ? "en" : "th";

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-3xl font-semibold">{t("site.name")}</h1>
      <p className="mt-2 text-neutral-600">{t("site.tagline")}</p>
      <Link href={`/${other}`} hrefLang={other} className="mt-6 inline-block underline">
        {t(`lang.${other}`)}
      </Link>
    </main>
  );
}
