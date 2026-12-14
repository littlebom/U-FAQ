import Link from "next/link";
import { cleanQuery } from "@/features/articles/server";
import { requireStaffPage } from "@/features/auth/server";
import { QuestionStatusChip } from "@/features/questions";
import { deskListQuery, deskTabsFor, listDeskQuestions } from "@/features/questions/server";
import { FOCUS_RING } from "@/shared/components/ui";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { makeT } from "@/shared/lib/i18n/translate";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * The question desk's list: one tab per group this role works on, a search by subject or reference, and in the
 * "to assign" tab a switch to the questions whose email is not confirmed yet (`?tab=&q=&unverified=&page=`).
 */
export default async function AdminQuestionsPage({ searchParams }: Props) {
  const user = await requireStaffPage("/admin/questions");
  const locale = await getCookieLocale();
  const t = makeT(locale);

  // An unreadable query (a hand-typed URL) shows the role's first tab.
  const parsed = deskListQuery.safeParse(cleanQuery(await searchParams));
  const query = parsed.success ? parsed.data : deskListQuery.parse({});
  const { tab: current, data, meta } = await listDeskQuestions(user, query);

  // A link inside the current tab keeps its search and its email filter; `changes` sets the page or flips the filter.
  const href = (changes: { page?: number; unverified?: boolean }) => {
    const params = new URLSearchParams({ tab: current });
    if (query.q) params.set("q", query.q);
    if (current === "open" && (changes.unverified ?? query.unverified)) params.set("unverified", "1");
    if (changes.page && changes.page > 1) params.set("page", String(changes.page));
    return `/admin/questions?${params.toString()}`;
  };
  const when = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  });

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-title font-bold">{t("desk.title")}</h1>

      <nav className="tabs" aria-label={t("desk.tabs.label")}>
        {deskTabsFor(user.role).map((tab) => (
          <Link
            key={tab}
            href={`/admin/questions?tab=${tab}`}
            className={`${tab === current ? "tab on" : "tab"} ${FOCUS_RING}`}
            aria-current={tab === current ? "page" : undefined}
          >
            {t(`desk.tab.${tab}`)}
          </Link>
        ))}
      </nav>

      <div className="dt-tools">
        <form method="get" action="/admin/questions" role="search" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="tab" value={current} />
          {current === "open" && query.unverified ? <input type="hidden" name="unverified" value="1" /> : null}
          <div className="field">
            <label htmlFor="desk-search">{t("desk.search.label")}</label>
            <input id="desk-search" name="q" type="search" defaultValue={query.q ?? ""} placeholder={t("desk.search.placeholder")} className="input" />
          </div>
          <button type="submit" className={`btn-sm ${FOCUS_RING}`}>
            {t("desk.search.submit")}
          </button>
        </form>
        {current === "open" ? (
          // A link, not a toggle button: its text names the list it leads to.
          <Link href={href({ unverified: !query.unverified })} className={`btn-sm self-end ${FOCUS_RING}`}>
            {query.unverified ? t("desk.filter.verified") : t("desk.filter.unverified")}
          </Link>
        ) : null}
      </div>

      <div className="dt-wrap">
        <div className="scroll">
          <table className="dt">
            <thead>
              <tr>
                <th scope="col">{t("desk.col.number")}</th>
                <th scope="col">{t("desk.col.title")}</th>
                <th scope="col">{t("desk.col.category")}</th>
                <th scope="col">{t("desk.col.assignee")}</th>
                <th scope="col">{t("desk.col.since")}</th>
              </tr>
            </thead>
            <tbody>
              {data.length === 0 ? (
                <tr>
                  <td colSpan={5} className="muted">
                    {t("desk.empty")}
                  </td>
                </tr>
              ) : null}
              {data.map((row) => (
                <tr key={row.id}>
                  <td className="nowrap">
                    <Link
                      href={`/admin/questions/${row.id}`}
                      data-testid={`question-row-${row.number}`}
                      className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}
                    >
                      #{row.number}
                    </Link>
                  </td>
                  <td>
                    {row.title}
                    {current === "mine" || row.emailFailed || row.emailStale ? (
                      <span className="mt-1.5 flex flex-wrap gap-1.5">
                        {current === "mine" ? <QuestionStatusChip status={row.status} label={t(`desk.status.${row.status}`)} /> : null}
                        {row.emailFailed ? <span className="st bad">{t("desk.emailFailed")}</span> : null}
                        {row.emailStale ? <span className="st bad">{t("desk.emailStale")}</span> : null}
                      </span>
                    ) : null}
                  </td>
                  <td className={row.categoryName ? undefined : "muted"}>{row.categoryName ?? t("desk.noCategory")}</td>
                  <td className={row.assignedTo ? undefined : "muted"}>{row.assignedTo?.name ?? t("desk.noAssignee")}</td>
                  <td className="muted nowrap">{when.format(new Date(row.since))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {meta.totalPages > 1 ? (
        <nav className="pager" aria-label={t("desk.pager.label")}>
          {meta.page > 1 ? (
            <Link href={href({ page: meta.page - 1 })} className={`btn-sm ${FOCUS_RING}`}>
              {t("desk.pager.prev")}
            </Link>
          ) : null}
          <span className="at">{t("desk.pager.at", { page: meta.page, total: meta.totalPages })}</span>
          {meta.page < meta.totalPages ? (
            <Link href={href({ page: meta.page + 1 })} className={`btn-sm ${FOCUS_RING}`}>
              {t("desk.pager.next")}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}
