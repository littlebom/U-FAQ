"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";
import type { NeedRow } from "../_internal/need-rows";
import type { NeedKind } from "../_internal/types";
import { articlesIn, NEED_KINDS, needsHref, visibleNeeds, type NeedFilter } from "../_internal/view";
import { Card, CARD_LINK, EMPTY } from "./card";

/** Background and text of a kind's pill and chip: Liyon's tone tokens, which have their own dark values. */
const TONE: Record<NeedKind, string> = {
  noEnglish: "bg-[var(--tone-blue-bg)] text-[var(--tone-blue-ink)]",
  aiDraft: "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]",
  indexFailed: "bg-[var(--tone-red-bg)] text-[var(--tone-red-ink)]",
};
const PILL = `inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ${FOCUS_RING}`;
/** The pressed pill: the page's text colour as the background, the card's surface as the text, in both themes. */
const PILL_ON = "bg-ink text-[var(--isl-surface)]";

/**
 * "ต้องดำเนินการ": what staff should look at, with a pill per group. `rows` holds the newest rows of every group and
 * `counts` the real number of articles per group; `total` counts an article once even when it is in two groups (what
 * "see all" lists). `countLabels` holds those numbers formatted for the reader's language on the server. A pill only
 * chooses which rows show, nothing is fetched.
 */
export function NeedsCard({
  rows,
  counts,
  total,
  countLabels,
}: {
  rows: NeedRow[];
  counts: Record<NeedKind, number>;
  total: number;
  countLabels: Record<NeedFilter, string>;
}) {
  const t = useT();
  const [filter, setFilter] = useState<NeedFilter>("all");
  const shown = visibleNeeds(rows, filter);
  // Under "all" an article in two groups has two rows, so the rows shown are counted as articles, like `total`.
  const shownArticles = articlesIn(shown);
  const inGroup = filter === "all" ? total : counts[filter];
  const pills: Array<{ id: NeedFilter; label: string; tone: string }> = [
    { id: "all", label: t("dash.needs.filter.all"), tone: "bg-soft text-ink-2" },
    ...NEED_KINDS.map((kind) => ({ id: kind, label: t(`dash.needs.kind.${kind}`), tone: TONE[kind] })),
  ];

  return (
    <Card
      id="dash-needs"
      title={t("dash.needs.title")}
      count={countLabels.all}
      aside={
        total > 0 ? (
          <Link href={needsHref(filter)} className={CARD_LINK} data-testid="dash-needs-all">
            {t("dash.needs.all")}
          </Link>
        ) : null
      }
    >
      {total === 0 ? (
        <p className={EMPTY} data-testid="dash-needs-empty">
          {t("dash.needs.empty")}
        </p>
      ) : (
        <>
          <div role="group" aria-label={t("dash.needs.filter.label")} className="flex flex-wrap gap-2">
            {pills.map((pill) => (
              <button
                key={pill.id}
                type="button"
                aria-pressed={filter === pill.id}
                onClick={() => setFilter(pill.id)}
                className={`${PILL} ${filter === pill.id ? PILL_ON : pill.tone}`}
                data-testid={`dash-needs-pill-${pill.id}`}
              >
                {pill.label}{" "}
                <span>{countLabels[pill.id]}</span>
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className={EMPTY}>{t("dash.needs.emptyKind")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line border-t border-line">
              {shown.map((row) => (
                <li key={row.key} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4" data-testid="dash-needs-row">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{row.title}</p>
                    <p className="text-[13px] text-ink-muted">{row.detail}</p>
                  </div>
                  <div className="flex shrink-0 items-center justify-between gap-4">
                    <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${TONE[row.kind]}`}>{t(`dash.needs.kind.${row.kind}`)}</span>
                    <Link href={row.href} className={CARD_LINK}>
                      {t(`dash.needs.go.${row.kind}`)}
                      <span className="sr-only">{row.title}</span>
                      <ChevronRight className="size-4" aria-hidden />
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {inGroup > shownArticles ? (
            <p className="text-[13px] text-ink-muted" data-testid="dash-needs-more">
              {t("dash.needs.more", { shown: shownArticles, total: countLabels[filter] })}
            </p>
          ) : null}
        </>
      )}
    </Card>
  );
}
