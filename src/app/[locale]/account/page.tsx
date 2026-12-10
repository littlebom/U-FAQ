import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AccountPanel } from "@/features/auth";
import { getCurrentUser } from "@/features/auth/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { PortalShell } from "@/shared/components/portal-shell";
import { isLocale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: `${translate(locale, "account.title")} · ${siteNameOf(await getSettings(), locale)}` };
}

export default async function AccountPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/login?callbackURL=${encodeURIComponent(`/${locale}/account`)}`);

  return (
    <PortalShell locale={locale}>
      <AccountPanel user={{ name: user.name, email: user.email, role: user.role, locale: user.locale }} locale={locale} />
    </PortalShell>
  );
}
