import { ArticleForm } from "@/features/articles";
import { listCategories } from "@/features/articles/server";
import { requireStaffPage } from "@/features/auth/server";

export default async function AdminNewArticlePage() {
  await requireStaffPage("/admin/articles/new");
  const categories = (await listCategories()).map((category) => ({ id: category.id, name: category.th.name }));
  return <ArticleForm article={null} categories={categories} />;
}
