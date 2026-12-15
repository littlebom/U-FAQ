import Link from "next/link";
import { FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import type { ChatOverview } from "../../_internal/types";

/** The dashboard's card surface (its `Card` belongs to the dashboard feature, so the classes are copied, not imported). */
const CARD = "rounded-[16px] border border-line bg-surface shadow-[var(--shadow-float)]";
const TILE = "flex h-full flex-col gap-1 rounded-[12px] border border-line p-4";

/**
 * The "Chatbot" card of the admin home (spec 3 §9), for supervisors and admins: questions today against the budget,
 * the share answered and the number unanswered in the last 7 Bangkok days; that number opens the unanswered list from the
 * week's first day, so it equals the list's total. The page passes it into the dashboard as a slot.
 */
export function ChatOverviewCard({ overview, locale }: { overview: ChatOverview; locale: Locale }) {
  const t = makeT(locale);
  const number = new Intl.NumberFormat(locale === "th" ? "th-TH" : "en-GB", { maximumFractionDigits: 0 });
  const { week } = overview;
  const share = week.total > 0 ? `${Math.round((week.answered / week.total) * 100)}%` : "–";

  return (
    <section aria-labelledby="dash-chat-title" data-testid="dash-chat" className={`${CARD} flex flex-col gap-4 p-5 sm:p-6`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="dash-chat-title" className="text-card font-bold text-ink">
          {t("achat.card.title")}
        </h2>
        {overview.enabled ? null : <span className="st off">{t("achat.card.off")}</span>}
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <li className={TILE}>
          <span className="text-body font-semibold text-ink-2">{t("achat.card.today")}</span>
          <span className="text-section font-bold leading-tight text-ink" data-testid="dash-chat-today">
            {number.format(overview.today)} / {number.format(overview.dailyLimit)}
          </span>
        </li>
        <li>
          <Link href="/admin/chat?tab=conversations" className={`${TILE} hover:bg-soft ${FOCUS_RING}`}>
            <span className="text-body font-semibold text-ink-2">{t("achat.card.answered")}</span>
            <span className="text-section font-bold leading-tight text-ink" data-testid="dash-chat-answered">
              {share}
            </span>
          </Link>
        </li>
        <li>
          <Link href={`/admin/chat?tab=unanswered&from=${week.from}`} className={`${TILE} hover:bg-soft ${FOCUS_RING}`}>
            <span className="text-body font-semibold text-ink-2">{t("achat.card.noAnswer")}</span>
            <span className="text-section font-bold leading-tight text-ink" data-testid="dash-chat-noAnswer">
              {number.format(week.noAnswer)}
            </span>
          </Link>
        </li>
      </ul>
    </section>
  );
}
