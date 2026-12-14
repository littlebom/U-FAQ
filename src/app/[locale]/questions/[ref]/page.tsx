import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requestClientIp } from "@/features/auth/client-ip";
import { VerifyButton } from "@/features/questions";
import { AskerQuestionView, checkLinkLimit, getAskerQuestion, questionIdOfRef } from "@/features/questions/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; ref: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  // Never the question's own title: a page title ends up in history and in shared screens.
  return {
    title: `${translate(locale, "qtrack.title")} | ${siteNameOf(await getSettings(), locale)}`,
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

/**
 * /[locale]/questions/<id>.<signature> (spec 2 §6): the asker's own page of one question. One link confirms the
 * address (with a click) and then shows the status and the answer. A wrong link and a deleted question look the same.
 */
export default async function QuestionLinkPage({ params }: Props) {
  const { locale, ref } = await params;
  if (!isLocale(locale)) notFound();
  // Decoded once: a malformed escape (`%E0%A4%A`) is a wrong link, so the same 404 as any other.
  let decoded: string;
  try {
    decoded = decodeURIComponent(ref);
  } catch {
    notFound();
  }
  const t = makeT(locale);
  const settings = await getSettings();
  const limit = await checkLinkLimit(requestClientIp(await headers()));
  const id = limit.allowed ? questionIdOfRef(decoded) : null;
  const question = id ? await getAskerQuestion(id) : null;
  if (limit.allowed && !question) notFound();

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <div className="page-head">
          <div className="head-row">
            <h1>{t("qtrack.title")}</h1>
          </div>
        </div>
        {!question ? (
          <p role="alert" className="mt-6 font-semibold text-[var(--tone-red-ink)]" data-testid="qtrack-limited">
            {t("qtrack.limited")}
          </p>
        ) : (
          <AskerQuestionView
            question={question}
            locale={locale}
            attachmentHref={(fileId) => `/api/v1/public/questions/${encodeURIComponent(decoded)}/attachments/${encodeURIComponent(fileId)}`}
            verify={<VerifyButton questionRef={decoded} />}
            received={<p className="text-note text-ink-muted">{t("qtrack.keep")}</p>}
          />
        )}
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
