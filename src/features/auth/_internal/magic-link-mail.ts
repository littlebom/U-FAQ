// settings/server carries no component and nothing from next/navigation: this file runs in the worker.
import { getSettings, siteNameOf } from "@/features/settings/server";
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { localeFromCallbackURL } from "./policies";

/** Spec §5: an email sign-in link works once and expires in 15 minutes. */
export const MAGIC_LINK_MINUTES = 15;

/** Queue the sign-in email, in the language of the page that asked for it. Throws QueueUnavailableError when Redis is down. */
export async function deliverMagicLink({ email, url }: { email: string; url: string }): Promise<void> {
  const locale = localeFromCallbackURL(url);
  await enqueueEmail({
    to: email,
    locale,
    template: "magic-link",
    vars: { siteName: siteNameOf(await getSettings(), locale), url, minutes: MAGIC_LINK_MINUTES },
  });
}
