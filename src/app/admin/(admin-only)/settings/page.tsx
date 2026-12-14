import { requireAdminPage } from "@/features/auth/server";
import { QuestionSettingsCard, SettingsForm } from "@/features/settings";
import { readQuestionSettings, readSettings } from "@/features/settings/server";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { translate } from "@/shared/lib/i18n/translate";

/** An ADMIN sets the site name, the contact email, the privacy policy (spec §9) and the question system (spec 2 §3). */
export default async function AdminSettingsPage() {
  await requireAdminPage("/admin/settings");
  const locale = await getCookieLocale();
  const [settings, questionSettings] = await Promise.all([readSettings(), readQuestionSettings()]);
  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-title font-bold">{translate(locale, "settings.title")}</h1>
        <p className="text-ink-2">{translate(locale, "settings.sub")}</p>
      </div>
      <SettingsForm initial={settings} />
      <QuestionSettingsCard initial={questionSettings} />
    </section>
  );
}
