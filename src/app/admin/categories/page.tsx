import { CategoryManager } from "@/features/articles";
import { listCategories } from "@/features/articles/server";
import { requireStaffPage } from "@/features/auth/server";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { translate } from "@/shared/lib/i18n/translate";

/** Staff add, edit, order, hide and delete categories. */
export default async function AdminCategoriesPage() {
  await requireStaffPage("/admin/categories");
  const locale = await getCookieLocale();
  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-[26px] font-bold">{translate(locale, "cat.title")}</h1>
        <p className="text-ink-2">{translate(locale, "cat.sub")}</p>
      </div>
      <CategoryManager initial={await listCategories()} />
    </section>
  );
}
