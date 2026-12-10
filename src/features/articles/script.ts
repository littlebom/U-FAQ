import "server-only";

/**
 * What command-line scripts use of articles (for example `npm run sample:internal-audit`): a small public module of its
 * own, so a script run with tsx never loads the Portal components that server.ts carries.
 */
export { createArticle } from "./_internal/article.service";
export { createCategory } from "./_internal/category.service";
