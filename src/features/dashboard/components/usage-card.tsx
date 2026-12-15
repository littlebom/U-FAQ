import type { AiFeatureName } from "@/shared/lib/ai/metered";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { compactNumber, dayRange, shortDay, wholeNumber } from "../_internal/format";
import type { DashboardData } from "../_internal/types";
import { axisLabelIndexes, busiestDay, dayCalls, usageBars, USAGE_FEATURES } from "../_internal/usage-chart";
import { Card, EMPTY } from "./card";

/** The drawing's own units; the SVG stretches to the card's width. */
const BOX = { width: 940, height: 150, gap: 6 };
/** Set for both themes in src/shared/styles/chula-pink.css; each reaches 3:1 on the card (chula-pink.test.ts). */
const COLOR: Record<AiFeatureName, string> = {
  EMBED_DOCUMENT: "var(--chart-index)",
  EMBED_QUERY: "var(--chart-search)",
  TRANSLATE: "var(--chart-translate)",
  CHAT: "var(--chart-chat)",
};

/**
 * "การใช้ AI 30 วันล่าสุด": calls per Bangkok day, stacked by feature, drawn as plain SVG. The drawing is hidden from
 * screen readers; the sentence under it and the table say the same in words and numbers.
 */
export function UsageCard({ usage, locale }: { usage: DashboardData["usage"]; locale: Locale }) {
  const t = makeT(locale);
  const n = (value: number) => wholeNumber(locale, value);
  const { days, totals } = usage;
  const { bars } = usageBars(days, BOX);
  const labelled = axisLabelIndexes(days.length);
  const busiest = busiestDay(days);
  const feature = (name: AiFeatureName) => t(`dash.usage.feature.${name}`);

  return (
    <Card
      id="dash-usage"
      title={t("dash.usage.title")}
      sub={dayRange(locale, days[0].day, days[days.length - 1].day)}
      aside={
        <dl className="flex gap-6 text-right">
          <div className="flex flex-col-reverse">
            <dt className="text-tag text-ink-muted">{t("dash.usage.calls")}</dt>
            <dd className="text-section font-bold leading-tight text-ink" data-testid="dash-usage-calls">
              {n(totals.allCalls)}
            </dd>
          </div>
          <div className="flex flex-col-reverse">
            <dt className="text-tag text-ink-muted">{t("dash.usage.tokens")}</dt>
            <dd className="text-section font-bold leading-tight text-ink" data-testid="dash-usage-tokens">
              {compactNumber(locale, totals.allTokens)}
            </dd>
          </div>
        </dl>
      }
    >
      {busiest === null ? (
        <p className={EMPTY} data-testid="dash-usage-empty">
          {t("dash.usage.empty")}
        </p>
      ) : (
        <>
          <figure className="flex flex-col gap-2">
            <svg viewBox={`0 0 ${BOX.width} ${BOX.height}`} preserveAspectRatio="none" className="h-[160px] w-full" aria-hidden="true" focusable="false" data-testid="dash-usage-chart">
              {[0.25, 0.5, 0.75].map((line) => (
                <line key={line} x1={0} x2={BOX.width} y1={BOX.height * line} y2={BOX.height * line} stroke="var(--isl-line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              ))}
              {bars.flatMap((bar) =>
                bar.segments.map((segment) => (
                  <rect
                    key={`${bar.day}-${segment.feature}`}
                    x={bar.x}
                    y={segment.y}
                    width={bar.width}
                    height={segment.height}
                    fill={COLOR[segment.feature]}
                    stroke="var(--isl-surface)"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  >
                    <title>{t("dash.usage.bar", { day: shortDay(locale, bar.day), label: feature(segment.feature), calls: n(segment.calls) })}</title>
                  </rect>
                )),
              )}
            </svg>
            <div aria-hidden className="relative h-4 text-tag text-ink-muted">
              {labelled.map((index, position) => {
                const first = position === 0;
                const last = position === labelled.length - 1;
                const centre = ((bars[index].x + bars[index].width / 2) / BOX.width) * 100;
                return (
                  <span
                    key={index}
                    className="absolute top-0 whitespace-nowrap"
                    style={first ? { left: 0 } : last ? { right: 0 } : { left: `${centre}%`, transform: "translateX(-50%)" }}
                  >
                    {shortDay(locale, days[index].day)}
                  </span>
                );
              })}
            </div>
            <figcaption className="text-note text-ink-2" data-testid="dash-usage-summary">
              {t("dash.usage.summary", {
                calls: n(totals.allCalls),
                tokens: compactNumber(locale, totals.allTokens),
                day: shortDay(locale, busiest.day),
                max: n(dayCalls(busiest)),
              })}
            </figcaption>
          </figure>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-note text-ink-2">
            {USAGE_FEATURES.map((name) => (
              <li key={name} className="flex items-center gap-2" data-testid={`dash-usage-legend-${name}`}>
                <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: COLOR[name] }} />
                {totals.tokens[name] > 0
                  ? t("dash.usage.legendTokens", { label: feature(name), calls: n(totals.calls[name]), tokens: compactNumber(locale, totals.tokens[name]) })
                  : t("dash.usage.legend", { label: feature(name), calls: n(totals.calls[name]) })}
              </li>
            ))}
          </ul>
          <p className="text-tag text-ink-muted">{t("dash.usage.tokensNote")}</p>
          <details data-testid="dash-usage-table">
            <summary className="cursor-pointer text-body font-semibold text-brand-ink">{t("dash.usage.table")}</summary>
            <div className="dt-wrap mt-3">
              <div className="scroll">
                <table className="dt">
                  <caption className="sr-only">{t("dash.usage.title")}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t("dash.usage.col.day")}</th>
                      {USAGE_FEATURES.map((name) => (
                        <th key={name} scope="col">
                          {feature(name)}
                        </th>
                      ))}
                      <th scope="col">{t("dash.usage.col.total")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {days.map((day) => (
                      <tr key={day.day}>
                        <th scope="row" className="nowrap">
                          {shortDay(locale, day.day)}
                        </th>
                        {USAGE_FEATURES.map((name) => (
                          <td key={name}>{n(day.calls[name])}</td>
                        ))}
                        <td>{n(dayCalls(day))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </details>
        </>
      )}
    </Card>
  );
}
