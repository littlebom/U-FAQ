import { UserManager } from "@/features/auth";
import { listUsers, requireAdminPage, userListQuery } from "@/features/auth/server";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { translate } from "@/shared/lib/i18n/translate";

/** An ADMIN adds staff, changes roles and closes accounts (spec §9). */
export default async function AdminUsersPage() {
  const me = await requireAdminPage("/admin/users");
  const locale = await getCookieLocale();
  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-[26px] font-bold">{translate(locale, "users.title")}</h1>
        <p className="text-ink-2">{translate(locale, "users.sub")}</p>
      </div>
      <UserManager initial={await listUsers(userListQuery.parse({}))} meId={me.id} />
    </section>
  );
}
