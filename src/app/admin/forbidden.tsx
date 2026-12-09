import { getCookieLocale } from "@/shared/lib/i18n/server";
import { translate } from "@/shared/lib/i18n/translate";

/** Rendered with HTTP 403, inside the admin layout, when requireStaffPage() meets a signed-in person who is not staff. */
export default async function AdminForbidden() {
  const locale = await getCookieLocale();
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-3 px-6" data-testid="admin-forbidden">
      <h1 className="text-[24px] font-bold">{translate(locale, "admin.forbidden.title")}</h1>
      <p className="text-ink-2">{translate(locale, "admin.forbidden.body")}</p>
      <a href={`/${locale}`} className="font-semibold text-brand-ink hover:underline">
        {translate(locale, "auth.backHome")}
      </a>
    </main>
  );
}
