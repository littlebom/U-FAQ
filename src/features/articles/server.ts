import "server-only";

/** The server-only face of the articles feature. Other code imports from here, never from _internal. */
export {
  createArticle,
  deleteArticle,
  findArticle,
  getArticle,
  listArticles,
  requestReindex,
  requestReindexFailed,
  updateArticle,
  type SavedArticle,
} from "./_internal/article.service";
export type { IndexStatus } from "./_internal/types";
export { createCategory, deleteCategory, listCategories, reorderCategories, updateCategory } from "./_internal/category.service";
export { makeExcerpt, prepareArticle, sanitizeHtml, toPlainText } from "./_internal/html";
export {
  getPublicArticle,
  getPublicArticleLinks,
  getPublicCategory,
  listPublicArticles,
  listPublicCategories,
  recordArticleView,
} from "./_internal/public.service";
// Server code (route handlers, Portal pages) takes the path helpers from here, not from index.ts: index.ts also exports
// the admin client components, and importing it would pull the editor into the Portal's and the db tests' module graph.
export { articlePath, categoryPath, decodeSlug } from "./_internal/paths";
export {
  ARTICLE_NEEDS,
  articleListQuery,
  cleanQuery,
  createArticleInput,
  createCategoryInput,
  publicArticlesQuery,
  publicLocaleQuery,
  reorderCategoriesInput,
  updateArticleInput,
  updateCategoryInput,
  type ArticleListQuery,
  type ArticleNeed,
  type CreateArticleInput,
  type CreateCategoryInput,
  type TranslationInput,
  type UpdateArticleInput,
  type UpdateCategoryInput,
} from "./_internal/validation";
export { ArticleRows } from "./components/portal/article-rows";
export { CategoryPills } from "./components/portal/category-pills";
export { FaqCard } from "./components/portal/faq-card";
export { GuideCard } from "./components/portal/guide-card";
export { TocNav } from "./components/portal/toc-nav";
export { articleCount, groupByType, hreflangPaths } from "./_internal/portal-view";
