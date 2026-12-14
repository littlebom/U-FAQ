import Link from "next/link";
import { FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import type { MyQuestionRow } from "../../_internal/account.service";
import { TONE } from "./asker-question-view";

/** The table of "คำถามของฉัน" (plan 2D): reference, subject (a link to the question's page), status, when it was sent. */
export function MyQuestionsList({ rows, locale }: { rows: MyQuestionRow[]; locale: Locale }) {
  const t = makeT(locale);
  const date = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  });

  return (
    <div className="dt-wrap" data-testid="myq-list">
      <div className="scroll">
        <table className="dt">
          <thead>
            <tr>
              <th scope="col">{t("myq.col.number")}</th>
              <th scope="col">{t("myq.col.title")}</th>
              <th scope="col">{t("myq.col.status")}</th>
              <th scope="col">{t("myq.col.asked")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="nowrap">#{row.number}</td>
                <td className="min-w-[14rem]">
                  <Link
                    href={`/${locale}/account/questions/${row.id}`}
                    lang={row.locale}
                    data-testid={`myq-row-${row.number}`}
                    className={`font-semibold text-brand-ink [overflow-wrap:break-word] hover:underline ${FOCUS_RING}`}
                  >
                    {row.title}
                  </Link>
                </td>
                <td className="nowrap">
                  <span className={TONE[row.status]}>{t(`qtrack.status.${row.status}`)}</span>
                </td>
                <td className="muted nowrap">{date.format(new Date(row.createdAt))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
