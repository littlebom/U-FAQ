import { Mail, MessageCircleQuestion } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { BTN_SECONDARY, LINK, PORTAL_CARD } from "./ui";

/** "Still looking?": the contact address. Nothing until an ADMIN sets one in the settings. */
export function HelpCard({ locale, contactEmail }: { locale: Locale; contactEmail: string | null }) {
  if (!contactEmail) return null;
  const href = `mailto:${contactEmail}`;
  return (
    <section aria-labelledby="help-title" data-testid="portal-help" className={`${PORTAL_CARD} p-4 sm:p-[22px]`}>
      <h2 id="help-title" className="flex items-center gap-2.5 text-card font-bold text-ink">
        <MessageCircleQuestion aria-hidden className="size-[18px]" />
        {translate(locale, "portal.help.title")}
      </h2>
      <p className="mt-1 text-body text-ink-2">{translate(locale, "portal.help.body")}</p>
      <a href={href} className={`inline-flex min-h-11 items-center gap-2 text-body [overflow-wrap:anywhere] lg:min-h-8 ${LINK}`}>
        <Mail aria-hidden className="size-4 shrink-0" />
        {contactEmail}
      </a>
      <a href={href} className={`mt-2 w-full max-lg:h-11 ${BTN_SECONDARY}`}>
        {translate(locale, "portal.help.action")}
      </a>
    </section>
  );
}
