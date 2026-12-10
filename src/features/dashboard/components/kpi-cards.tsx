import { Eye, FilePen, FileText, Folder, Globe, Sparkles, type LucideIcon } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { averagePerCategory, compactNumber, wholeNumber } from "../_internal/format";
import type { DashboardData } from "../_internal/types";
import { CARD } from "./card";

interface Kpi {
  id: string;
  icon: LucideIcon;
  label: string;
  value: string;
  sub: string;
}

/** The six figures at the top of the admin home: a description list, one term and its number per card. */
export function KpiCards({ data, locale }: { data: DashboardData; locale: Locale }) {
  const t = makeT(locale);
  const n = (value: number) => wholeNumber(locale, value);
  // Every article over the categories in use (plan 1G decision 3); no answer when none is active.
  const average = averagePerCategory(locale, data.articles.total, data.categories.active);

  const cards: Kpi[] = [
    {
      id: "articles",
      icon: FileText,
      label: t("dash.kpi.articles"),
      value: n(data.articles.total),
      sub: t("dash.kpi.articles.sub", { published: n(data.articles.published), draft: n(data.articles.draft) }),
    },
    {
      id: "published",
      icon: Globe,
      label: t("dash.kpi.published"),
      value: n(data.articles.published),
      sub: t("dash.kpi.published.sub", { th: n(data.translations.publishedTh), en: n(data.translations.publishedEn) }),
    },
    { id: "drafts", icon: FilePen, label: t("dash.kpi.drafts"), value: n(data.articles.draft), sub: t("dash.kpi.drafts.sub") },
    { id: "aiDrafts", icon: Sparkles, label: t("dash.kpi.aiDrafts"), value: n(data.translations.aiDrafts), sub: t("dash.kpi.aiDrafts.sub") },
    {
      id: "categories",
      icon: Folder,
      label: t("dash.kpi.categories"),
      value: n(data.categories.total),
      sub: average === null ? t("dash.kpi.categories.none") : t("dash.kpi.categories.sub", { n: average }),
    },
    { id: "views", icon: Eye, label: t("dash.kpi.views"), value: compactNumber(locale, data.articles.views), sub: t("dash.kpi.views.sub") },
  ];

  return (
    <section aria-label={t("dash.kpi.label")}>
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {cards.map((card) => (
          <div key={card.id} className={`${CARD} flex flex-col gap-2 p-4 sm:p-5`} data-testid={`dash-kpi-${card.id}`}>
            <dt className="flex items-center gap-2.5 text-[13.5px] font-semibold text-ink-2">
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-[var(--rose)] text-brand-ink">
                <card.icon className="size-4" />
              </span>
              {card.label}
            </dt>
            <dd className="flex flex-col gap-1">
              <span className="text-[30px] font-bold leading-tight text-ink" data-testid={`dash-kpi-${card.id}-value`}>
                {card.value}
              </span>
              <span className="text-[12.5px] text-ink-muted">{card.sub}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
