import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireManagerPage } from "@/features/auth/server";
import { getConversationForStaff, StaffTurn } from "@/features/chat/server";
import { FOCUS_RING } from "@/shared/components/ui";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { makeT } from "@/shared/lib/i18n/translate";

type Props = { params: Promise<{ id: string }> };

/** /admin/chat/<id> (spec 3 §9): one conversation, every turn, read-only, for supervisors and admins. */
export default async function AdminConversationPage({ params }: Props) {
  const { id } = await params;
  await requireManagerPage(`/admin/chat/${id}`);
  const view = await getConversationForStaff(id);
  if (!view) notFound();
  const locale = await getCookieLocale();
  const t = makeT(locale);
  const when = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });

  return (
    <section className="flex flex-col gap-6">
      <Link href="/admin/chat?tab=conversations" className={`inline-flex items-center gap-1.5 self-start text-body font-semibold text-ink-2 hover:text-ink ${FOCUS_RING}`}>
        <ArrowLeft aria-hidden className="size-4" />
        {t("achat.back")}
      </Link>
      <div>
        <h1 className="text-title font-bold">{t("achat.one.title")}</h1>
        <p className="text-body text-ink-2">
          {t("achat.one.meta", { started: when.format(new Date(view.createdAt)), last: when.format(new Date(view.lastMessageAt)), count: view.turns.length })}
        </p>
      </div>
      <ol className="flex max-w-[900px] flex-col gap-3">
        {view.turns.map((turn) => (
          <StaffTurn key={turn.id} turn={turn} locale={locale} conversationLocale={view.locale} when={when.format(new Date(turn.createdAt))} />
        ))}
      </ol>
    </section>
  );
}
