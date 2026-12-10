import Link from "next/link";
import { IndexChip, ReindexButton, StatusChip } from "@/features/articles";
import { ARTICLE_NEEDS, articleListQuery, cleanQuery, listArticles, listCategories } from "@/features/articles/server";
import { requireStaffPage } from "@/features/auth/server";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { makeT } from "@/shared/lib/i18n/translate";

const INDEX_STATUSES = ["PENDING", "READY", "FAILED", "NONE"] as const;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The article list: filters in the URL (`?status=&type=&categoryId=&indexStatus=&needs=&page=`), newest change first. */
export default async function AdminArticlesPage({ searchParams }: Props) {
  await requireStaffPage("/admin/articles");
  const locale = await getCookieLocale();
  const t = makeT(locale);

  // An unreadable filter (a hand-typed URL) shows the unfiltered list.
  const parsed = articleListQuery.safeParse(cleanQuery(await searchParams));
  const query = parsed.success ? parsed.data : articleListQuery.parse({});
  const [{ data, meta }, categories] = await Promise.all([listArticles(query), listCategories()]);

  const pageHref = (page: number) => {
    const params = new URLSearchParams();
    if (query.status) params.set("status", query.status);
    if (query.type) params.set("type", query.type);
    if (query.categoryId) params.set("categoryId", query.categoryId);
    if (query.indexStatus) params.set("indexStatus", query.indexStatus);
    if (query.needs) params.set("needs", query.needs);
    params.set("page", String(page));
    return `/admin/articles?${params.toString()}`;
  };
  const when = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  });

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-bold">{t("art.title")}</h1>
        <Link href="/admin/articles/new" className={BTN_PRIMARY}>
          {t("art.new")}
        </Link>
      </div>

      <form method="get" action="/admin/articles" aria-label={t("art.filter.label")} className="dt-tools">
        <div className="field">
          <label htmlFor="filter-status">{t("art.filter.status")}</label>
          <select id="filter-status" name="status" defaultValue={query.status ?? ""} className="select">
            <option value="">{t("art.filter.all")}</option>
            <option value="DRAFT">{t("art.status.DRAFT")}</option>
            <option value="PUBLISHED">{t("art.status.PUBLISHED")}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-type">{t("art.filter.type")}</label>
          <select id="filter-type" name="type" defaultValue={query.type ?? ""} className="select">
            <option value="">{t("art.filter.all")}</option>
            <option value="FAQ">{t("art.type.FAQ")}</option>
            <option value="GUIDE">{t("art.type.GUIDE")}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-category">{t("art.filter.category")}</label>
          <select id="filter-category" name="categoryId" defaultValue={query.categoryId ?? ""} className="select">
            <option value="">{t("art.filter.all")}</option>
            <option value="none">{t("art.noCategory")}</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.th.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-index">{t("art.filter.index")}</label>
          <select id="filter-index" name="indexStatus" defaultValue={query.indexStatus ?? ""} className="select">
            <option value="">{t("art.filter.all")}</option>
            {INDEX_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`art.index.${status}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-needs">{t("art.filter.needs")}</label>
          <select id="filter-needs" name="needs" defaultValue={query.needs ?? ""} className="select">
            <option value="">{t("art.filter.all")}</option>
            {ARTICLE_NEEDS.map((need) => (
              <option key={need} value={need}>
                {t(`art.needs.${need}`)}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={`btn-sm self-end ${FOCUS_RING}`}>
          {t("art.filter.apply")}
        </button>
      </form>

      <div className="dt-wrap">
        <div className="scroll">
          <table className="dt">
            <thead>
              <tr>
                <th scope="col">{t("art.col.title")}</th>
                <th scope="col">{t("art.col.type")}</th>
                <th scope="col">{t("art.col.category")}</th>
                <th scope="col">{t("art.col.th")}</th>
                <th scope="col">{t("art.col.en")}</th>
                <th scope="col">{t("art.col.index")}</th>
                <th scope="col">{t("art.col.updated")}</th>
              </tr>
            </thead>
            <tbody>
              {data.length === 0 ? (
                <tr>
                  <td colSpan={7} className="muted">
                    {t("art.empty")}
                  </td>
                </tr>
              ) : null}
              {data.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link href={`/admin/articles/${row.id}`} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
                      {row.th.title}
                    </Link>
                    {row.en ? (
                      <>
                        <br />
                        <span className="muted" lang="en">
                          {row.en.title}
                        </span>
                      </>
                    ) : null}
                  </td>
                  <td>{t(`art.type.${row.type}`)}</td>
                  <td className={row.category ? undefined : "muted"}>{row.category?.name ?? t("art.noCategory")}</td>
                  <td>
                    <StatusChip status={row.th.status} label={t(`art.status.${row.th.status}`)} />
                  </td>
                  <td>{row.en ? <StatusChip status={row.en.status} label={t(`art.status.${row.en.status}`)} /> : <span className="muted">—</span>}</td>
                  <td>
                    <div className="flex flex-col items-start gap-1.5">
                      <IndexChip
                        status={row.th.indexStatus}
                        label={`${t("art.col.th")} · ${t(`art.index.${row.th.indexStatus}`)}`}
                        testId={`index-${row.id}-th`}
                      />
                      {row.en ? (
                        <IndexChip
                          status={row.en.indexStatus}
                          label={`${t("art.col.en")} · ${t(`art.index.${row.en.indexStatus}`)}`}
                          testId={`index-${row.id}-en`}
                        />
                      ) : null}
                      <ReindexButton articleId={row.id} title={row.th.title} disabled={row.th.status !== "PUBLISHED"} />
                    </div>
                  </td>
                  <td className="muted nowrap">{when.format(new Date(row.updatedAt))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {meta.totalPages > 1 ? (
        <nav className="pager" aria-label={t("art.pager.label")}>
          {meta.page > 1 ? (
            <Link href={pageHref(meta.page - 1)} className={`btn-sm ${FOCUS_RING}`}>
              {t("art.pager.prev")}
            </Link>
          ) : null}
          <span className="at">{t("art.pager.at", { page: meta.page, total: meta.totalPages })}</span>
          {meta.page < meta.totalPages ? (
            <Link href={pageHref(meta.page + 1)} className={`btn-sm ${FOCUS_RING}`}>
              {t("art.pager.next")}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}
