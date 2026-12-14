import { makeT } from "@/shared/lib/i18n/translate";
import type { Locale } from "@/shared/lib/i18n/config";
import type { DeskQuestion } from "../../_internal/desk.types";

const CARD = "rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]";

/**
 * The history of a question at the desk, oldest first. A RETURNED event carries the supervisor's note; a CLOSED event
 * carries the reason code in `note`, shown by its name. Every text is rendered as text.
 */
export function QuestionTimeline({ events, locale }: { events: DeskQuestion["events"]; locale: Locale }) {
  const t = makeT(locale);
  const when = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
  return (
    <section className={CARD} aria-labelledby="desk-timeline-title" data-testid="desk-timeline">
      <h2 id="desk-timeline-title" className="text-card font-bold">
        {t("desk.timeline.title")}
      </h2>
      <ol className="mt-4 flex flex-col gap-4">
        {events.map((event) => (
          <li key={event.id} className="border-l-2 border-line pl-3" data-testid={`desk-event-${event.type}`}>
            <p className="text-body font-semibold text-ink">{t(`desk.event.${event.type}`)}</p>
            <p className="text-note text-ink-muted">
              {event.actorName ? `${t("desk.event.by", { name: event.actorName })} · ` : null}
              <time dateTime={event.createdAt}>{when.format(new Date(event.createdAt))}</time>
            </p>
            {event.type === "RETURNED" && event.note ? (
              <p className="mt-1 whitespace-pre-wrap text-body text-ink-2 [overflow-wrap:anywhere]">{event.note}</p>
            ) : null}
            {event.type === "CLOSED" && event.note ? <p className="mt-1 text-body text-ink-2">{t(`desk.close.reason.${event.note}`)}</p> : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
