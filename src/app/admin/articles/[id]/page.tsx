import { notFound } from "next/navigation";
import { ArticleForm } from "@/features/articles";
import { findArticle, listCategories } from "@/features/articles/server";
import { requireStaffPage } from "@/features/auth/server";

type Props = { params: Promise<{ id: string }> };

export default async function AdminEditArticlePage({ params }: Props) {
  const { id } = await params;
  await requireStaffPage(`/admin/articles/${id}`);

  const [article, categories] = await Promise.all([findArticle(id), listCategories()]);
  if (!article) notFound();
  // The key remounts the form when another article is opened, so no state carries over.
  return <ArticleForm key={article.id} article={article} categories={categories.map((category) => ({ id: category.id, name: category.th.name }))} />;
}
