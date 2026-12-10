import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { LoginCard } from "@/features/auth";
import { getCurrentUser, isMicrosoftEnabled, safeCallbackPath } from "@/features/auth/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { PortalShell } from "@/shared/components/portal-shell";
import { isLocale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: `${translate(locale, "auth.login.title")} · ${siteNameOf(await getSettings(), locale)}` };
}

/** Spec §9: one login page for every role. A signed-in visitor goes straight on to where they were heading. */
export default async function LoginPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const query = await searchParams;
  const callbackPath = safeCallbackPath(first(query.callbackURL), locale);

  if (await getCurrentUser()) redirect(callbackPath);

  return (
    <PortalShell locale={locale}>
      <LoginCard microsoftEnabled={isMicrosoftEnabled()} callbackPath={callbackPath} initialError={first(query.error) ?? null} />
    </PortalShell>
  );
}
