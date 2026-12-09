import { requireAdminPage } from "@/features/auth/server";
import { SettingsForm } from "@/features/settings";
import { readSettings } from "@/features/settings/server";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { translate } from "@/shared/lib/i18n/translate";

/** An ADMIN sets the site name, the contact email and the privacy policy (spec §9). */
export default async function AdminSettingsPage() {
  await requireAdminPage("/admin/settings");
  const locale = await getCookieLocale();
  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-[26px] font-bold">{translate(locale, "settings.title")}</h1>
        <p className="text-ink-2">{translate(locale, "settings.sub")}</p>
      </div>
      <SettingsForm initial={await readSettings()} />
    </section>
  );
}
