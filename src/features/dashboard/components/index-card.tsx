import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { wholeNumber } from "../_internal/format";
import type { DashboardData, IndexState } from "../_internal/types";
import { Card, EMPTY } from "./card";
import { RetryFailed } from "./retry-failed";

const ORDER: readonly IndexState[] = ["READY", "PENDING", "FAILED", "NONE"];
/** Liyon's solid tones: each reaches 3:1 on the card in both themes. */
const FILL: Record<IndexState, string> = {
  READY: "bg-[var(--tone-green-solid)]",
  PENDING: "bg-[var(--tone-amber-solid)]",
  FAILED: "bg-[var(--tone-red-solid)]",
  NONE: "bg-[var(--tone-grey-solid)]",
};

/** "ดัชนีค้นหา": the published translations by index state, as a bar and as numbers, and the retry button. */
export function IndexCard({ index, translations, locale }: { index: DashboardData["index"]; translations: DashboardData["translations"]; locale: Locale }) {
  const t = makeT(locale);
  const n = (value: number) => wholeNumber(locale, value);
  const total = ORDER.reduce((sum, state) => sum + index[state], 0);

  return (
    <Card
      id="dash-index"
      title={t("dash.index.title")}
      sub={t("dash.index.sub", { total: n(total), th: n(translations.publishedTh), en: n(translations.publishedEn) })}
    >
      {total === 0 ? (
        <p className={EMPTY} data-testid="dash-index-empty">
          {t("dash.index.empty")}
        </p>
      ) : (
        <>
          <div
            role="img"
            aria-label={t("dash.index.bar", { ready: n(index.READY), pending: n(index.PENDING), failed: n(index.FAILED), none: n(index.NONE) })}
            className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
          >
            {ORDER.filter((state) => index[state] > 0).map((state) => (
              <span key={state} className={`min-w-1.5 basis-0 ${FILL[state]}`} style={{ flexGrow: index[state] }} />
            ))}
          </div>
          <dl className="flex flex-col gap-2">
            {ORDER.map((state) => (
              <div key={state} className="flex items-center justify-between gap-3 text-[14px]">
                <dt className="flex items-center gap-2.5 text-ink">
                  <span aria-hidden className={`size-2.5 shrink-0 rounded-[3px] ${FILL[state]}`} />
                  {t(`dash.index.${state}`)}
                  <span className="text-[11.5px] text-ink-muted">{state}</span>
                </dt>
                <dd className={`font-bold ${state === "FAILED" && index.FAILED > 0 ? "text-[var(--tone-red-ink)]" : "text-ink"}`} data-testid={`dash-index-${state}`}>
                  {n(index[state])}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <RetryFailed failed={index.FAILED} />
    </Card>
  );
}
