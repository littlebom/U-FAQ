import Link from "next/link";
import { redirect } from "next/navigation";
import { cleanQuery } from "@/features/articles/server";
import { requireManagerPage } from "@/features/auth/server";
import { CHAT_FLAGS, conversationsQuery, listConversations, listUnanswered, pageBeyondLast, unansweredQuery, type ChatFlag } from "@/features/chat/server";
import { FOCUS_RING } from "@/shared/components/ui";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { makeT } from "@/shared/lib/i18n/translate";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const TABS = ["unanswered", "conversations"] as const;
type Tab = (typeof TABS)[number];
/** Liyon's status chips (.st): a 👎 and an error in red, an unanswered question in amber. */
const FLAG_TONE: Record<ChatFlag, string> = { down: "st bad", noAnswer: "st warn", error: "st bad" };

/**
 * /admin/chat (spec 3 §9), for supervisors and admins: the questions the chatbot found nothing for, and every
 * conversation. `?tab=unanswered&from=&to=&page=` or `?tab=conversations&flag=&page=`. Read-only; no owner anywhere.
 */
export default async function AdminChatPage({ searchParams }: Props) {
  await requireManagerPage("/admin/chat");
  const locale = await getCookieLocale();
  const t = makeT(locale);
  const raw = cleanQuery(await searchParams);
  const tab: Tab = raw.tab === "conversations" ? "conversations" : "unanswered";
  const when = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
  const LINK = `font-semibold text-brand-ink [overflow-wrap:anywhere] hover:underline ${FOCUS_RING}`;

  // Both queries ignore what they cannot read: a hand-typed URL shows the first page without that filter.
  const unanswered = tab === "unanswered" ? unansweredQuery.parse(raw) : null;
  const conversations = tab === "conversations" ? conversationsQuery.parse(raw) : null;
  const report = unanswered ? await listUnanswered(unanswered) : null;
  const list = conversations ? await listConversations(conversations) : null;
  const meta = (report ?? list)!.meta;

  // A link inside the current tab keeps its filter; `changes` sets the page.
  const href = (changes: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams({ tab });
    const current: Record<string, string | number | undefined> = unanswered ? { from: unanswered.from, to: unanswered.to } : { flag: conversations?.flag };
    for (const [key, value] of Object.entries({ ...current, ...changes })) if (value !== undefined && value !== "" && !(key === "page" && value === 1)) params.set(key, String(value));
    return `/admin/chat?${params.toString()}`;
  };
  // A page beyond the last (a hand-typed URL, or rows gone since): the last page that exists, with the tab and its filters.
  const target = pageBeyondLast(meta);
  if (target !== null) redirect(href({ page: target }));

  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-title font-bold">{t("achat.title")}</h1>
        <p className="text-body text-ink-2">{t("achat.sub")}</p>
      </div>

      <nav className="tabs" aria-label={t("achat.tabs.label")}>
        {TABS.map((name) => (
          <Link key={name} href={`/admin/chat?tab=${name}`} className={`${name === tab ? "tab on" : "tab"} ${FOCUS_RING}`} aria-current={name === tab ? "page" : undefined}>
            {t(`achat.tab.${name}`)}
          </Link>
        ))}
      </nav>

      {unanswered && report ? (
        <>
          <div className="dt-tools">
            <form method="get" action="/admin/chat" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="tab" value="unanswered" />
              <div className="field">
                <label htmlFor="achat-from">{t("achat.filter.from")}</label>
                <input id="achat-from" type="date" name="from" defaultValue={unanswered.from ?? ""} className="input" />
              </div>
              <div className="field">
                <label htmlFor="achat-to">{t("achat.filter.to")}</label>
                <input id="achat-to" type="date" name="to" defaultValue={unanswered.to ?? ""} className="input" />
              </div>
              <button type="submit" className={`btn-sm ${FOCUS_RING}`}>
                {t("achat.filter.apply")}
              </button>
              {unanswered.from || unanswered.to ? (
                <Link href="/admin/chat?tab=unanswered" className={`self-center ${LINK}`}>
                  {t("achat.filter.clear")}
                </Link>
              ) : null}
            </form>
          </div>
          {report.data.length === 0 ? (
            <p className="text-body text-ink-2" data-testid="achat-none">
              {t("achat.none.unanswered")}
            </p>
          ) : (
            <div className="dt-wrap" data-testid="achat-unanswered">
              <div className="scroll">
                <table className="dt">
                  <thead>
                    <tr>
                      <th scope="col">{t("achat.col.query")}</th>
                      <th scope="col">{t("achat.col.locale")}</th>
                      <th scope="col">{t("achat.col.when")}</th>
                      <th scope="col">{t("achat.col.actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.data.map((row) => {
                      const blank = row.query.trim() === "";
                      const query = blank ? t("achat.empty") : row.query;
                      return (
                        <tr key={row.turnId}>
                          {/* The conversation's language only on what the visitor wrote, never on the page's own placeholder. */}
                          <td className="min-w-[16rem] [overflow-wrap:break-word]" lang={blank ? undefined : row.locale}>
                            {query}
                          </td>
                          <td className="nowrap">{t(`achat.locale.${row.locale}`)}</td>
                          <td className="muted nowrap">{when.format(new Date(row.createdAt))}</td>
                          <td className="nowrap">
                            <span className="flex flex-wrap gap-3">
                              <Link href={`/admin/chat/${row.conversationId}`} className={LINK} aria-label={t("achat.open.of", { query })}>
                                {t("achat.open")}
                              </Link>
                              <Link href={`/admin/articles/new?fromChat=${row.turnId}`} className={LINK} aria-label={t("achat.write.of", { query })}>
                                {t("achat.write")}
                              </Link>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : null}

      {conversations && list ? (
        <>
          {/* The flag filter uses the tab look: Liyon's .chip has no "selected" state. */}
          <nav className="tabs" aria-label={t("achat.flags.label")}>
            <Link href="/admin/chat?tab=conversations" className={`${conversations.flag ? "tab" : "tab on"} ${FOCUS_RING}`} aria-current={conversations.flag ? undefined : "page"}>
              {t("achat.flag.all")}
            </Link>
            {CHAT_FLAGS.map((flag) => (
              <Link key={flag} href={`/admin/chat?tab=conversations&flag=${flag}`} className={`${conversations.flag === flag ? "tab on" : "tab"} ${FOCUS_RING}`} aria-current={conversations.flag === flag ? "page" : undefined}>
                {t(`achat.flag.${flag}`)}
              </Link>
            ))}
          </nav>
          {list.data.length === 0 ? (
            <p className="text-body text-ink-2" data-testid="achat-none">
              {t("achat.none.conversations")}
            </p>
          ) : (
            <div className="dt-wrap" data-testid="achat-conversations">
              <div className="scroll">
                <table className="dt">
                  <thead>
                    <tr>
                      <th scope="col">{t("achat.col.first")}</th>
                      <th scope="col">{t("achat.col.turns")}</th>
                      <th scope="col">{t("achat.col.locale")}</th>
                      <th scope="col">{t("achat.col.last")}</th>
                      <th scope="col">{t("achat.col.flags")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.data.map((row) => (
                      <tr key={row.id}>
                        <td className="min-w-[16rem]">
                          <Link href={`/admin/chat/${row.id}`} className={LINK} lang={row.title.trim() === "" ? undefined : row.locale}>
                            {row.title.trim() === "" ? t("achat.empty") : row.title}
                          </Link>
                        </td>
                        <td className="nowrap">{row.turns}</td>
                        <td className="nowrap">{t(`achat.locale.${row.locale}`)}</td>
                        <td className="muted nowrap">{when.format(new Date(row.lastMessageAt))}</td>
                        <td>
                          <span className="flex flex-wrap gap-1.5">
                            {CHAT_FLAGS.filter((flag) => row.flags[flag]).map((flag) => (
                              <span key={flag} className={FLAG_TONE[flag]}>
                                {t(`achat.flag.${flag}`)}
                              </span>
                            ))}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : null}

      {meta.totalPages > 1 ? (
        <nav className="pager" aria-label={t("achat.pager.label")}>
          {meta.page > 1 ? (
            <Link href={href({ page: meta.page - 1 })} className={`btn-sm ${FOCUS_RING}`}>
              {t("achat.pager.prev")}
            </Link>
          ) : null}
          <span className="at">{t("achat.pager.at", { page: meta.page, total: meta.totalPages })}</span>
          {meta.page < meta.totalPages ? (
            <Link href={href({ page: meta.page + 1 })} className={`btn-sm ${FOCUS_RING}`}>
              {t("achat.pager.next")}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}
