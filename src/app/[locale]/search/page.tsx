import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Search, SearchX } from "lucide-react";
import { CategoryPills, cleanQuery, listPublicCategories } from "@/features/articles/server";
import { requestClientIp } from "@/features/auth/client-ip";
import { checkSearchRateLimit, normalizeQuery, searchArticles, SearchResults, type SearchResult } from "@/features/search/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { HelpCard } from "@/shared/components/help-card";
import { PORTAL_COLUMNS, PortalShell } from "@/shared/components/portal-shell";
import { SearchBox } from "@/shared/components/search-box";
import { PORTAL_CARD } from "@/shared/components/ui";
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

  const message = { empty: "search.empty", short: "search.tooShort", long: "search.tooLong", limited: "search.limited" } as const;
  const found = view.kind === "results" && view.result.hits.length > 0;
  const none = view.kind === "results" && !found;
  const categories = none ? await listPublicCategories(locale) : [];

  return (
    <PortalShell locale={locale}>
      <h1 className="text-title font-bold leading-[1.5] text-ink [overflow-wrap:anywhere]">
        {view.kind === "results" ? t("search.resultsFor", { query: view.result.query }) : t("search.title")}
      </h1>
      <SearchBox locale={locale} defaultValue={raw} className="mt-3" />
      {found ? (
        <p className="mt-4 text-note text-ink-muted">
          {t(view.result.hits.length === 1 ? "search.countOne" : "search.count", { count: view.result.hits.length })}
        </p>
      ) : null}

      <div className={`mt-6 ${PORTAL_COLUMNS}`}>
        {found ? (
          <SearchResults locale={locale} hits={view.result.hits} query={view.result.query} />
        ) : (
          <div className={`${PORTAL_CARD} flex flex-col gap-5 p-4 sm:p-6`}>
            <div className="flex items-center gap-3.5">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-soft text-ink">
                {none ? <SearchX className="size-[18px]" /> : <Search className="size-[18px]" />}
              </span>
              <p className="min-w-0 text-body text-ink-2 [overflow-wrap:anywhere]" role={view.kind === "limited" ? "alert" : undefined}>
                {view.kind === "results" ? t("search.none", { query: view.result.query }) : t(message[view.kind])}
              </p>
            </div>
            <CategoryPills locale={locale} categories={categories} />
          </div>
        )}
        <HelpCard locale={locale} contactEmail={settings.contactEmail} />
      </div>
    </PortalShell>
  );
}
