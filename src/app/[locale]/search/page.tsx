import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cleanQuery } from "@/features/articles/server";
import { requestClientIp } from "@/features/auth/client-ip";
import { AskEntry } from "@/features/questions/server";
import { checkSearchRateLimit, normalizeQuery, searchArticles, SearchResults, type SearchResult } from "@/features/search/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { SearchBox } from "@/shared/components/search-box";
import { FOCUS_RING } from "@/shared/components/ui";
import { isLocale, type Locale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type View = { kind: "empty" } | { kind: "short" } | { kind: "long" } | { kind: "limited" } | { kind: "results"; result: SearchResult };

const readQuery = async (searchParams: Props["searchParams"]) => cleanQuery(await searchParams).q ?? "";

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const checked = normalizeQuery(await readQuery(searchParams));
  const title = checked.ok ? translate(locale, "search.resultsFor", { query: checked.query }) : translate(locale, "search.title");
  return { title: `${title} | ${siteNameOf(await getSettings(), locale)}`, robots: { index: false, follow: true } };
}

/** Spec §8: the page shares the API's per-IP limit, because every search pays for a query embedding (plan decision 14). */
async function load(locale: Locale, raw: string): Promise<View> {
  if (!raw.trim()) return { kind: "empty" };
  const checked = normalizeQuery(raw);
  if (!checked.ok) return { kind: checked.reason };
  const limit = await checkSearchRateLimit(requestClientIp(await headers()));
  if (!limit.allowed) return { kind: "limited" };
  return { kind: "results", result: await searchArticles({ query: checked.query, locale }) };
}

/** /[locale]/search?q= (spec §9): results with the matching passage, or a message when there is nothing to show. */
export default async function SearchPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = makeT(locale);
  const settings = await getSettings();
  const raw = await readQuery(searchParams);
  const view = await load(locale, raw);

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <div className="page-head">
          <div className="head-row">
            <h1>{view.kind === "results" ? t("search.resultsFor", { query: view.result.query }) : t("search.title")}</h1>
          </div>
          <SearchBox locale={locale} defaultValue={raw} className="mt-5" />
        </div>

        <section className="faq">
          {view.kind === "empty" ? <p className="text-ink-2">{t("search.empty")}</p> : null}
          {view.kind === "short" ? <p className="text-ink-2">{t("search.tooShort")}</p> : null}
          {view.kind === "long" ? <p className="text-ink-2">{t("search.tooLong")}</p> : null}
          {view.kind === "limited" ? (
            <p role="alert" className="font-semibold text-[var(--tone-red-ink)]">
              {t("search.limited")}
            </p>
          ) : null}
          {view.kind === "results" && view.result.hits.length === 0 ? (
            <div className="flex flex-col items-start gap-3">
              <p className="text-ink-2">{t("search.none", { query: view.result.query })}</p>
              <Link href={`/${locale}`} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
                {t("search.browse")}
              </Link>
            </div>
          ) : null}
          {view.kind === "results" && view.result.hits.length > 0 ? (
            <>
              <p className="mb-3 text-body text-ink-2">
                {t(view.result.hits.length === 1 ? "search.countOne" : "search.count", { count: view.result.hits.length })}
              </p>
              <SearchResults locale={locale} hits={view.result.hits} />
            </>
          ) : null}
          {view.kind === "results" ? <AskEntry locale={locale} variant="inline" /> : null}
        </section>
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
