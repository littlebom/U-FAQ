import Link from "next/link";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { translate } from "@/shared/lib/i18n/translate";

/** Rendered with HTTP 403 when requireAdminPage() meets a signed-in person who is not an ADMIN (spec §5). */
export default async function AdminOnlyForbidden() {
  const locale = await getCookieLocale();
  return (
    <section className="mx-auto flex max-w-xl flex-col gap-3 px-6 py-16" data-testid="admin-only-forbidden">
      <h1 className="text-[24px] font-bold">{translate(locale, "admin.adminOnly.title")}</h1>
      <p className="text-ink-2">{translate(locale, "admin.adminOnly.body")}</p>
      <Link href="/admin" className="self-start font-semibold text-brand-ink hover:underline">
        {translate(locale, "admin.adminOnly.back")}
      </Link>
    </section>
  );
}
