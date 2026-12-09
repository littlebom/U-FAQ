import { requireStaffPage } from "@/features/auth/server";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { translate } from "@/shared/lib/i18n/translate";

/** The admin home. */
export default async function AdminHomePage() {
  const user = await requireStaffPage("/admin");
  const locale = await getCookieLocale();
  return (
    <section className="flex flex-col gap-2 rounded-[16px] bg-surface px-6 py-6">
      <h1 className="text-[26px] font-bold">{translate(locale, "admin.welcome", { name: user.name })}</h1>
      <p className="text-ink-2">{translate(locale, "admin.welcomeSub")}</p>
    </section>
  );
}
