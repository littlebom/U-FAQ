import Link from "next/link";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { FOCUS_RING } from "./ui";

/**
 * The closing strip of a Portal content page: the policy link and, when an ADMIN set one, the contact address.
 * A <div role="contentinfo">, not <footer>: Liyon styles every bare <footer> as its own site footer.
 */
export function PortalFooter({ locale, contactEmail }: { locale: Locale; contactEmail: string | null }) {
  const link = `font-semibold text-ink-2 hover:text-ink hover:underline ${FOCUS_RING}`;
  return (
    <div
      role="contentinfo"
      aria-label={translate(locale, "portal.footer.label")}
      className="mx-auto flex w-[calc(100%-24px)] max-w-[1296px] flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line px-1 py-6 text-[13.5px] text-ink-2 lg:w-[calc(100%-96px)]"
      data-testid="portal-footer"
    >
      <Link href={`/${locale}/privacy`} className={link}>
        {translate(locale, "portal.privacy.title")}
      </Link>
      {contactEmail ? (
        <span>
          {translate(locale, "portal.contact")}{" "}
          <a href={`mailto:${contactEmail}`} className={link}>
            {contactEmail}
          </a>
        </span>
      ) : null}
    </div>
  );
}
