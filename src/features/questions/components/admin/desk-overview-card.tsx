import Link from "next/link";
import { FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import type { DeskCounts } from "../../_internal/desk.types";
import type { DeskTab } from "../../_internal/visibility";

/** The dashboard's card surface (its `Card` belongs to the dashboard feature, so the classes are copied, not imported). */
const CARD = "rounded-[16px] border border-line bg-surface shadow-[var(--shadow-float)]";

const MANAGER_TABS = ["open", "answering", "review", "mine"] as const satisfies readonly DeskTab[];
const STAFF_TABS = ["mine"] as const satisfies readonly DeskTab[];

/**
 * The "คำถาม" card of the admin home (plan 2D decision 9): the desk's numbers, each a link to its tab. A supervisor or
 * admin sees four, a member of staff only "งานของฉัน". The page passes it into the dashboard as a slot.
 */
export function DeskOverviewCard({ counts, locale }: { counts: DeskCounts; locale: Locale }) {
  const t = makeT(locale);
  const number = new Intl.NumberFormat(locale === "th" ? "th-TH" : "en-GB", { maximumFractionDigits: 0 });
  const tabs = counts.manager ? MANAGER_TABS : STAFF_TABS;

  return (
    <section aria-labelledby="dash-questions-title" data-testid="dash-questions" className={`${CARD} flex flex-col gap-4 p-5 sm:p-6`}>
      <h2 id="dash-questions-title" className="text-card font-bold text-ink">
        {t("desk.card.title")}
      </h2>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {tabs.map((tab) => {
          const label = t(`desk.tab.${tab}`);
          const value = number.format(counts[tab]);
          return (
            <li key={tab}>
              <Link
                href={`/admin/questions?tab=${tab}`}
                aria-label={`${label}: ${value}`}
                className={`flex h-full flex-col gap-1 rounded-[12px] border border-line p-4 hover:bg-soft ${FOCUS_RING}`}
              >
                <span className="text-body font-semibold text-ink-2">{label}</span>
                <span className="text-section font-bold leading-tight text-ink" data-testid={`dash-questions-${tab}`}>
                  {value}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
