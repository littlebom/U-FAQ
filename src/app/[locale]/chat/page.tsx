import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ChatThread } from "@/features/chat";
import { getChatSettings, getQuestionSettings, getSettings, siteNameOf } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: `${translate(locale, "chat.page.title")} | ${siteNameOf(await getSettings(), locale)}`, robots: { index: false, follow: true } };
}

/** /[locale]/chat (spec 3 §8): the tab's conversation with the chatbot on a page of its own. 404 while the chatbot is off. */
export default async function ChatPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [{ chatEnabled }, { questionMode }, settings] = await Promise.all([getChatSettings(), getQuestionSettings(), getSettings()]);
  if (!chatEnabled) notFound();
  const t = makeT(locale);

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <div className="page-head">
          <Link href={`/${locale}`} className="back">
            <ArrowLeft aria-hidden />
            {t("portal.back.home")}
          </Link>
          <div className="head-row">
            <h1>{t("chat.page.title")}</h1>
          </div>
          <p className="sec-sub text-body">{t("chat.page.sub")}</p>
        </div>
        <div className="mt-6 max-w-[800px]">
          <ChatThread askAllowed={questionMode !== "CLOSED"} variant="page" />
        </div>
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
