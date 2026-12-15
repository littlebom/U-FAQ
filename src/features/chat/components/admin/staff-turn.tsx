import Link from "next/link";
import { FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import type { StaffTurnView } from "../../_internal/types";

/** Liyon's status chips (.st), as the question desk uses them: green, amber, red. */
const OUTCOME_TONE: Record<StaffTurnView["outcome"], string> = { ANSWERED: "st ok", NO_ANSWER: "st warn", ERROR: "st bad" };
const FEEDBACK_TONE: Record<NonNullable<StaffTurnView["feedback"]>, string> = { UP: "st off", DOWN: "st bad" };

/**
 * One question of a conversation as a supervisor reads it (spec 3 §9): the person's words, what was searched, the
 * outcome, the answer as plain text, the cited articles and the mark. Read-only. Everything here is text a visitor or
 * the model wrote: it is never rendered as HTML. `locale` is the page's language (labels, chips); `conversationLocale`
 * marks what the person and the model wrote.
 */
export function StaffTurn({ turn, locale, conversationLocale, when }: { turn: StaffTurnView; locale: Locale; conversationLocale: Locale; when: string }) {
  const t = makeT(locale);
  return (
    <li className="flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-4" data-testid={`achat-turn-${turn.id}`}>
      <div className="flex flex-wrap items-center gap-2 text-note text-ink-muted">
        <span className={OUTCOME_TONE[turn.outcome]}>{t(`achat.outcome.${turn.outcome}`)}</span>
        {turn.feedback ? <span className={FEEDBACK_TONE[turn.feedback]}>{t(`achat.feedback.${turn.feedback}`)}</span> : null}
        <span>{when}</span>
      </div>
      <dl className="flex flex-col gap-2 text-body">
        <div>
          <dt className="text-note font-semibold text-ink-muted">{t("achat.turn.question")}</dt>
          <dd lang={conversationLocale} className="whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
            {turn.question}
          </dd>
        </div>
        {turn.standaloneQuery && turn.standaloneQuery !== turn.question ? (
          <div>
            <dt className="text-note font-semibold text-ink-muted">{t("achat.turn.searched")}</dt>
            <dd lang={conversationLocale} className="text-ink-2 [overflow-wrap:anywhere]">
              {turn.standaloneQuery}
            </dd>
          </div>
        ) : null}
        {turn.answer ? (
          <div>
            <dt className="text-note font-semibold text-ink-muted">{t("achat.turn.answer")}</dt>
            <dd lang={conversationLocale} className="whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
              {turn.answer}
            </dd>
          </div>
        ) : null}
        {turn.sources.length > 0 ? (
          <div>
            <dt className="text-note font-semibold text-ink-muted">{t("achat.turn.sources")}</dt>
            <dd>
              <ul className="flex flex-col gap-0.5">
                {turn.sources.map((source, index) => (
                  <li key={index}>
                    {source.url ? (
                      <Link href={source.url} lang={conversationLocale} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
                        {source.title}
                      </Link>
                    ) : (
                      <span className="text-ink-muted">
                        <span lang={conversationLocale}>{source.title}</span> {t("achat.turn.source.gone")}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ) : null}
      </dl>
    </li>
  );
}
