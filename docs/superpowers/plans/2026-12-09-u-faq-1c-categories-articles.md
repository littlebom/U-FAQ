# U-FAQ 1C: Categories and Articles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff manage categories and articles (FAQ and guides) in Thai and English in `/admin`, and anyone reads the published ones on the Portal in both languages. There is no search yet.

**Architecture:** One feature folder, `src/features/articles`, holds the pure rules (two-language status rule, HTML sanitizing, validation), three services (categories, articles, public reads) and the admin and Portal components. Admin pages are Server Components that load through the services after `requireStaffPage()`; their client components change data only through `/api/v1/admin/*` route handlers (Origin check, `requireRole`, zod, `handleApiError`). Portal pages are server-rendered on every request and read through the public service, which sanitizes the stored HTML a second time. Saving a published translation sets `indexStatus = PENDING` in the same transaction, which is the hand-over point to plan 1D.

**Tech Stack:** Next.js 16.4.6 (App Router), React 19.2.8, Prisma 7.10, zod 4, TipTap 3 (`^3.20.1`), isomorphic-dompurify `^3.7.1`, lucide-react `^0.576.0`, Tailwind 4 + Liyon CSS, Vitest 4, Playwright (installed Google Chrome).

**Spec:** `docs/superpowers/specs/2026-12-09-u-faq-1-foundation-design.md` (§3, §4, §5, §6 "เนื้อหา", §8 "API สาธารณะ", §9, §10, §11, §12, §13 step 3). Overview: `docs/superpowers/specs/2026-12-09-u-faq-overview.md`. Carry-over list: `docs/superpowers/plans/1c-carry-over.md`.

**Plan series:** 1A skeleton (done) → 1B auth and theme (done) → **1C categories and articles (this plan)** → 1D index and search → 1E AI translation drafts → 1F users and settings. `SRC` below means `/Users/jira/SoftwareDev/U-Course-Builder` (read-only).

## Decisions this plan makes

Each follows from the spec, from SRC, or from behaviour checked on Next 16.4.6 in a throwaway copy of this project. The tasks rely on them.

1. **Scope is spec §13 step 3 only.** Not built here: the search box and `/[locale]/search` (1D), the index status column, its filter and the "re-index" button of spec §9 (1D, where the status starts to change), the AI draft button (1E), `/admin/users`, `/admin/settings` and `/[locale]/privacy` (1F).
2. **The indexing seam is `toIndex`.** `createArticle` and `updateArticle` return `{ article, toIndex: string[] }`. `toIndex` holds the ids of the translations saved as `PUBLISHED` in that call. In the same transaction they get `indexStatus = PENDING` (spec §8 step 1). A translation that becomes `DRAFT` gets `indexStatus = NONE` and its chunks are deleted in that transaction (spec §8). The 1C route handlers ignore `toIndex`. Plan 1D enqueues `index-translation` for each id after the service returns, and its `sweep-pending-index` job picks up everything published during 1C, so no backfill is needed. Because every chunk carries the category name (spec §8 step 3), the same `PENDING` is set on an article's published translations when its category changes (they are then also in `toIndex`), and on the published translations of every article of a category that is renamed or deleted (the category service returns no list: the sweep finds them).
3. **STAFF and ADMIN may create, edit, publish and delete** (spec §5: both "manage categories and articles").
4. **Status rules (spec §4).** Every article has a Thai translation. English is optional. A request to publish English while Thai is not published is refused with `EN_NEEDS_TH_PUBLISHED` (422). Setting Thai back to `DRAFT` without mentioning English sets a published English to `DRAFT` too. `publishedAt` is the first publication and is never cleared. Publishing needs non-empty content (`CONTENT_REQUIRED`, 422). Every save by a person sets `aiDrafted = false` (spec §6 step 5), so "an AI draft cannot be published" already holds: publishing is a save.
5. **Editor: TipTap 3 StarterKit**, as SRC's `simple-rich-editor.tsx` (same packages and ranges as SRC's `package.json`). Bold, italic, underline, strike, headings 2 and 3, lists, quote, link, undo and redo. In TipTap 3.20 StarterKit already contains Link and Underline, so neither is added separately. No images: spec 1 has no upload API (attachments are spec 2).
6. **Sanitizer: `isomorphic-dompurify`** (SRC's server-side DOMPurify, with `serverExternalPackages` as in SRC's `next.config.ts`). One allow-list in one file. HTML is sanitized before saving and again when the public service reads it (spec §10). Links keep only `http(s):`, `mailto:`, site paths (not `//` or `/\`) and `#` anchors; `data-*` and `aria-*` attributes are removed; links always get `rel="noopener noreferrer"`.
7. **`excerpt` stores what staff typed, or null.** The "first 200 characters of the content" fallback (spec §4) is applied when the public service reads, so it follows later content edits.
8. **Slugs.** An article slug is made per language by `generateSlug(title)` when that translation is first saved, and never changes (spec §4). A category slug is typed by staff (Latin, `^[a-z0-9]+(?:-[a-z0-9]+)*$`), because the required name is Thai and `generateSlug` keeps Thai. The form suggests one from the English name. It is fixed after creation, like article slugs, so Portal URLs stay stable.
9. **Portal URLs and languages.** `/[locale]`, `/[locale]/c/[slug]`, `/[locale]/a/[slug]` (spec §9). The article page looks the slug up in the URL's language first. If it only matches the other language, it redirects to this language's slug when that translation is published; otherwise `/en` shows the Thai text with a notice (spec §6). The existing language switch (it swaps the first path segment) therefore works on article pages unchanged. In `/en`, lists show the English title when English is published and the Thai one otherwise. Category names fall back to Thai (spec §4).
10. **Next 16.4.6 facts, verified by running them.**
    - Dynamic `params` arrive percent-encoded (`%E0%B8%A7…` for a Thai slug). Pages and route handlers decode with `decodeSlug`.
    - `dynamicParams = false` in `src/app/[locale]/layout.tsx` still lets any `[slug]` below it render, and `/fr/...` still answers 404. Nothing to override.
    - `/[locale]` is prerendered at build time unless told otherwise. Every Portal page that reads the database exports `dynamic = "force-dynamic"`.
    - `forbidden()` from `next/navigation` needs `experimental.authInterrupts: true`. Called from a page under the `/admin` root layout it answers HTTP 403 and renders `src/app/admin/forbidden.tsx` inside that layout. It cannot be called from a root layout.
11. **Access (carry-over 1, 9).** `requireStaffPage(returnTo)` is the first statement of every `/admin` page: it redirects an anonymous visitor to the login page and calls `forbidden()` (HTTP 403) for a USER. The `/admin` root layout no longer decides access; it only shows the header to staff. Spec §5 says the layout calls `requireRole`; here the layout calls `authorize(await getCurrentUser(), STAFF_ROLES)` instead, because a layout that throws or redirects would hide `forbidden.tsx` (Next cannot answer 403 from a root layout, decision 10) and would still not protect page data. The pages' `requireStaffPage` is the check; both read the same cached session. A unit test reads the source of every `/admin` page and `/api/v1/admin` route and fails when one lacks its check.
12. **Porting (spec §12) and admin data flow.** Row by row, for the rows that belong to this plan:
    - `kb-*.tsx` (admin page, category panel, article table, article form, `kb-api.ts`, `kb-look.tsx`): **rewritten, same shape.** SRC's files are built on TanStack Query, sonner toasts and shadcn `Select` / `AlertDialog`, with one language per article. Here Server Components load lists and records through the services, client components change data with `fetch` to the admin API and re-read, errors show inline, and a delete asks with `window.confirm`. TanStack Query, sonner and shadcn (spec §2) are therefore not installed until a page needs them. Kept from SRC: the category panel's move up / move down ordering, the `kbFetch` idea (`adminFetch`), the form layout. Added: language tabs and `type` (spec §12). The index status and the draft button of that row belong to 1D and 1E.
    - `simple-rich-editor.tsx`: **ported** without image upload and without the shadcn buttons (decision 5).
    - `help-docs-shell.tsx`, `help-docs.ts`, `use-help-article.ts`: **`help-docs.ts` ported** (`prepareArticle`: sanitize, then heading ids and table of contents); the shell and the `useQuery` hook are **rewritten as server-rendered pages**, as the row asks. The language switch is here; search is 1D.
    - `knowledge-base.service.ts`, `validations/knowledge-base.ts`: **ported and split** into category, article and public services; `tenantId` removed, translations in their own table. "Calls the indexing" is the seam of decision 2.
    - API routes under `knowledge-base` and `public/knowledge-base`: **ported** to `/api/v1/admin/{categories,articles}` and `/api/v1/public/{categories,articles}` with `requireRole` in place of `requirePermission`, plus the Origin check and `readJson`.
    - `shared/components/liyon/*`, `components/ui/*`: **nothing copied.** The Liyon CSS classes synced in 1B cover these pages (decision 13) and no shadcn component is used.
    - Rows for `content-chunker`, `vector-store`, `ai/*`, `embedding.queue` are plan 1D and 1E; `i18n`, `text.ts`, `errors`, `api-response`, `slug.ts` were done in 1A and 1B.
13. **Styling.** Liyon classes where they fit: `.page`, `.page-head`, `.head-row`, `.sec-sub`, `.help-cats`, `.hcat`, `.faq`, `.hart-2col`, `.toc`, `.ly-prose`, `.back`, `.glass`, `.dt-wrap`, `.dt`, `.st`, `.tabs`, `.tab`, `.field`, `.form-grid`, `.input`, `.textarea`, `.select`, `.btn-sm`, `.btn-danger`. Not `.btn-pri` / `.btn-primary`: they put white text on `--brand` (3.5:1). Primary buttons use `bg-brand-deep text-on-brand`, as in 1B. Bare-tag selectors in the synced CSS are `html`, `body`, `a`, `button`, `footer` and `section.band`: no `<footer>` is used anywhere.
14. **Category `icon`** is a short text (an emoji or one or two letters, at most 50 characters) shown as-is on the Portal card. When empty, the card shows the first letter of the name.
15. **A hidden category** (`isActive = false`) is left out of the Portal lists and its page answers 404. Its published articles stay readable by URL, shown without a category, but are left out of every list: the home page's most-read list and `GET /api/v1/public/articles`.
16. **View count.** Rendering the article page counts one view, and so does `GET /api/v1/public/articles/[slug]` (spec §8). The count is raised with raw SQL so `updated_at` does not change.
17. **Admin article list** filters by status, type and category (spec §9). "Status" matches an article that has a translation in that status in either language. An author filter is not in spec §9 and is not built; the author indexes of carry-over 3 are still added, for user deletion.
18. **Public API (spec §8)** for categories and articles is built here, though the Portal pages call the services directly.
19. **Login and account pages keep `AuthCard`.** 1B's closing note said 1C would give them the site header; `AuthCard` already carries the brand and the language switch, so they are left as they are.
20. **E2E staff account.** `e2e/global-setup.ts` runs `scripts/admin-create.ts` against `ufaq_test` with a fixed test email and password kept in `e2e/staff.ts`.

**Carry-over map** (`docs/superpowers/plans/1c-carry-over.md`):

| Item | Where |
|---|---|
| 1 page and API checks | Task 2 (`requireStaffPage`, `tests/access-guards.test.ts`), then every page and route in Tasks 5, 6, 8, 9 |
| 2 staff E2E | Tasks 8, 9, 10 |
| 3 author indexes | Task 1 |
| 4 HNSW survives migrations | Task 1. `tests/db/schema.db.test.ts` already checks `article_chunks_embedding_hnsw` after `migrate deploy`; Task 1 adds a migration and re-runs it |
| 5 JSON body helper | Task 2 (`readJson`) |
| 6 admin navigation | Task 2 (label, focus styles), Tasks 8 and 9 (entries) |
| 7 login polish | Task 3 |
| 8 cached `getCurrentUser` | Task 2 |
| 9 HTTP 403 | Task 2. From the root layout it is impossible (decision 10); from the page check it works |

## Global Constraints

- Node `>=22.0.0`. Install packages with the exact ranges given in each task (they are SRC's ranges).
- Never modify `/Users/jira/Liyon-Theme` or `/Users/jira/SoftwareDev/U-Course-Builder`. Files under `src/shared/styles/liyon/` are generated: never edit them by hand.
- Ports: PostgreSQL `5432` (the machine's own server, no Docker), Redis `6380`, Mailpit SMTP `1026`, Mailpit UI/API `8026`. Port 3000 belongs to another project: never use or stop it. Manual checks use the dev server on `3010` (`npx next dev -p 3010`; `.env` has `APP_URL=http://localhost:3010`). E2E uses `3011` with `NEXT_DIST_DIR=.next-e2e`. A `next build` on this checkout sets `NEXT_DIST_DIR=.next-e2e` (already in `.gitignore` and `tsconfig.json`, so the build changes no tracked file), and never runs while the E2E suite does.
- The database, Redis and Mailpit must be up for `npm run test:db` and `npm run test:e2e`: `npm run services:local` (no Docker: Docker is not used in development on this machine). Never run `prisma migrate reset`, `docker compose down -v`, or any other command that deletes a database or volume.
- `npm run test:db` and `npm run test:e2e` share the `ufaq_test` database. Never run them at the same time.
- Never run `prisma migrate dev` without `--create-only`. Review the SQL, delete any `DROP INDEX "article_chunks_embedding_hnsw"` line, apply with `npm run db:migrate`, then run `npx prisma generate`.
- Never download a browser. Playwright drives the installed Google Chrome (`channel: "chrome"`).
- Locales are exactly `th` and `en`; `th` is the default.
- Unit tests (`npm test`) touch no database, Redis, network or SMTP. Tests that need them are named `*.db.test.ts` and run only with `npm run test:db`.
- Tests import `describe`, `it`, `expect`, `vi` from `vitest` explicitly. A `vi.mock` factory that uses a top-level variable gets it from `vi.hoisted`.
- `npm run test:db -- <file>` still runs every `*.db.test.ts` (vitest ORs filters). A step's "Expected" count for one file is that file's count within the run. Counts in this plan are relative ("+N").
- Files under `src/shared` never import from `src/features`. Other code imports a feature only through its `index.ts` (client-safe) or `server.ts` (server-only). Route handlers and Portal pages import the articles feature only from `server.ts`; only the `/admin` pages import its `index.ts` (it carries the editor). Files inside `src/features/articles` import each other directly.
- Every `/admin` page starts with `await requireStaffPage("<its path>")`. Every handler in `/api/v1/admin/*` calls `requireRole(STAFF_ROLES, request.headers)`. Every handler that changes data calls `assertSameOrigin(request, process.env.APP_URL ?? "")` first, reads the body with `readJson`, validates with zod, and answers through `ok` / `okEmpty` / `okList` / `handleApiError`.
- Article HTML is only ever written through `sanitizeHtml` and only ever rendered from `prepareArticle`.
- Every UI string is a key in `src/shared/lib/i18n/messages/*.ts` with Thai and English text. Keys are prefixed by area.
- Never use a `<footer>` element. Use `next/link` for links inside one root layout (`/admin/...` to `/admin/...`, `/[locale]/...` to `/[locale]/...`) and a plain `<a>` with a template-string `href` between the two root layouts.
- Commit after every task with the message given in its last step, ending with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File map

```
prisma/schema.prisma                                   two author indexes (Task 1)
next.config.ts                                         authInterrupts (Task 2), serverExternalPackages (Task 4)
src/shared/lib/http/body.ts                            readJson (Task 2)
src/shared/components/ui.ts                            focus ring and button class strings (Tasks 2, 8)
src/shared/components/portal-header.tsx                Portal header (Task 10)
src/shared/components/not-found-view.tsx               Portal 404 view (Task 10)
src/shared/styles/article-content.css                  lists, code and placeholder for article HTML (Task 9)
src/shared/lib/i18n/messages/{content,portal}.ts       UI strings (Tasks 8, 9, 10)
src/features/auth/_internal/page-guard.ts              requireStaffPage (Task 2)
src/features/auth/_internal/admin-nav.ts               admin navigation entries (Tasks 2, 8, 9)
src/features/articles/
  index.ts                                             client-safe face: types, paths, admin client components
  server.ts                                            server-only face: schemas, services, paths, Portal components
  _internal/types.ts                                   DTOs shared by server and client (Task 4)
  _internal/rules.ts                                   two-language status rule, publish fields (Task 4)
  _internal/html.ts                                    sanitizeHtml, prepareArticle, excerpt (Task 4)
  _internal/category-slug.ts                           CATEGORY_SLUG, slugifyLatin, without zod (Task 4)
  _internal/validation.ts                              zod schemas, cleanQuery (Task 4)
  _internal/paths.ts                                   decodeSlug, articlePath, categoryPath (Task 4)
  _internal/category.service.ts                        admin categories (Task 5)
  _internal/article.service.ts                         admin articles (Task 6)
  _internal/public.service.ts                          Portal reads (Task 7)
  _internal/form-state.ts                              article form state and payload (Task 9)
  _internal/portal-view.ts                             grouping and hreflang helpers (Task 10)
  components/admin/{api.ts,fields.tsx,category-manager.tsx}   Task 8
  components/admin/{rich-text-editor,article-form,status-chip}.tsx   Task 9
  components/portal/{category-cards,article-list}.tsx  Task 10
src/app/admin/{forbidden.tsx,layout.tsx,page.tsx}      Task 2
src/app/admin/categories/page.tsx                      Task 8
src/app/admin/articles/{page.tsx,new/page.tsx,[id]/page.tsx}   Task 9
src/app/api/v1/admin/categories/…, articles/…          Tasks 5, 6
src/app/api/v1/public/categories/…, articles/…         Task 7
src/app/[locale]/{page.tsx,not-found.tsx,c/[slug]/page.tsx,a/[slug]/page.tsx}   Task 10
tests/access-guards.test.ts                            every admin page and route is checked (Task 2)
tests/db/{content-helpers.ts,categories,articles,public-content}.db.test.ts     Tasks 5, 6, 7
e2e/{staff.ts,staff.spec.ts,portal.spec.ts}            Tasks 8, 9, 10
```

---

### Task 1: Author indexes

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_author_indexes/migration.sql` (generated)
- Test: `tests/db/schema.db.test.ts`

**Interfaces:**
- Consumes: nothing new
- Produces: indexes `articles_created_by_id_idx` and `article_translations_updated_by_id_idx`. No code depends on their names.

- [ ] **Step 1: Write the failing test**

In `tests/db/schema.db.test.ts`, add this test inside `describe("database schema", …)`, right after the test "has the hand-written HNSW index and the three trigram indexes":

```ts
  it("indexes the author columns, so deleting a user does not scan the article tables", async () => {
    const rows = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE tablename IN ('articles', 'article_translations')`;
    expect(rows.map((r) => r.indexname)).toEqual(
      expect.arrayContaining(["articles_created_by_id_idx", "article_translations_updated_by_id_idx"]),
    );
  });
```

- [ ] **Step 2: Run it to see it fail**

Run: `npm run services:local`, then `npm run test:db`
Expected: FAIL in `schema.db.test.ts`, the new test only: the two index names are missing. Every other db test passes.

- [ ] **Step 3: Add the indexes to the schema**

In `prisma/schema.prisma`, in `model Article`, add one line after `@@index([type])`:

```prisma
  @@index([createdById])
```

In `model ArticleTranslation`, add one line after `@@index([status, indexStatus])`:

```prisma
  @@index([updatedById])
```

- [ ] **Step 4: Generate, review and apply the migration**

```bash
npx prisma migrate dev --name author_indexes --create-only
```

If the command reports drift and asks whether to reset the database, answer no and stop: nothing in this plan resets a database. Report the drift instead of working around it.

Read `prisma/migrations/<timestamp>_author_indexes/migration.sql`. It must contain exactly these two statements:

```sql
-- CreateIndex
CREATE INDEX "articles_created_by_id_idx" ON "articles"("created_by_id");

-- CreateIndex
CREATE INDEX "article_translations_updated_by_id_idx" ON "article_translations"("updated_by_id");
```

Delete any line `DROP INDEX "article_chunks_embedding_hnsw";` and anything else that is not one of the two statements above. Then:

```bash
npm run db:migrate
npx prisma generate
```

Expected: `All migrations have been successfully applied.`

- [ ] **Step 5: Run the db tests**

Run: `npm run test:db`
Expected: PASS, +1 test. The script applies the new migration to `ufaq_test` first, and the existing HNSW test still passes after it (carry-over 4).

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations tests/db/schema.db.test.ts
git commit -m "feat(db): indexes on the article author columns"
```

---

### Task 2: Page access check, HTTP 403, JSON bodies and admin navigation

**Files:**
- Create: `src/shared/lib/http/body.ts`, `src/shared/lib/http/body.test.ts`
- Create: `src/shared/components/ui.ts`
- Create: `src/features/auth/_internal/page-guard.ts`, `page-guard.test.ts`
- Create: `src/features/auth/_internal/admin-nav.ts`, `admin-nav.test.ts`
- Create: `src/app/admin/forbidden.tsx`
- Create: `tests/access-guards.test.ts`
- Modify: `src/features/auth/_internal/session.ts`, `src/features/auth/server.ts`, `src/features/auth/components/admin-header.tsx`
- Modify: `src/app/admin/layout.tsx`, `src/app/admin/page.tsx`, `src/app/api/v1/account/route.ts`, `next.config.ts`
- Modify: `src/shared/lib/i18n/messages/admin.ts`
- Test: `tests/db/account-api.db.test.ts`, `e2e/auth.spec.ts`

**Interfaces:**
- Consumes (existing, from `@/features/auth/server`): `getCurrentUser(requestHeaders?: Headers): Promise<CurrentUser | null>`, `authorize(user, roles)`, `STAFF_ROLES`, `interface CurrentUser { id: string; name: string; email: string; role: Role; locale: Locale }`. From `@/shared/lib/i18n/server`: `getCookieLocale(): Promise<Locale>`. From `@/shared/lib/utils/errors`: `errors.badRequest(message)`.
- Produces:
  - `readJson(request: Request): Promise<unknown>` from `@/shared/lib/http/body`. Throws `AppError` 400 `BAD_REQUEST` when the body is not JSON.
  - `requireStaffPage(returnTo: string): Promise<CurrentUser>` from `@/features/auth/server`. Redirects an anonymous visitor to `/<cookie locale>/login?callbackURL=<returnTo>`; calls `forbidden()` for a signed-in non-staff user.
  - `ADMIN_NAV: ReadonlyArray<{ href: string; key: string }>` and `isCurrentNav(pathname: string, href: string): boolean` in `src/features/auth/_internal/admin-nav.ts` (Tasks 8 and 9 add entries).
  - `FOCUS_RING: string` from `@/shared/components/ui`.
  - `tests/access-guards.test.ts`: fails when an `/admin` page lacks `requireStaffPage(` or an `/api/v1/admin` handler lacks `requireRole(` (or, for POST/PATCH/PUT/DELETE, an earlier `assertSameOrigin(`).

- [ ] **Step 1: Write the failing unit tests**

`src/shared/lib/http/body.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { readJson } from "./body";

const post = (body: string) =>
  new Request("http://localhost/x", { method: "POST", body, headers: { "content-type": "application/json" } });

describe("readJson", () => {
  it("returns the parsed body", async () => {
    expect(await readJson(post('{"a":1}'))).toEqual({ a: 1 });
  });

  it("throws 400 BAD_REQUEST for a malformed or an empty body", async () => {
    await expect(readJson(post("{nope"))).rejects.toMatchObject({ statusCode: 400, code: "BAD_REQUEST" });
    await expect(readJson(post(""))).rejects.toMatchObject({ statusCode: 400, code: "BAD_REQUEST" });
  });
});
```

`src/features/auth/_internal/page-guard.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }),
  forbidden: vi.fn(() => {
    throw new Error("FORBIDDEN");
  }),
}));
vi.mock("./session", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect, forbidden: mocks.forbidden }));
vi.mock("@/shared/lib/i18n/server", () => ({ getCookieLocale: vi.fn(async () => "en") }));

import { requireStaffPage } from "./page-guard";

const user = (role: "USER" | "STAFF" | "ADMIN") => ({ id: "u1", name: "N", email: "n@example.com", role, locale: "th" as const });

beforeEach(() => mocks.getCurrentUser.mockReset());

describe("requireStaffPage", () => {
  it("returns the user for STAFF and ADMIN", async () => {
    mocks.getCurrentUser.mockResolvedValue(user("STAFF"));
    await expect(requireStaffPage("/admin")).resolves.toMatchObject({ role: "STAFF" });
    mocks.getCurrentUser.mockResolvedValue(user("ADMIN"));
    await expect(requireStaffPage("/admin")).resolves.toMatchObject({ role: "ADMIN" });
  });

  it("sends an anonymous visitor to the login page of the cookie language, with the page to return to", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    await expect(requireStaffPage("/admin/articles/new")).rejects.toThrow(
      "REDIRECT /en/login?callbackURL=%2Fadmin%2Farticles%2Fnew",
    );
  });

  it("answers forbidden to a signed-in USER", async () => {
    mocks.getCurrentUser.mockResolvedValue(user("USER"));
    await expect(requireStaffPage("/admin")).rejects.toThrow("FORBIDDEN");
  });
});
```

`src/features/auth/_internal/admin-nav.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { ADMIN_NAV, isCurrentNav } from "./admin-nav";

describe("isCurrentNav", () => {
  it("marks /admin only on the admin home", () => {
    expect(isCurrentNav("/admin", "/admin")).toBe(true);
    expect(isCurrentNav("/admin/articles", "/admin")).toBe(false);
  });

  it("marks a section on its own page and on the pages below it", () => {
    expect(isCurrentNav("/admin/articles", "/admin/articles")).toBe(true);
    expect(isCurrentNav("/admin/articles/new", "/admin/articles")).toBe(true);
    expect(isCurrentNav("/admin/categories", "/admin/articles")).toBe(false);
  });
});

describe("ADMIN_NAV", () => {
  it("starts with the admin home and has unique paths under /admin", () => {
    expect(ADMIN_NAV[0]).toEqual({ href: "/admin", key: "admin.nav.home" });
    expect(new Set(ADMIN_NAV.map((item) => item.href)).size).toBe(ADMIN_NAV.length);
    expect(ADMIN_NAV.every((item) => item.href === "/admin" || item.href.startsWith("/admin/"))).toBe(true);
  });
});
```

`tests/access-guards.test.ts`:

```ts
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");

/** Every file called `name` under `dir`, as paths relative to the repository root. */
function find(dir: string, name: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return find(full, name);
    return entry.name === name ? [relative(ROOT, full)] : [];
  });
}

const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

describe("access checks (spec §5)", () => {
  const pages = find(join(ROOT, "src/app/admin"), "page.tsx");
  const routes = find(join(ROOT, "src/app/api/v1/admin"), "route.ts");

  it("finds the admin pages and routes", () => {
    expect(pages).toContain("src/app/admin/page.tsx");
    expect(routes).toContain("src/app/api/v1/admin/me/route.ts");
  });

  it("every /admin page calls requireStaffPage itself (the layout does not protect page data)", () => {
    expect(pages.filter((file) => !read(file).includes("await requireStaffPage("))).toEqual([]);
  });

  it("every /api/v1/admin handler calls requireRole, and a handler that changes data checks the Origin first", () => {
    const problems: string[] = [];
    for (const file of routes) {
      const handlers = read(file).split(/export async function (?=GET|POST|PATCH|PUT|DELETE)/).slice(1);
      if (handlers.length === 0) problems.push(`${file}: no handler found`);
      for (const handler of handlers) {
        const method = /^[A-Z]+/.exec(handler)![0];
        const role = handler.indexOf("requireRole(STAFF_ROLES, request.headers)");
        const origin = handler.indexOf("assertSameOrigin(request,");
        if (role < 0) problems.push(`${file} ${method}: no requireRole(STAFF_ROLES, request.headers)`);
        if (method !== "GET" && (origin < 0 || origin > role)) problems.push(`${file} ${method}: no assertSameOrigin before requireRole`);
      }
    }
    expect(problems).toEqual([]);
  });
});
```

Run: `npx vitest run src/shared/lib/http/body.test.ts src/features/auth/_internal/page-guard.test.ts src/features/auth/_internal/admin-nav.test.ts tests/access-guards.test.ts`
Expected: FAIL. `./body`, `./page-guard` and `./admin-nav` do not exist, and `src/app/admin/page.tsx` has no `requireStaffPage(`.

- [ ] **Step 2: Write `readJson`, the focus ring and the navigation list**

`src/shared/lib/http/body.ts`:

```ts
import { errors } from "@/shared/lib/utils/errors";

/** The JSON body of an API request. A body that is not JSON is the caller's mistake (400), not a server fault. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw errors.badRequest("เนื้อหาของคำขอไม่ใช่ JSON ที่ถูกต้อง");
  }
}
```

`src/shared/components/ui.ts`:

```ts
/** Class strings shared by pages. Liyon classes are used directly in markup; these are the ones Liyon does not have. */

/** A visible keyboard focus outline in the brand colour. */
export const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
```

`src/features/auth/_internal/admin-nav.ts`:

```ts
/** The admin pages in the header navigation. A plan that adds a page under /admin adds its entry here. */
export const ADMIN_NAV: ReadonlyArray<{ href: string; key: string }> = [{ href: "/admin", key: "admin.nav.home" }];

/** Whether `href` is the section the visitor is in: `/admin` only on the home page, a section on itself and below. */
export function isCurrentNav(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}
```

- [ ] **Step 3: Cache `getCurrentUser` and add `requireStaffPage`**

In `src/features/auth/_internal/session.ts`, add `import { cache } from "react";` after the `"server-only"` import, and replace the `getCurrentUser` function (keep `requireRole` as it is) with:

```ts
async function loadCurrentUser(requestHeaders?: Headers): Promise<CurrentUser | null> {
  const result = await auth.api.getSession({ headers: requestHeaders ?? (await headers()) });
  if (!result || !result.user.isActive) return null;
  const { id, name, email, role, locale } = result.user;
  return { id, name, email, role: role as Role, locale: asLocale(locale) };
}

/**
 * The signed-in, active user, or null. Route handlers pass `request.headers`; pages and layouts pass nothing and the
 * Next request headers are used. React `cache` makes the layout and the page of one request share a single session
 * lookup; outside a server render (route handlers, tests) it simply calls through.
 */
export const getCurrentUser: (requestHeaders?: Headers) => Promise<CurrentUser | null> = cache(loadCurrentUser);
```

`src/features/auth/_internal/page-guard.ts`:

```ts
import "server-only";
import { forbidden, redirect } from "next/navigation";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { authorize, STAFF_ROLES, type CurrentUser } from "./authorize";
import { getCurrentUser } from "./session";

/**
 * The first statement of every /admin page. In Next 16 a layout and its page render in parallel and a layout does not
 * re-run on navigation between pages, so the check in the layout never protects a page's data: each page checks itself.
 * Anonymous: to the login page, then back to `returnTo`. Signed in but not staff: HTTP 403 and src/app/admin/forbidden.tsx.
 */
export async function requireStaffPage(returnTo: string): Promise<CurrentUser> {
  const result = authorize(await getCurrentUser(), STAFF_ROLES);
  if (result.ok) return result.user;
  if (result.reason === "unauthenticated") {
    redirect(`/${await getCookieLocale()}/login?callbackURL=${encodeURIComponent(returnTo)}`);
  }
  forbidden();
}
```

In `src/features/auth/server.ts`, add after the `getCurrentUser, requireRole` line:

```ts
export { requireStaffPage } from "./_internal/page-guard";
```

- [ ] **Step 4: Turn on `forbidden()` and move the "no access" view**

`next.config.ts` (whole file):

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The E2E server (port 3011) builds into its own folder, so it can run beside a dev server on the same checkout.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // forbidden() from next/navigation: a signed-in non-staff visitor of /admin gets HTTP 403 (requireStaffPage).
  experimental: { authInterrupts: true },
};

export default nextConfig;
```

`src/app/admin/forbidden.tsx`:

```tsx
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
```

`src/app/admin/layout.tsx`: remove the `redirect` import, and replace the comment and the `AdminLayout` function with:

```tsx
/**
 * The root layout of /admin (there is no app/layout.tsx; the Portal's root is [locale]/layout.tsx). The language comes
 * from the NEXT_LOCALE cookie. This layout decides nothing about access: it shows the header to staff, and every page
 * calls requireStaffPage() itself (anonymous: login page; not staff: forbidden.tsx with HTTP 403).
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const locale = await getCookieLocale();
  const staff = authorize(await getCurrentUser(), STAFF_ROLES);

  return (
    <html lang={locale} data-palette="chula-pink" suppressHydrationWarning>
      <body className={`${fontVariables} min-h-screen bg-bg-light font-sans text-ink antialiased`}>
        <ThemeProvider>
          <I18nProvider locale={locale}>
            {staff.ok ? (
              <>
                <AdminHeader user={{ name: staff.user.name, role: staff.user.role }} />
                <main className="mx-auto w-full max-w-6xl px-6 py-8">{children}</main>
              </>
            ) : (
              children
            )}
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
```

The `translate` import stays (generateMetadata uses it).

`src/app/admin/page.tsx` (whole file):

```tsx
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
```

- [ ] **Step 5: Admin header: labelled navigation with focus styles**

In `src/shared/lib/i18n/messages/admin.ts`, add after `"admin.portal"`:

```ts
  "admin.nav.label": { th: "เมนูหลังบ้าน", en: "Admin sections" },
  "admin.nav.home": { th: "หน้าแรก", en: "Home" },
  "admin.tools.label": { th: "บัญชีและภาษา", en: "Account and language" },
```

`src/features/auth/components/admin-header.tsx` (whole file):

```tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/shared/components/brand-mark";
import { LanguageSwitcher } from "@/shared/components/language-switcher";
import { FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { ADMIN_NAV, isCurrentNav } from "../_internal/admin-nav";
import { authClient } from "../auth-client";

const ITEM = `rounded-[10px] px-3 py-2 text-ink-2 hover:bg-soft ${FOCUS_RING}`;

export function AdminHeader({ user }: { user: { name: string; role: "USER" | "STAFF" | "ADMIN" } }) {
  const t = useT();
  const locale = useLocale();
  const pathname = usePathname();

  const signOut = async () => {
    try {
      await authClient.signOut();
    } finally {
      window.location.assign(`/${locale}`);
    }
  };

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-6 py-3 text-[13.5px] font-semibold">
      <div className="flex flex-wrap items-center gap-4">
        <BrandMark />
        <span className="rounded-[8px] bg-soft px-2.5 py-1 text-[13px] text-brand-ink">{t("admin.title")}</span>
        <nav aria-label={t("admin.nav.label")} className="flex items-center gap-1">
          {ADMIN_NAV.map((item) => {
            const current = isCurrentNav(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={`${ITEM} ${current ? "bg-soft text-ink" : ""}`}
              >
                {t(item.key)}
              </Link>
            );
          })}
        </nav>
      </div>
      <div role="group" aria-label={t("admin.tools.label")} className="flex flex-wrap items-center gap-2">
        <span className="px-2 text-ink-2">
          {user.name} · {t(`account.role.${user.role}`)}
        </span>
        <a href={`/${locale}`} className={ITEM}>
          {t("admin.portal")}
        </a>
        <a href={`/${locale}/account`} className={ITEM}>
          {t("admin.account")}
        </a>
        <LanguageSwitcher />
        <button type="button" onClick={() => void signOut()} className={ITEM}>
          {t("account.signOut")}
        </button>
      </div>
    </header>
  );
}
```

- [ ] **Step 6: Use `readJson` in the account API, with a db test**

In `src/app/api/v1/account/route.ts`, add `import { readJson } from "@/shared/lib/http/body";` and change the parse line to:

```ts
    const input = profileInput.parse(await readJson(request));
```

In `tests/db/account-api.db.test.ts`, add inside `describe("PATCH /api/v1/account", …)`:

```ts
  it("answers 400 to a body that is not JSON", async () => {
    const cookie = await signedIn("USER");
    const res = await patchAccount(
      new Request(`${BASE}/api/v1/account`, {
        method: "PATCH",
        headers: { cookie, origin: BASE, "content-type": "application/json" },
        body: "{nope",
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ success: false, error: { code: "BAD_REQUEST" } });
  });
```

- [ ] **Step 7: Assert the 403 in the E2E test**

In `e2e/auth.spec.ts`, in the first test, replace

```ts
  await page.goto("/admin");
  await expect(page.getByTestId("admin-forbidden")).toBeVisible();
```

with

```ts
  const adminResponse = await page.goto("/admin");
  expect(adminResponse?.status()).toBe(403);
  await expect(page.getByTestId("admin-forbidden")).toBeVisible();
```

- [ ] **Step 8: Verify**

Run: `npm run check`
Expected: clean; +11 unit tests (2 body, 3 page-guard, 3 admin-nav, 3 access-guards). The existing `session.test.ts` passes unchanged.

Run: `npm run test:db`
Expected: PASS, +1 test.

Run: `npm run test:e2e`
Expected: 3 pass. The anonymous test still lands on `/th/login?callbackURL=%2Fadmin` (the redirect now comes from the page), and the USER now gets HTTP 403.

- [ ] **Step 9: Commit**

```bash
git add next.config.ts src/shared/lib/http src/shared/components/ui.ts src/features/auth src/app/admin src/app/api/v1/account src/shared/lib/i18n/messages/admin.ts tests/access-guards.test.ts tests/db/account-api.db.test.ts e2e/auth.spec.ts
git commit -m "feat(admin): page access check with HTTP 403, JSON body helper, labelled navigation"
```

---

### Task 3: Login page polish

**Files:**
- Modify: `src/shared/lib/i18n/switch-locale.ts`, `src/shared/lib/i18n/switch-locale.test.ts`
- Modify: `src/shared/components/language-switcher.tsx`
- Modify: `src/features/auth/_internal/login-helpers.ts`, `login-helpers.test.ts`
- Modify: `src/features/auth/components/login-card.tsx`
- Test: `e2e/auth.spec.ts`

**Interfaces:**
- Consumes: `switchLocalePath(pathname: string, target: Locale): string` (existing)
- Produces:
  - `switchLocaleSearch(search: string, target: Locale): string` from `@/shared/lib/i18n/switch-locale`: the query string with the locale of a `callbackURL` path swapped.
  - `withoutErrorParam(search: string): string` from `src/features/auth/_internal/login-helpers.ts`.

- [ ] **Step 1: Write the failing tests**

In `src/shared/lib/i18n/switch-locale.test.ts`, change the import to `import { localeCookie, switchLocalePath, switchLocaleSearch } from "./switch-locale";` and add:

```ts
describe("switchLocaleSearch", () => {
  it("swaps the locale of a callbackURL path and keeps the other parameters", () => {
    expect(switchLocaleSearch("?callbackURL=%2Fth%2Faccount", "en")).toBe("?callbackURL=%2Fen%2Faccount");
    expect(switchLocaleSearch("?error=invalid_token&callbackURL=%2Fth%2Faccount", "en")).toBe(
      "?error=invalid_token&callbackURL=%2Fen%2Faccount",
    );
  });

  it("leaves a callbackURL without a locale, and a query without one, as they are", () => {
    expect(switchLocaleSearch("?callbackURL=%2Fadmin", "en")).toBe("?callbackURL=%2Fadmin");
    expect(switchLocaleSearch("?q=1", "en")).toBe("?q=1");
    expect(switchLocaleSearch("", "en")).toBe("");
  });
});
```

In `src/features/auth/_internal/login-helpers.test.ts`, add `withoutErrorParam` to the import from `./login-helpers` and add:

```ts
describe("withoutErrorParam", () => {
  it("drops error and keeps the rest", () => {
    expect(withoutErrorParam("?error=invalid_token&callbackURL=%2Fth%2Faccount")).toBe("?callbackURL=%2Fth%2Faccount");
    expect(withoutErrorParam("?error=invalid_token")).toBe("");
  });

  it("returns a query without error unchanged", () => {
    expect(withoutErrorParam("?callbackURL=%2Fadmin")).toBe("?callbackURL=%2Fadmin");
    expect(withoutErrorParam("")).toBe("");
  });
});
```

Run: `npx vitest run src/shared/lib/i18n/switch-locale.test.ts src/features/auth/_internal/login-helpers.test.ts`
Expected: FAIL. `switchLocaleSearch` and `withoutErrorParam` are not exported.

- [ ] **Step 2: Implement both helpers**

In `src/shared/lib/i18n/switch-locale.ts`, add after `switchLocalePath`:

```ts
/**
 * The query string for the same page in another language. A `callbackURL` that is a locale path (`/th/account`) moves
 * to the target language too, so a person who switches language on the login page lands in the language they chose.
 */
export function switchLocaleSearch(search: string, target: Locale): string {
  const params = new URLSearchParams(search);
  const callback = params.get("callbackURL");
  if (!callback) return search;
  params.set("callbackURL", switchLocalePath(callback, target));
  return `?${params.toString()}`;
}
```

In `src/features/auth/_internal/login-helpers.ts`, add at the end:

```ts
/** The query string without `error`: once the person retries, a reload must not bring the old message back. */
export function withoutErrorParam(search: string): string {
  const params = new URLSearchParams(search);
  if (!params.has("error")) return search;
  params.delete("error");
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}
```

Run the two test files again.
Expected: PASS, +4 tests.

- [ ] **Step 3: Use them in the components**

In `src/shared/components/language-switcher.tsx`, change the import to

```ts
import { localeCookie, switchLocalePath, switchLocaleSearch } from "@/shared/lib/i18n/switch-locale";
```

and the `go` function to

```ts
  const go = () => {
    document.cookie = localeCookie(target);
    window.location.assign(switchLocalePath(pathname, target) + switchLocaleSearch(window.location.search, target));
  };
```

In `src/features/auth/components/login-card.tsx`, change the helper import to

```ts
import { loginErrorKey, withoutErrorParam } from "../_internal/login-helpers";
```

add this function inside `LoginCard`, after the `message` line:

```ts
  /** A new attempt starts: clear the message, and take `?error=` out of the address so a reload does not show it again. */
  const clearError = () => {
    setError(null);
    const search = withoutErrorParam(window.location.search);
    if (search !== window.location.search) window.history.replaceState(null, "", window.location.pathname + search);
  };
```

and replace all three `onStart={() => setError(null)}` with `onStart={clearError}`.

- [ ] **Step 4: Add the E2E test**

Append to `e2e/auth.spec.ts`:

```ts
test("the login page keeps the return path across languages and drops ?error= on a retry", async ({ page }) => {
  await page.goto("/th/login?error=invalid_token&callbackURL=%2Fth%2Faccount");
  await expect(page.getByText("ลิงก์นี้ใช้ไปแล้วหรือหมดอายุ กรุณาขอลิงก์ใหม่")).toBeVisible();

  await page.getByRole("button", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en\/login\?error=invalid_token&callbackURL=%2Fen%2Faccount$/);

  const passwordForm = page.getByTestId("password-login");
  await passwordForm.locator("summary").click();
  await passwordForm.getByLabel("Email").fill("nobody@example.com");
  await passwordForm.getByLabel("Password").fill("not-the-password-123");
  await passwordForm.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(passwordForm.getByText("Wrong email or password.")).toBeVisible();
  await expect(page).toHaveURL(/\/en\/login\?callbackURL=%2Fen%2Faccount$/);
});
```

- [ ] **Step 5: Verify**

Run: `npm run check`
Expected: clean; +4 unit tests.

Run: `npm run test:e2e`
Expected: 4 pass.

- [ ] **Step 6: Commit**

```bash
git add src/shared/lib/i18n src/shared/components/language-switcher.tsx src/features/auth e2e/auth.spec.ts
git commit -m "fix(auth): login keeps the return path across languages and drops ?error= on retry"
```

---

### Task 4: Content rules, HTML sanitizing and validation

**Files:**
- Create: `src/features/articles/_internal/types.ts`
- Create: `src/features/articles/_internal/rules.ts`, `rules.test.ts`
- Create: `src/features/articles/_internal/html.ts`, `html.test.ts`
- Create: `src/features/articles/_internal/category-slug.ts` (no zod: the admin client component imports it)
- Create: `src/features/articles/_internal/validation.ts`, `validation.test.ts`
- Create: `src/features/articles/_internal/paths.ts`, `paths.test.ts`
- Create: `src/features/articles/index.ts`, `src/features/articles/server.ts`
- Modify: `next.config.ts`, `package.json`, `package-lock.json`

**Interfaces:**
- Consumes: `stripHtml(html: string): string` from `@/shared/lib/utils/text`; `LOCALES`, `type Locale` from `@/shared/lib/i18n/config`.
- Produces, from `@/features/articles` (client-safe):
  - Types `ArticleType`, `ArticleStatus`, `CategoryText`, `AdminCategory`, `AdminTranslation`, `AdminArticle`, `AdminArticleRow`, `PublicCategory`, `PublicArticleLink`, `PublicArticle`, `PublicArticleResult`, `TocItem` (exact shapes in Step 2).
  - `decodeSlug(raw: string): string`, `articlePath(locale: Locale, slug: string): string`, `categoryPath(locale: Locale, slug: string): string`.
  - `slugifyLatin(text: string): string`, `CATEGORY_SLUG: RegExp`.
- Produces, from `@/features/articles/server` (server-only):
  - The same `decodeSlug`, `articlePath`, `categoryPath`: route handlers and Portal pages import them from here, never from `@/features/articles` (which also carries the admin client components).
  - `sanitizeHtml(html: string): string`, `toPlainText(html: string): string`, `makeExcerpt(excerpt: string | null, contentText: string): string | null`, `prepareArticle(raw: string): { html: string; toc: TocItem[] }`.
  - zod schemas `createCategoryInput`, `updateCategoryInput`, `reorderCategoriesInput`, `createArticleInput`, `updateArticleInput`, `articleListQuery`, `publicLocaleQuery`, `publicArticlesQuery`; their output types `CreateCategoryInput`, `UpdateCategoryInput`, `CreateArticleInput`, `UpdateArticleInput`, `TranslationInput`, `ArticleListQuery`; `cleanQuery(raw): Record<string, string>`.
- Produces, inside the feature only (`_internal/rules.ts`):
  - `resolveEnglishStatus(input: { currentEn: ArticleStatus | null; nextTh: ArticleStatus; requestedEn?: ArticleStatus }): { ok: true; en: ArticleStatus | null; cascaded: boolean } | { ok: false; code: "EN_NEEDS_TH_PUBLISHED" }`
  - `publishFields(previous: { publishedAt: Date | null } | null, status: ArticleStatus, now: Date)`: the `publishedAt`, `indexStatus`, `indexError` (and for a draft `indexedAt: null`) to write.
  - `pickTranslation<T extends { locale: Locale }>(published: readonly T[], locale: Locale): T | null`

- [ ] **Step 1: Install the sanitizer and keep it out of the server bundle**

```bash
npm install isomorphic-dompurify@^3.7.1
```

In `next.config.ts`, add one property after `distDir` (SRC's `next.config.ts` has the same line, for the same reason):

```ts
  // jsdom (inside isomorphic-dompurify) must be loaded by Node itself, not bundled.
  serverExternalPackages: ["isomorphic-dompurify", "jsdom"],
```

- [ ] **Step 2: Write the shared types**

`src/features/articles/_internal/types.ts`:

```ts
import type { Locale } from "@/shared/lib/i18n/config";

export type ArticleType = "FAQ" | "GUIDE";
export type ArticleStatus = "DRAFT" | "PUBLISHED";

export interface CategoryText {
  name: string;
  description: string | null;
}

/** A category as the admin pages and `/api/v1/admin/categories` show it. `en` is null when there is no English name. */
export interface AdminCategory {
  id: string;
  slug: string;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  th: CategoryText;
  en: CategoryText | null;
  articleCount: number;
}

/** One language of an article in the admin form. Dates are ISO strings. */
export interface AdminTranslation {
  title: string;
  slug: string;
  excerpt: string | null;
  content: string;
  status: ArticleStatus;
  publishedAt: string | null;
  updatedAt: string;
}

export interface AdminArticle {
  id: string;
  type: ArticleType;
  categoryId: string | null;
  sortOrder: number;
  viewCount: number;
  th: AdminTranslation;
  en: AdminTranslation | null;
  updatedAt: string;
}

/** A row of the admin article table. `category.name` is the Thai name. */
export interface AdminArticleRow {
  id: string;
  type: ArticleType;
  sortOrder: number;
  category: { id: string; name: string } | null;
  th: { title: string; status: ArticleStatus };
  en: { title: string; status: ArticleStatus } | null;
  updatedAt: string;
}

/** An active category on the Portal, in the visitor's language (the Thai name when there is no English one). */
export interface PublicCategory {
  id: string;
  slug: string;
  icon: string | null;
  name: string;
  description: string | null;
  articleCount: number;
}

/** A published article in a Portal list. `contentLocale` differs from the page language when /en shows Thai text. */
export interface PublicArticleLink {
  id: string;
  type: ArticleType;
  title: string;
  slug: string;
  excerpt: string | null;
  contentLocale: Locale;
  category: { slug: string; name: string } | null;
}

export interface TocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

/** A published article on its page. `html` is sanitized and its h2/h3 carry the ids in `toc`. */
export interface PublicArticle extends PublicArticleLink {
  categoryId: string | null;
  html: string;
  toc: TocItem[];
  publishedAt: string | null;
  updatedAt: string;
  /** the slug of each published language of this article */
  alternates: Partial<Record<Locale, string>>;
}

export type PublicArticleResult =
  | { kind: "found"; article: PublicArticle }
  | { kind: "redirect"; slug: string }
  | { kind: "missing" };
```

- [ ] **Step 3: Write the failing tests**

`src/features/articles/_internal/rules.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { pickTranslation, publishFields, resolveEnglishStatus } from "./rules";

describe("resolveEnglishStatus (spec §4)", () => {
  it("refuses to publish English while Thai is a draft", () => {
    expect(resolveEnglishStatus({ currentEn: null, nextTh: "DRAFT", requestedEn: "PUBLISHED" })).toEqual({
      ok: false,
      code: "EN_NEEDS_TH_PUBLISHED",
    });
    expect(resolveEnglishStatus({ currentEn: "PUBLISHED", nextTh: "DRAFT", requestedEn: "PUBLISHED" }).ok).toBe(false);
  });

  it("lets English be published with Thai, and stay a draft beside a published Thai", () => {
    expect(resolveEnglishStatus({ currentEn: "DRAFT", nextTh: "PUBLISHED", requestedEn: "PUBLISHED" })).toEqual({
      ok: true,
      en: "PUBLISHED",
      cascaded: false,
    });
    expect(resolveEnglishStatus({ currentEn: null, nextTh: "PUBLISHED", requestedEn: "DRAFT" })).toEqual({
      ok: true,
      en: "DRAFT",
      cascaded: false,
    });
  });

  it("sets a published English back to draft when Thai goes back to draft and English is not mentioned", () => {
    expect(resolveEnglishStatus({ currentEn: "PUBLISHED", nextTh: "DRAFT" })).toEqual({ ok: true, en: "DRAFT", cascaded: true });
  });

  it("leaves English as it is otherwise, including when there is none", () => {
    expect(resolveEnglishStatus({ currentEn: "PUBLISHED", nextTh: "PUBLISHED" })).toEqual({ ok: true, en: "PUBLISHED", cascaded: false });
    expect(resolveEnglishStatus({ currentEn: "DRAFT", nextTh: "DRAFT" })).toEqual({ ok: true, en: "DRAFT", cascaded: false });
    expect(resolveEnglishStatus({ currentEn: null, nextTh: "DRAFT" })).toEqual({ ok: true, en: null, cascaded: false });
  });
});

describe("publishFields", () => {
  const now = new Date("2026-12-09T10:00:00Z");
  const earlier = new Date("2026-01-01T00:00:00Z");

  it("stamps the first publication and queues the translation for indexing", () => {
    expect(publishFields(null, "PUBLISHED", now)).toEqual({ publishedAt: now, indexStatus: "PENDING", indexError: null });
  });

  it("keeps the first publication date on a later save", () => {
    expect(publishFields({ publishedAt: earlier }, "PUBLISHED", now).publishedAt).toBe(earlier);
  });

  it("clears the index state of a draft, and keeps the date it was first published", () => {
    expect(publishFields({ publishedAt: earlier }, "DRAFT", now)).toEqual({
      publishedAt: earlier,
      indexStatus: "NONE",
      indexError: null,
      indexedAt: null,
    });
    expect(publishFields(null, "DRAFT", now).publishedAt).toBeNull();
  });
});

describe("pickTranslation", () => {
  const th = { locale: "th" as const, title: "ไทย" };
  const en = { locale: "en" as const, title: "English" };

  it("returns the requested language when it is there", () => {
    expect(pickTranslation([th, en], "en")).toBe(en);
    expect(pickTranslation([th, en], "th")).toBe(th);
  });

  it("falls back to Thai, and to null when nothing is published", () => {
    expect(pickTranslation([th], "en")).toBe(th);
    expect(pickTranslation([], "en")).toBeNull();
  });
});
```

`src/features/articles/_internal/html.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { makeExcerpt, prepareArticle, sanitizeHtml, toPlainText } from "./html";

describe("sanitizeHtml", () => {
  it("keeps the editor's tags and Thai text", () => {
    const html = "<h2>หัวข้อ</h2><p>สวัสดี <strong>โลก</strong> <em>a</em> <u>b</u> <s>c</s></p><ul><li><p>หนึ่ง</p></li></ul><pre><code>x &lt; y</code></pre><hr>";
    expect(sanitizeHtml(html)).toBe(html);
  });

  it("removes scripts, event handlers, styles, ids and tags outside the list", () => {
    expect(sanitizeHtml("<p>ok<script>alert(1)</script></p>")).toBe("<p>ok</p>");
    expect(sanitizeHtml('<h2 id="x" style="color:red" onclick="a()">หัวข้อ</h2>')).toBe("<h2>หัวข้อ</h2>");
    expect(sanitizeHtml('<h2 data-x="1" aria-label="y">หัวข้อ</h2><p data-id="2">ก</p>')).toBe("<h2>หัวข้อ</h2><p>ก</p>");
    expect(sanitizeHtml('<img src="x" onerror="alert(1)"><iframe src="https://evil.example"></iframe><p>t</p>')).toBe("<p>t</p>");
    expect(sanitizeHtml("<h1>big</h1><table><tr><td>cell</td></tr></table>")).toBe("bigcell");
  });

  it("keeps safe links, opens web links in a new tab, and always sets rel", () => {
    const web = sanitizeHtml('<a href="https://chula.ac.th" target="_self">y</a>');
    expect(web).toContain('href="https://chula.ac.th"');
    expect(web).toContain('target="_blank"');
    expect(web).toContain('rel="noopener noreferrer"');

    const local = sanitizeHtml('<a href="/th/a/slug" target="_blank">z</a>');
    expect(local).toContain('href="/th/a/slug"');
    expect(local).not.toContain("target=");
    expect(sanitizeHtml('<a href="mailto:a@example.com">m</a>')).toContain('href="mailto:a@example.com"');
  });

  it("drops the address of a javascript: link and of a link to another host written as // or /\\", () => {
    expect(sanitizeHtml('<a href="javascript:alert(1)">x</a>')).not.toContain("href");
    expect(sanitizeHtml('<a href="//evil.example">w</a>')).not.toContain("href");
    expect(sanitizeHtml('<a href="/\\evil.example">w</a>')).not.toContain("href");
  });
});

describe("toPlainText", () => {
  it("returns the text of the HTML with entities decoded and blocks separated by one space", () => {
    expect(toPlainText("<p>a &amp; b</p><p>c&nbsp;d</p>")).toBe("a & b c d");
    expect(toPlainText("<p></p>")).toBe("");
  });
});

describe("makeExcerpt", () => {
  it("uses what staff typed", () => {
    expect(makeExcerpt("  คำโปรย ", "เนื้อหา")).toBe("คำโปรย");
  });

  it("falls back to the first 200 characters of the text, and to null when there is none", () => {
    expect(makeExcerpt(null, "ก".repeat(250))).toBe("ก".repeat(200));
    expect(makeExcerpt("", "สั้น")).toBe("สั้น");
    expect(makeExcerpt(null, "")).toBeNull();
  });
});

describe("prepareArticle", () => {
  it("gives each h2 and h3 an id and lists them", () => {
    const { html, toc } = prepareArticle("<h2>หนึ่ง</h2><p>a</p><h3>สอง &amp; <em>สาม</em></h3>");
    expect(html).toBe('<h2 id="sec-1">หนึ่ง</h2><p>a</p><h3 id="sec-2">สอง &amp; <em>สาม</em></h3>');
    expect(toc).toEqual([
      { id: "sec-1", text: "หนึ่ง", level: 2 },
      { id: "sec-2", text: "สอง & สาม", level: 3 },
    ]);
  });

  it("skips a heading without text", () => {
    expect(prepareArticle("<h2> </h2><h2>ก</h2>").toc).toEqual([{ id: "sec-1", text: "ก", level: 2 }]);
  });

  it("sanitizes again, whatever is stored", () => {
    expect(prepareArticle('<h2 onclick="x()">a</h2><script>alert(1)</script>').html).toBe('<h2 id="sec-1">a</h2>');
  });
});
```

`src/features/articles/_internal/validation.test.ts`:

```ts
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  articleListQuery,
  cleanQuery,
  createArticleInput,
  createCategoryInput,
  publicArticlesQuery,
  reorderCategoriesInput,
  updateArticleInput,
  updateCategoryInput,
} from "./validation";
import { slugifyLatin } from "./category-slug";

describe("slugifyLatin", () => {
  it("makes a lowercase Latin slug and drops everything else", () => {
    expect(slugifyLatin("  Student Registration & Fees  ")).toBe("student-registration-fees");
    expect(slugifyLatin("ทะเบียน Registration 2026")).toBe("registration-2026");
    expect(slugifyLatin("ภาษาไทยล้วน")).toBe("");
  });
});

describe("createCategoryInput", () => {
  it("needs a Latin slug and a Thai name; English is optional", () => {
    const parsed = createCategoryInput.parse({ slug: " Registration ", th: { name: " ทะเบียน " } });
    expect(parsed).toEqual({ slug: "registration", icon: null, isActive: true, th: { name: "ทะเบียน", description: null }, en: null });
    expect(createCategoryInput.safeParse({ slug: "ทะเบียน", th: { name: "ทะเบียน" } }).success).toBe(false);
    expect(createCategoryInput.safeParse({ slug: "a--b", th: { name: "ก" } }).success).toBe(false);
    expect(createCategoryInput.safeParse({ slug: "ok", th: { name: " " } }).success).toBe(false);
  });

  it("turns empty optional texts into null", () => {
    const parsed = createCategoryInput.parse({ slug: "x", icon: "", th: { name: "ก", description: "" }, en: { name: "A", description: " d " } });
    expect(parsed.icon).toBeNull();
    expect(parsed.th.description).toBeNull();
    expect(parsed.en).toEqual({ name: "A", description: "d" });
  });
});

describe("updateCategoryInput", () => {
  it("accepts partial changes, null to remove English, and refuses an empty body", () => {
    expect(updateCategoryInput.parse({ isActive: false })).toEqual({ isActive: false });
    expect(updateCategoryInput.parse({ en: null, icon: "" })).toEqual({ en: null, icon: null });
    expect(updateCategoryInput.safeParse({}).success).toBe(false);
    expect(updateCategoryInput.safeParse({ slug: "new-slug" }).success).toBe(false);
  });
});

describe("reorderCategoriesInput", () => {
  it("takes a list of uuids", () => {
    const ids = [randomUUID(), randomUUID()];
    expect(reorderCategoriesInput.parse({ ids })).toEqual({ ids });
    expect(reorderCategoriesInput.safeParse({ ids: ["x"] }).success).toBe(false);
    expect(reorderCategoriesInput.safeParse({ ids: [] }).success).toBe(false);
  });
});

describe("createArticleInput", () => {
  it("fills the defaults and leaves the status to the service when it is not given", () => {
    expect(createArticleInput.parse({ th: { title: " หัวข้อ ", content: "<p>x</p>" } })).toEqual({
      type: "FAQ",
      categoryId: null,
      sortOrder: 0,
      th: { title: "หัวข้อ", excerpt: null, content: "<p>x</p>" },
      en: null,
    });
  });

  it("needs a Thai title, and refuses an unknown type or status", () => {
    expect(createArticleInput.safeParse({ th: { title: " ", content: "" } }).success).toBe(false);
    expect(createArticleInput.safeParse({ en: { title: "E", content: "" } }).success).toBe(false);
    expect(createArticleInput.safeParse({ type: "NEWS", th: { title: "ก", content: "" } }).success).toBe(false);
    expect(createArticleInput.safeParse({ th: { title: "ก", content: "", status: "ARCHIVED" } }).success).toBe(false);
  });
});

describe("updateArticleInput", () => {
  it("accepts partial changes and null to remove English, and refuses an empty body", () => {
    expect(updateArticleInput.parse({ sortOrder: 3 })).toEqual({ sortOrder: 3 });
    expect(updateArticleInput.parse({ en: null, categoryId: null })).toEqual({ en: null, categoryId: null });
    expect(updateArticleInput.safeParse({}).success).toBe(false);
    expect(updateArticleInput.safeParse({ sortOrder: -1 }).success).toBe(false);
  });
});

describe("cleanQuery and articleListQuery", () => {
  it("drops empty values, takes the first of a repeated one, and fills paging defaults", () => {
    const cleaned = cleanQuery({ status: "", type: "GUIDE", categoryId: ["none", "x"], page: undefined });
    expect(cleaned).toEqual({ type: "GUIDE", categoryId: "none" });
    expect(articleListQuery.parse(cleaned)).toEqual({ type: "GUIDE", categoryId: "none", page: 1, perPage: 20 });
  });

  it("reads URLSearchParams and coerces numbers", () => {
    expect(articleListQuery.parse(cleanQuery(new URLSearchParams("status=DRAFT&page=2&perPage=5")))).toEqual({
      status: "DRAFT",
      page: 2,
      perPage: 5,
    });
    expect(articleListQuery.safeParse({ perPage: "500" }).success).toBe(false);
  });
});

describe("publicArticlesQuery", () => {
  it("defaults to Thai and refuses another language", () => {
    expect(publicArticlesQuery.parse({})).toEqual({ locale: "th" });
    expect(publicArticlesQuery.parse({ locale: "en", category: "registration", type: "FAQ" })).toEqual({
      locale: "en",
      category: "registration",
      type: "FAQ",
    });
    expect(publicArticlesQuery.safeParse({ locale: "fr" }).success).toBe(false);
  });
});
```

`src/features/articles/_internal/paths.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { articlePath, categoryPath, decodeSlug } from "./paths";

describe("paths", () => {
  it("builds encoded Portal paths", () => {
    expect(articlePath("en", "how-to-enrol-ab12cd")).toBe("/en/a/how-to-enrol-ab12cd");
    expect(articlePath("th", "วิธี-ab12cd")).toBe("/th/a/%E0%B8%A7%E0%B8%B4%E0%B8%98%E0%B8%B5-ab12cd");
    expect(categoryPath("th", "registration")).toBe("/th/c/registration");
  });

  it("decodes the percent-encoded params Next passes, and leaves decoded or broken input alone", () => {
    expect(decodeSlug("%E0%B8%A7%E0%B8%B4%E0%B8%98%E0%B8%B5-ab12cd")).toBe("วิธี-ab12cd");
    expect(decodeSlug("วิธี-ab12cd")).toBe("วิธี-ab12cd");
    expect(decodeSlug("%E0%B8")).toBe("%E0%B8");
  });
});
```

Run: `npx vitest run src/features/articles`
Expected: FAIL. None of `./rules`, `./html`, `./validation`, `./paths` exists.

- [ ] **Step 4: Implement the rules**

`src/features/articles/_internal/rules.ts`:

```ts
import type { Locale } from "@/shared/lib/i18n/config";
import type { ArticleStatus } from "./types";

export type EnglishStatus =
  | { ok: true; en: ArticleStatus | null; cascaded: boolean }
  | { ok: false; code: "EN_NEEDS_TH_PUBLISHED" };

/**
 * The two-language rule (spec §4). English may be published only while Thai is published. When Thai goes back to draft
 * and the request says nothing about English, a published English goes back to draft with it (`cascaded`).
 * `currentEn` is null when the article has no English translation; `requestedEn` is undefined when the request does
 * not set an English status.
 */
export function resolveEnglishStatus(input: {
  currentEn: ArticleStatus | null;
  nextTh: ArticleStatus;
  requestedEn?: ArticleStatus;
}): EnglishStatus {
  const { currentEn, nextTh, requestedEn } = input;
  if (requestedEn === "PUBLISHED" && nextTh !== "PUBLISHED") return { ok: false, code: "EN_NEEDS_TH_PUBLISHED" };
  if (requestedEn !== undefined) return { ok: true, en: requestedEn, cascaded: false };
  if (currentEn === "PUBLISHED" && nextTh === "DRAFT") return { ok: true, en: "DRAFT", cascaded: true };
  return { ok: true, en: currentEn, cascaded: false };
}

/**
 * The publication and index columns to write when a translation is saved with `status` (spec §4, §8).
 * Published: waiting for the index (plan 1D runs it). Draft: not indexed. `publishedAt` is the first publication.
 */
export function publishFields(previous: { publishedAt: Date | null } | null, status: ArticleStatus, now: Date) {
  const publishedAt = previous?.publishedAt ?? (status === "PUBLISHED" ? now : null);
  return status === "PUBLISHED"
    ? { publishedAt, indexStatus: "PENDING" as const, indexError: null }
    : { publishedAt, indexStatus: "NONE" as const, indexError: null, indexedAt: null };
}

/** From an article's published translations: the one in `locale`, else the Thai one (spec §4, §6), else null. */
export function pickTranslation<T extends { locale: Locale }>(published: readonly T[], locale: Locale): T | null {
  return published.find((t) => t.locale === locale) ?? published.find((t) => t.locale === "th") ?? null;
}
```

- [ ] **Step 5: Implement the HTML functions**

`src/features/articles/_internal/html.ts`:

```ts
import "server-only";
import DOMPurify from "isomorphic-dompurify";
import { stripHtml } from "@/shared/lib/utils/text";
import type { TocItem } from "./types";

/** What the editor can produce (TipTap StarterKit with headings 2 and 3), plus h4 for pasted text. Nothing else is stored. */
const ALLOWED_TAGS = ["p", "br", "strong", "em", "u", "s", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "code", "pre", "hr", "a"];
const ALLOWED_ATTR = ["href", "target", "rel"];
/** http(s), mailto, a path on this site or an anchor. Browsers read `/\` like `//` (another host), so neither may follow the first slash. */
const ALLOWED_URI = /^(?:https?:|mailto:|\/(?![\/\\])|#)/i;

let hooked = false;

/** Every link: never leaks the opener; web links open in a new tab, site links in the same one. */
function purifier() {
  if (!hooked) {
    // In development this module is evaluated again on reload while DOMPurify stays loaded: start from no hooks.
    DOMPurify.removeHooks("afterSanitizeAttributes");
    DOMPurify.addHook("afterSanitizeAttributes", (node) => {
      if (node.tagName !== "A") return;
      node.setAttribute("rel", "noopener noreferrer");
      if (/^https?:/i.test(node.getAttribute("href") ?? "")) node.setAttribute("target", "_blank");
      else node.removeAttribute("target");
    });
    hooked = true;
  }
  return DOMPurify;
}

/** Spec §10: article HTML passes through here before it is saved and again before it is shown. */
export function sanitizeHtml(html: string): string {
  // DOMPurify lets data-* and aria-* through unless told not to; article HTML carries only the three attributes above.
  return purifier().sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP: ALLOWED_URI,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
}

/** The plain text of sanitized HTML: the `contentText` column (spec §4). */
export function toPlainText(html: string): string {
  return stripHtml(html);
}

/** The excerpt to show: what staff typed, else the first 200 characters of the text (spec §4), else null. */
export function makeExcerpt(excerpt: string | null, contentText: string): string | null {
  const typed = excerpt?.trim();
  if (typed) return typed;
  return Array.from(contentText).slice(0, 200).join("") || null;
}

/**
 * Stored HTML made ready for the article page: sanitized again, with an id on each h2/h3 that has text, and the table
 * of contents those ids feed. Sanitized headings carry no attributes, so the pattern below matches all of them.
 */
export function prepareArticle(raw: string): { html: string; toc: TocItem[] } {
  const toc: TocItem[] = [];
  const html = sanitizeHtml(raw).replace(/<(h[23])>([\s\S]*?)<\/\1>/g, (whole, tag: string, inner: string) => {
    const text = stripHtml(inner);
    if (!text) return whole;
    const id = `sec-${toc.length + 1}`;
    toc.push({ id, text, level: tag === "h2" ? 2 : 3 });
    return `<${tag} id="${id}">${inner}</${tag}>`;
  });
  return { html, toc };
}
```

Note for the test "skips a heading without text": the empty `<h2> </h2>` stays in `html` without an id; the test only checks `toc`.

- [ ] **Step 6: Implement validation and paths**

`src/features/articles/_internal/category-slug.ts`:

```ts
/** A category slug: Latin letters and digits in hyphen-separated groups. One slug serves both languages (spec §4). */
export const CATEGORY_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A slug suggestion from an English name. Thai letters are dropped, so a Thai-only name gives "". */
export function slugifyLatin(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/, "");
}
```

`src/features/articles/_internal/validation.ts`:

```ts
import { z } from "zod";
import { LOCALES } from "@/shared/lib/i18n/config";
import { CATEGORY_SLUG } from "./category-slug";

const emptyToNull = (value: string | null | undefined) => value || null;

const categoryText = z.object({
  name: z.string().trim().min(1).max(255),
  description: z.string().trim().max(2000).nullish().transform(emptyToNull),
});

export const createCategoryInput = z.object({
  slug: z.string().trim().toLowerCase().min(1).max(100).regex(CATEGORY_SLUG),
  icon: z.string().trim().max(50).nullish().transform(emptyToNull),
  isActive: z.boolean().default(true),
  th: categoryText,
  en: categoryText.nullish().transform((value) => value ?? null),
});

/** `en: null` removes the English name. The slug is not here: it never changes (plan decision 8). */
export const updateCategoryInput = z
  .strictObject({
    icon: z.string().trim().max(50).nullable().transform(emptyToNull).optional(),
    isActive: z.boolean().optional(),
    th: categoryText.optional(),
    en: categoryText.nullable().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), { message: "nothing to update" });

/** Every category id, in the order they should appear. */
export const reorderCategoriesInput = z.object({ ids: z.array(z.uuid()).min(1).max(500) });

const status = z.enum(["DRAFT", "PUBLISHED"]);
const type = z.enum(["FAQ", "GUIDE"]);
const sortOrder = z.number().int().min(0).max(100_000);

/** One language of an article. Without `status` a new translation is a draft and an existing one keeps its status. */
const translationInput = z.object({
  title: z.string().trim().min(1).max(500),
  excerpt: z.string().trim().max(500).nullish().transform(emptyToNull),
  content: z.string().max(200_000),
  status: status.optional(),
});

export const createArticleInput = z.object({
  type: type.default("FAQ"),
  categoryId: z.uuid().nullish().transform((value) => value ?? null),
  sortOrder: sortOrder.default(0),
  th: translationInput,
  en: translationInput.nullish().transform((value) => value ?? null),
});

/** `en: null` deletes the English translation. `categoryId: null` takes the article out of its category. */
export const updateArticleInput = z
  .object({
    type: type.optional(),
    categoryId: z.uuid().nullable().optional(),
    sortOrder: sortOrder.optional(),
    th: translationInput.optional(),
    en: translationInput.nullable().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), { message: "nothing to update" });

export const articleListQuery = z.object({
  status: status.optional(),
  type: type.optional(),
  categoryId: z.union([z.uuid(), z.literal("none")]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
});

export const publicLocaleQuery = z.object({ locale: z.enum(LOCALES).default("th") });
export const publicArticlesQuery = z.object({
  locale: z.enum(LOCALES).default("th"),
  category: z.string().max(100).optional(),
  type: type.optional(),
});

export type CreateCategoryInput = z.infer<typeof createCategoryInput>;
export type UpdateCategoryInput = z.infer<typeof updateCategoryInput>;
export type TranslationInput = z.infer<typeof translationInput>;
export type CreateArticleInput = z.infer<typeof createArticleInput>;
export type UpdateArticleInput = z.infer<typeof updateArticleInput>;
export type ArticleListQuery = z.infer<typeof articleListQuery>;

/** Query parameters without empty values (`?status=&type=FAQ` from a filter form), first value of a repeated one. */
export function cleanQuery(raw: URLSearchParams | Record<string, string | string[] | undefined>): Record<string, string> {
  const entries: Array<[string, string | undefined]> =
    raw instanceof URLSearchParams
      ? [...raw.entries()].reverse()
      : Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]);
  const out: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (typeof value === "string" && value !== "") out[key] = value;
  }
  return out;
}
```

(`[...raw.entries()].reverse()` makes the first of a repeated URL parameter win, like the array branch.)

`src/features/articles/_internal/paths.ts`:

```ts
import type { Locale } from "@/shared/lib/i18n/config";

/**
 * Next 16 passes dynamic route params percent-encoded (a Thai slug arrives as `%E0%B8…`). Slugs never contain `%`,
 * so decoding an already-decoded slug changes nothing, and input that cannot be decoded is returned as it is.
 */
export function decodeSlug(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function articlePath(locale: Locale, slug: string): string {
  return `/${locale}/a/${encodeURIComponent(slug)}`;
}

export function categoryPath(locale: Locale, slug: string): string {
  return `/${locale}/c/${encodeURIComponent(slug)}`;
}
```

- [ ] **Step 7: Write the two faces of the feature**

`src/features/articles/index.ts`:

```ts
/** The client-safe face of the articles feature (categories and articles). */
export type {
  AdminArticle,
  AdminArticleRow,
  AdminCategory,
  AdminTranslation,
  ArticleStatus,
  ArticleType,
  CategoryText,
  PublicArticle,
  PublicArticleLink,
  PublicArticleResult,
  PublicCategory,
  TocItem,
} from "./_internal/types";
export { articlePath, categoryPath, decodeSlug } from "./_internal/paths";
export { CATEGORY_SLUG, slugifyLatin } from "./_internal/category-slug";
```

`src/features/articles/server.ts`:

```ts
import "server-only";

/** The server-only face of the articles feature. Other code imports from here, never from _internal. */
export { makeExcerpt, prepareArticle, sanitizeHtml, toPlainText } from "./_internal/html";
// Server code (route handlers, Portal pages) takes the path helpers from here, not from index.ts: index.ts also exports
// the admin client components, and importing it would pull the editor into the Portal's and the db tests' module graph.
export { articlePath, categoryPath, decodeSlug } from "./_internal/paths";
export {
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
  type CreateArticleInput,
  type CreateCategoryInput,
  type TranslationInput,
  type UpdateArticleInput,
  type UpdateCategoryInput,
} from "./_internal/validation";
```

- [ ] **Step 8: Run the tests**

Run: `npx vitest run src/features/articles`
Expected: PASS, 4 files, +32 tests (9 rules, 10 html, 11 validation, 2 paths).

If the "keeps the editor's tags" test fails only on how jsdom writes `<hr>` or `&nbsp;`, fix the expected string in the test to what `sanitizeHtml` returns; the security tests below it must pass as written.

Run: `npm run check`
Expected: clean.

- [ ] **Step 9: Commit**

```bash
git add package.json package-lock.json next.config.ts src/features/articles
git commit -m "feat(articles): two-language status rule, HTML sanitizer and input validation"
```

---

### Task 5: Categories: service and admin API

**Files:**
- Create: `src/features/articles/_internal/category.service.ts`
- Create: `src/app/api/v1/admin/categories/route.ts`, `src/app/api/v1/admin/categories/[id]/route.ts`, `src/app/api/v1/admin/categories/reorder/route.ts`
- Create: `tests/db/content-helpers.ts`
- Modify: `src/features/articles/server.ts`
- Test: `tests/db/categories.db.test.ts`

**Interfaces:**
- Consumes: `createCategoryInput`, `updateCategoryInput`, `reorderCategoriesInput`, `CreateCategoryInput`, `UpdateCategoryInput`, `AdminCategory` (Task 4); `readJson` (Task 2); `requireRole`, `STAFF_ROLES` from `@/features/auth/server`; `assertSameOrigin` from `@/shared/lib/http/origin`; `ok`, `okEmpty` from `@/shared/lib/utils/api-response`; `AppError`, `errors`, `handleApiError` from `@/shared/lib/utils/errors`; `prisma` from `@/shared/lib/infra/prisma`.
- Produces, from `@/features/articles/server`:
  - `listCategories(): Promise<AdminCategory[]>` (by `sortOrder`, then creation time)
  - `createCategory(input: CreateCategoryInput): Promise<AdminCategory>` (409 `SLUG_TAKEN`)
  - `updateCategory(id: string, input: UpdateCategoryInput): Promise<AdminCategory>` (404, also for an id that is not a uuid; a changed Thai or English name sets `indexStatus = PENDING` on the published translations of its articles)
  - `deleteCategory(id: string): Promise<void>` (404; never blocked: its articles keep existing with no category, and their published translations get `indexStatus = PENDING`)
  - `reorderCategories(ids: string[]): Promise<AdminCategory[]>` (409 `REORDER_MISMATCH` unless `ids` is every category exactly once)
- Produces, HTTP (all STAFF/ADMIN):
  - `GET /api/v1/admin/categories` → `ok(AdminCategory[])`
  - `POST /api/v1/admin/categories` body `createCategoryInput` → 201 `ok(AdminCategory)`
  - `PATCH /api/v1/admin/categories/[id]` body `updateCategoryInput` → `ok(AdminCategory)`
  - `DELETE /api/v1/admin/categories/[id]` → `okEmpty()`
  - `POST /api/v1/admin/categories/reorder` body `{ ids: string[] }` → `ok(AdminCategory[])`
- Produces, for db tests (`tests/db/content-helpers.ts`): `resetContent()`, `signedIn(role): Promise<{ cookie: string; userId: string }>`, `apiRequest(method, path, opts?)`, `ctx(params)`.

- [ ] **Step 1: Write the db test helpers**

`tests/db/content-helpers.ts`:

```ts
import { auth } from "@/features/auth/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { BASE, authRequest, cookiesOf, createCredentialUser } from "./auth-helpers";

const CONTENT_TABLES =
  '"users", "sessions", "accounts", "verifications", "rate_limits", "article_chunks", "article_translations", "articles", "category_translations", "categories"';

export async function resetContent(): Promise<void> {
  await prisma.$executeRawUnsafe(`TRUNCATE ${CONTENT_TABLES} CASCADE`);
}

/**
 * Creates an account with this role and signs it in. The test file that imports this must mock "better-auth/next-js"
 * the way tests/db/account-api.db.test.ts does, before its imports.
 */
export async function signedIn(role: "USER" | "STAFF" | "ADMIN"): Promise<{ cookie: string; userId: string }> {
  const email = `${role.toLowerCase()}@example.com`;
  const user = await createCredentialUser({ email, password: "a-long-password-1", role });
  const res = await auth.handler(authRequest("/sign-in/email", { body: { email, password: "a-long-password-1" } }));
  return { cookie: cookiesOf(res), userId: user.id };
}

/** A request to an API route. Requests that change data carry the app's own Origin unless `origin` says otherwise (null: none). */
export function apiRequest(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  opts: { cookie?: string; body?: unknown; rawBody?: string; origin?: string | null } = {},
): Request {
  const headers: Record<string, string> = {};
  if (opts.cookie) headers.cookie = opts.cookie;
  const origin = opts.origin === undefined ? BASE : opts.origin;
  if (origin && method !== "GET") headers.origin = origin;
  const body = opts.rawBody ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body));
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request(`${BASE}${path}`, { method, headers, body });
}

/** The second argument of a dynamic route handler. */
export function ctx<T extends Record<string, string>>(params: T): { params: Promise<T> } {
  return { params: Promise.resolve(params) };
}
```

- [ ] **Step 2: Write the failing db test**

`tests/db/categories.db.test.ts`:

```ts
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as listRoute, POST as createRoute } from "@/app/api/v1/admin/categories/route";
import { DELETE as deleteRoute, PATCH as patchRoute } from "@/app/api/v1/admin/categories/[id]/route";
import { POST as reorderRoute } from "@/app/api/v1/admin/categories/reorder/route";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";

const PATH = "/api/v1/admin/categories";

beforeEach(resetContent);

afterAll(async () => {
  await prisma.$disconnect();
});

async function create(cookie: string, body: unknown) {
  return createRoute(apiRequest("POST", PATH, { cookie, body }));
}

describe("access to /api/v1/admin/categories", () => {
  it("answers 401 without a session and 403 to a USER, on every handler", async () => {
    const id = randomUUID();
    expect((await listRoute(apiRequest("GET", PATH))).status).toBe(401);
    expect((await createRoute(apiRequest("POST", PATH, { body: {} }))).status).toBe(401);
    expect((await patchRoute(apiRequest("PATCH", `${PATH}/${id}`, { body: {} }), ctx({ id }))).status).toBe(401);
    expect((await deleteRoute(apiRequest("DELETE", `${PATH}/${id}`), ctx({ id }))).status).toBe(401);
    expect((await reorderRoute(apiRequest("POST", `${PATH}/reorder`, { body: {} }))).status).toBe(401);

    const { cookie } = await signedIn("USER");
    expect((await listRoute(apiRequest("GET", PATH, { cookie }))).status).toBe(403);
    expect((await create(cookie, { slug: "x", th: { name: "ก" } })).status).toBe(403);
    expect(await prisma.category.count()).toBe(0);
  });

  it("refuses a request from another origin (403), a body that is not JSON (400) and a bad slug (422)", async () => {
    const { cookie } = await signedIn("STAFF");
    const body = { slug: "ok", th: { name: "ก" } };
    expect((await createRoute(apiRequest("POST", PATH, { cookie, body, origin: "https://evil.example" }))).status).toBe(403);
    expect((await createRoute(apiRequest("POST", PATH, { cookie, body, origin: null }))).status).toBe(403);
    expect((await createRoute(apiRequest("POST", PATH, { cookie, rawBody: "{nope" }))).status).toBe(400);
    const invalid = await create(cookie, { slug: "ทะเบียน", th: { name: "ก" } });
    expect(invalid.status).toBe(422);
    expect(await invalid.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    expect(await prisma.category.count()).toBe(0);
  });
});

describe("categories", () => {
  it("creates a category with both names and lists it in creation order", async () => {
    const { cookie } = await signedIn("STAFF");
    const res = await create(cookie, {
      slug: "registration",
      icon: "R",
      th: { name: "ทะเบียน", description: "การลงทะเบียนเรียน" },
      en: { name: "Registration" },
    });
    expect(res.status).toBe(201);
    expect((await res.json()).data).toMatchObject({
      slug: "registration",
      icon: "R",
      sortOrder: 0,
      isActive: true,
      th: { name: "ทะเบียน", description: "การลงทะเบียนเรียน" },
      en: { name: "Registration", description: null },
      articleCount: 0,
    });
    await create(cookie, { slug: "fees", th: { name: "ค่าธรรมเนียม" } });

    const list = (await (await listRoute(apiRequest("GET", PATH, { cookie }))).json()).data;
    expect(list.map((c: { slug: string; sortOrder: number }) => [c.slug, c.sortOrder])).toEqual([
      ["registration", 0],
      ["fees", 1],
    ]);
    expect(list[1].en).toBeNull();
  });

  it("answers 409 SLUG_TAKEN for a slug that exists", async () => {
    const { cookie } = await signedIn("ADMIN");
    await create(cookie, { slug: "fees", th: { name: "ค่าธรรมเนียม" } });
    const res = await create(cookie, { slug: "fees", th: { name: "อีกหมวด" } });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "SLUG_TAKEN" } });
  });

  it("changes names, removes the English name, hides the category, and keeps the slug", async () => {
    const { cookie } = await signedIn("STAFF");
    const { id } = (await (await create(cookie, { slug: "fees", th: { name: "ค่าเทอม" }, en: { name: "Fees" } })).json()).data;

    const renamed = await patchRoute(
      apiRequest("PATCH", `${PATH}/${id}`, { cookie, body: { th: { name: "ค่าธรรมเนียม" }, en: null, isActive: false, icon: "฿" } }),
      ctx({ id }),
    );
    expect(renamed.status).toBe(200);
    expect((await renamed.json()).data).toMatchObject({
      slug: "fees",
      icon: "฿",
      isActive: false,
      th: { name: "ค่าธรรมเนียม", description: null },
      en: null,
    });

    const withEnglish = await patchRoute(apiRequest("PATCH", `${PATH}/${id}`, { cookie, body: { en: { name: "Fees" } } }), ctx({ id }));
    expect((await withEnglish.json()).data).toMatchObject({ th: { name: "ค่าธรรมเนียม" }, en: { name: "Fees" }, isActive: false });

    const slugChange = await patchRoute(apiRequest("PATCH", `${PATH}/${id}`, { cookie, body: { slug: "other" } }), ctx({ id }));
    expect(slugChange.status).toBe(422);
  });

  it("answers 404 for an unknown id and for an id that is not a uuid", async () => {
    const { cookie } = await signedIn("STAFF");
    const unknown = randomUUID();
    const body = { isActive: false };
    expect((await patchRoute(apiRequest("PATCH", `${PATH}/${unknown}`, { cookie, body }), ctx({ id: unknown }))).status).toBe(404);
    expect((await patchRoute(apiRequest("PATCH", `${PATH}/nope`, { cookie, body }), ctx({ id: "nope" }))).status).toBe(404);
    expect((await deleteRoute(apiRequest("DELETE", `${PATH}/${unknown}`, { cookie }), ctx({ id: unknown }))).status).toBe(404);
  });

  it("reorders when given every id once, and answers 409 REORDER_MISMATCH otherwise", async () => {
    const { cookie } = await signedIn("STAFF");
    const ids: string[] = [];
    for (const slug of ["a", "b", "c"]) ids.push((await (await create(cookie, { slug, th: { name: slug } })).json()).data.id);

    const res = await reorderRoute(apiRequest("POST", `${PATH}/reorder`, { cookie, body: { ids: [ids[2], ids[0], ids[1]] } }));
    expect(res.status).toBe(200);
    expect((await res.json()).data.map((c: { slug: string }) => c.slug)).toEqual(["c", "a", "b"]);

    const partial = await reorderRoute(apiRequest("POST", `${PATH}/reorder`, { cookie, body: { ids: [ids[0], ids[1]] } }));
    expect(partial.status).toBe(409);
    expect(await partial.json()).toMatchObject({ error: { code: "REORDER_MISMATCH" } });
    const repeated = await reorderRoute(apiRequest("POST", `${PATH}/reorder`, { cookie, body: { ids: [ids[0], ids[0], ids[1]] } }));
    expect(repeated.status).toBe(409);
  });

  it("queues the published articles of a renamed or deleted category for the index again, and nothing for other changes", async () => {
    const { cookie } = await signedIn("STAFF");
    const { id } = (await (await create(cookie, { slug: "fees", th: { name: "ค่าเทอม" } })).json()).data;
    const article = await prisma.article.create({
      data: {
        categoryId: id,
        translations: {
          create: [
            { locale: "th", title: "ไทย", slug: "th-ready", content: "<p>ก</p>", contentText: "ก", status: "PUBLISHED", indexStatus: "READY" },
            { locale: "en", title: "Draft", slug: "en-draft", content: "", contentText: "", status: "DRAFT" },
          ],
        },
      },
    });
    const state = async (locale: "th" | "en") =>
      (await prisma.articleTranslation.findUniqueOrThrow({ where: { articleId_locale: { articleId: article.id, locale } } })).indexStatus;
    const markReady = () =>
      prisma.articleTranslation.updateMany({ where: { articleId: article.id, locale: "th" }, data: { indexStatus: "READY" } });
    const patchCategory = (body: unknown) => patchRoute(apiRequest("PATCH", `${PATH}/${id}`, { cookie, body }), ctx({ id }));

    // Same name, another icon, hidden: the chunks are still right.
    await patchCategory({ icon: "฿", isActive: false, th: { name: "ค่าเทอม" } });
    expect(await state("th")).toBe("READY");

    await patchCategory({ th: { name: "ค่าธรรมเนียม" } });
    expect([await state("th"), await state("en")]).toEqual(["PENDING", "NONE"]);

    await markReady();
    await patchCategory({ en: { name: "Fees" } });
    expect(await state("th")).toBe("PENDING");

    await markReady();
    expect((await deleteRoute(apiRequest("DELETE", `${PATH}/${id}`, { cookie }), ctx({ id }))).status).toBe(200);
    expect(await state("th")).toBe("PENDING");
  });

  it("deletes a category and leaves its articles without one", async () => {
    const { cookie } = await signedIn("STAFF");
    const { id } = (await (await create(cookie, { slug: "fees", th: { name: "ค่าธรรมเนียม" } })).json()).data;
    const article = await prisma.article.create({ data: { categoryId: id } });

    const list = (await (await listRoute(apiRequest("GET", PATH, { cookie }))).json()).data;
    expect(list[0].articleCount).toBe(1);

    const res = await deleteRoute(apiRequest("DELETE", `${PATH}/${id}`, { cookie }), ctx({ id }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(await prisma.category.count()).toBe(0);
    expect(await prisma.categoryTranslation.count()).toBe(0);
    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).categoryId).toBeNull();
  });
});
```

Run: `npm run test:db -- tests/db/categories.db.test.ts`
Expected: FAIL. The three route modules do not exist.

- [ ] **Step 3: Write the service**

`src/features/articles/_internal/category.service.ts`:

```ts
import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma";
import { prisma } from "@/shared/lib/infra/prisma";
import { AppError, errors } from "@/shared/lib/utils/errors";
import type { AdminCategory, CategoryText } from "./types";
import type { CreateCategoryInput, UpdateCategoryInput } from "./validation";

const INCLUDE = { translations: true, _count: { select: { articles: true } } } satisfies Prisma.CategoryInclude;
type Row = Prisma.CategoryGetPayload<{ include: typeof INCLUDE }>;

function toAdminCategory(row: Row): AdminCategory {
  const text = (locale: "th" | "en"): CategoryText | null => {
    const translation = row.translations.find((t) => t.locale === locale);
    return translation ? { name: translation.name, description: translation.description } : null;
  };
  return {
    id: row.id,
    slug: row.slug,
    icon: row.icon,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    // Every category is created with a Thai name; the slug stands in only if a row was damaged by hand.
    th: text("th") ?? { name: row.slug, description: null },
    en: text("en"),
    articleCount: row._count.articles,
  };
}

/** Prisma P2002: a unique constraint failed. */
function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
}

export async function listCategories(): Promise<AdminCategory[]> {
  const rows = await prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], include: INCLUDE });
  return rows.map(toAdminCategory);
}

/** A new category goes to the end of the list. */
export async function createCategory(input: CreateCategoryInput): Promise<AdminCategory> {
  const last = await prisma.category.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  try {
    const row = await prisma.category.create({
      data: {
        slug: input.slug,
        icon: input.icon,
        isActive: input.isActive,
        sortOrder: (last?.sortOrder ?? -1) + 1,
        translations: {
          create: [{ locale: "th" as const, ...input.th }, ...(input.en ? [{ locale: "en" as const, ...input.en }] : [])],
        },
      },
      include: INCLUDE,
    });
    return toAdminCategory(row);
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError("SLUG_TAKEN", "slug นี้ถูกใช้แล้ว", 409);
    throw error;
  }
}

/**
 * Every chunk of an article starts with its category's name (spec §8 step 3). When that name changes or goes away, the
 * published translations of the category's articles wait for the index again; plan 1D's sweep picks them up.
 */
async function queueReindex(tx: Prisma.TransactionClient, categoryId: string): Promise<void> {
  await tx.articleTranslation.updateMany({
    where: { status: "PUBLISHED", article: { categoryId } },
    data: { indexStatus: "PENDING", indexError: null },
  });
}

async function findExisting(id: string) {
  // An id that is not a uuid is "no such category", not a database error.
  if (!z.uuid().safeParse(id).success) throw errors.notFound("ไม่พบหมวดหมู่");
  const existing = await prisma.category.findUnique({ where: { id }, select: { translations: { select: { locale: true, name: true } } } });
  if (!existing) throw errors.notFound("ไม่พบหมวดหมู่");
  return existing;
}

export async function updateCategory(id: string, input: UpdateCategoryInput): Promise<AdminCategory> {
  const existing = await findExisting(id);
  const nameOf = (locale: "th" | "en") => existing.translations.find((t) => t.locale === locale)?.name ?? null;
  const renamed =
    (input.th !== undefined && input.th.name !== nameOf("th")) ||
    (input.en !== undefined && (input.en?.name ?? null) !== nameOf("en"));

  const row = await prisma.$transaction(async (tx) => {
    if (input.th) {
      await tx.categoryTranslation.upsert({
        where: { categoryId_locale: { categoryId: id, locale: "th" } },
        create: { categoryId: id, locale: "th", ...input.th },
        update: input.th,
      });
    }
    if (input.en === null) {
      await tx.categoryTranslation.deleteMany({ where: { categoryId: id, locale: "en" } });
    } else if (input.en) {
      await tx.categoryTranslation.upsert({
        where: { categoryId_locale: { categoryId: id, locale: "en" } },
        create: { categoryId: id, locale: "en", ...input.en },
        update: input.en,
      });
    }
    if (renamed) await queueReindex(tx, id);
    return tx.category.update({
      where: { id },
      data: {
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: INCLUDE,
    });
  });
  return toAdminCategory(row);
}

/**
 * Deleting is allowed while the category has articles: they keep existing with categoryId null (ON DELETE SET NULL),
 * and their published translations are queued for the index again, because their chunks still name the category.
 */
export async function deleteCategory(id: string): Promise<void> {
  await findExisting(id);
  await prisma.$transaction(async (tx) => {
    await queueReindex(tx, id);
    await tx.category.delete({ where: { id } });
  });
}

/** `ids` is every category exactly once, in the new order. A stale list (someone added or deleted one) is refused. */
export async function reorderCategories(ids: string[]): Promise<AdminCategory[]> {
  const known = new Set((await prisma.category.findMany({ select: { id: true } })).map((category) => category.id));
  const complete = ids.length === known.size && new Set(ids).size === ids.length && ids.every((id) => known.has(id));
  if (!complete) throw new AppError("REORDER_MISMATCH", "รายการหมวดหมู่เปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่", 409);

  await prisma.$transaction(ids.map((id, index) => prisma.category.update({ where: { id }, data: { sortOrder: index } })));
  return listCategories();
}
```

In `src/features/articles/server.ts`, add:

```ts
export { createCategory, deleteCategory, listCategories, reorderCategories, updateCategory } from "./_internal/category.service";
```

- [ ] **Step 4: Write the route handlers**

`src/app/api/v1/admin/categories/route.ts`:

```ts
import { createCategory, createCategoryInput, listCategories } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Every category, hidden ones included, in display order. */
export async function GET(request: Request) {
  try {
    await requireRole(STAFF_ROLES, request.headers);
    return ok(await listCategories());
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const input = createCategoryInput.parse(await readJson(request));
    return ok(await createCategory(input), { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
```

`src/app/api/v1/admin/categories/[id]/route.ts`:

```ts
import { deleteCategory, updateCategory, updateCategoryInput } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok, okEmpty } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    const input = updateCategoryInput.parse(await readJson(request));
    return ok(await updateCategory(id, input));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    await deleteCategory(id);
    return okEmpty();
  } catch (error) {
    return handleApiError(error);
  }
}
```

`src/app/api/v1/admin/categories/reorder/route.ts`:

```ts
import { reorderCategories, reorderCategoriesInput } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Body `{ ids }`: every category id once, in the new display order. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const { ids } = reorderCategoriesInput.parse(await readJson(request));
    return ok(await reorderCategories(ids));
  } catch (error) {
    return handleApiError(error);
  }
}
```

A malformed `[id]` (not a uuid) is answered 404 by the service itself, before any query.

- [ ] **Step 5: Run the tests**

Run: `npm run test:db -- tests/db/categories.db.test.ts`
Expected: PASS, +9 tests.

Run: `npm run check`
Expected: clean. `tests/access-guards.test.ts` now also covers the three new route files.

- [ ] **Step 6: Commit**

```bash
git add src/features/articles src/app/api/v1/admin/categories tests/db/content-helpers.ts tests/db/categories.db.test.ts
git commit -m "feat(articles): category service and admin API"
```

---

### Task 6: Articles: service and admin API

**Files:**
- Create: `src/features/articles/_internal/article.service.ts`
- Create: `src/app/api/v1/admin/articles/route.ts`, `src/app/api/v1/admin/articles/[id]/route.ts`
- Modify: `src/features/articles/server.ts`
- Test: `tests/db/articles.db.test.ts`

**Interfaces:**
- Consumes: `sanitizeHtml`, `toPlainText` (`_internal/html.ts`); `resolveEnglishStatus`, `publishFields` (`_internal/rules.ts`); `createArticleInput`, `updateArticleInput`, `articleListQuery`, `cleanQuery` and their types (Task 4); `generateSlug(title: string): string` from `@/shared/lib/utils/slug`; `buildPaginationMeta`, `PaginationMeta` from `@/shared/types`; `okList`; test helpers of Task 5.
- Produces, from `@/features/articles/server`:
  - `interface SavedArticle { article: AdminArticle; toIndex: string[] }` (`toIndex`: ids of the translations saved as PUBLISHED in this call, or of every published one when the category changed; plan decision 2)
  - `listArticles(query: ArticleListQuery): Promise<{ data: AdminArticleRow[]; meta: PaginationMeta }>` (newest change first)
  - `findArticle(id: string): Promise<AdminArticle | null>` (null also for an id that is not a uuid)
  - `getArticle(id: string): Promise<AdminArticle>` (404)
  - `createArticle(userId: string, input: CreateArticleInput): Promise<SavedArticle>`
  - `updateArticle(userId: string, id: string, input: UpdateArticleInput): Promise<SavedArticle>` (404)
  - `deleteArticle(id: string): Promise<void>` (404)
  - Errors, `AppError` 422: `EN_NEEDS_TH_PUBLISHED`, `CONTENT_REQUIRED`, `CATEGORY_NOT_FOUND`; 409 `SAVE_CONFLICT` when a concurrent save wins a unique constraint (the admin form shows its generic "try again" message).
- Produces, HTTP (all STAFF/ADMIN):
  - `GET /api/v1/admin/articles?status=&type=&categoryId=&page=&perPage=` → `okList(AdminArticleRow[], meta)`; `categoryId=none` lists articles without a category
  - `POST /api/v1/admin/articles` body `createArticleInput` → 201 `ok(AdminArticle)`
  - `GET /api/v1/admin/articles/[id]` → `ok(AdminArticle)`
  - `PATCH /api/v1/admin/articles/[id]` body `updateArticleInput` → `ok(AdminArticle)`
  - `DELETE /api/v1/admin/articles/[id]` → `okEmpty()`

- [ ] **Step 1: Write the failing db test**

`tests/db/articles.db.test.ts`:

```ts
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as listRoute, POST as createRoute } from "@/app/api/v1/admin/articles/route";
import { DELETE as deleteRoute, GET as getRoute, PATCH as patchRoute } from "@/app/api/v1/admin/articles/[id]/route";
import { createArticle, updateArticle } from "@/features/articles/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";

const PATH = "/api/v1/admin/articles";

beforeEach(resetContent);

afterAll(async () => {
  await prisma.$disconnect();
});

const post = (cookie: string, body: unknown) => createRoute(apiRequest("POST", PATH, { cookie, body }));
const patch = (cookie: string, id: string, body: unknown) =>
  patchRoute(apiRequest("PATCH", `${PATH}/${id}`, { cookie, body }), ctx({ id }));
const translation = (articleId: string, locale: "th" | "en") =>
  prisma.articleTranslation.findUnique({ where: { articleId_locale: { articleId, locale } } });

/** One chunk for a translation, as plan 1D's indexer would write it. */
async function insertChunk(translationId: string, articleId: string, locale: "th" | "en") {
  const vector = `[${Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0)).join(",")}]`;
  await prisma.$executeRaw`
    INSERT INTO article_chunks (id, translation_id, article_id, locale, chunk_index, chunk_text, content_hash, embedding, updated_at)
    VALUES (gen_random_uuid(), ${translationId}::uuid, ${articleId}::uuid, ${locale}::"Locale", 0, 'chunk', 'hash', ${vector}::vector, now())`;
}

describe("access to /api/v1/admin/articles", () => {
  it("answers 401 without a session and 403 to a USER, on every handler", async () => {
    const id = randomUUID();
    expect((await listRoute(apiRequest("GET", PATH))).status).toBe(401);
    expect((await createRoute(apiRequest("POST", PATH, { body: {} }))).status).toBe(401);
    expect((await getRoute(apiRequest("GET", `${PATH}/${id}`), ctx({ id }))).status).toBe(401);
    expect((await patchRoute(apiRequest("PATCH", `${PATH}/${id}`, { body: {} }), ctx({ id }))).status).toBe(401);
    expect((await deleteRoute(apiRequest("DELETE", `${PATH}/${id}`), ctx({ id }))).status).toBe(401);

    const { cookie } = await signedIn("USER");
    expect((await listRoute(apiRequest("GET", PATH, { cookie }))).status).toBe(403);
    expect((await post(cookie, { th: { title: "ก", content: "" } })).status).toBe(403);
    expect(await prisma.article.count()).toBe(0);
  });

  it("refuses another origin (403), a body that is not JSON (400) and a missing Thai title (422)", async () => {
    const { cookie } = await signedIn("STAFF");
    const body = { th: { title: "ก", content: "" } };
    expect((await createRoute(apiRequest("POST", PATH, { cookie, body, origin: "https://evil.example" }))).status).toBe(403);
    expect((await createRoute(apiRequest("POST", PATH, { cookie, rawBody: "{nope" }))).status).toBe(400);
    expect((await post(cookie, { th: { title: " ", content: "" } })).status).toBe(422);
    expect((await post(cookie, { en: { title: "English only", content: "" } })).status).toBe(422);
    expect(await prisma.article.count()).toBe(0);
  });
});

describe("creating an article", () => {
  it("saves a Thai draft with sanitized HTML, its plain text, a slug from the title, and the author", async () => {
    const { cookie, userId } = await signedIn("STAFF");
    const res = await post(cookie, {
      type: "GUIDE",
      th: { title: "วิธีรีเซ็ตรหัสผ่าน", content: '<p onclick="x()">เปิดหน้า <strong>บัญชี</strong></p><script>alert(1)</script>' },
    });
    expect(res.status).toBe(201);
    const { data } = await res.json();
    expect(data).toMatchObject({
      type: "GUIDE",
      categoryId: null,
      sortOrder: 0,
      en: null,
      th: { title: "วิธีรีเซ็ตรหัสผ่าน", excerpt: null, content: "<p>เปิดหน้า <strong>บัญชี</strong></p>", status: "DRAFT", publishedAt: null },
    });
    expect(data.th.slug).toMatch(/^วิธีรีเซ็ตรหัสผ่าน-[a-z0-9]+$/);

    expect(await prisma.article.findUniqueOrThrow({ where: { id: data.id } })).toMatchObject({ createdById: userId, viewCount: 0 });
    expect(await translation(data.id, "th")).toMatchObject({
      contentText: "เปิดหน้า บัญชี",
      indexStatus: "NONE",
      aiDrafted: false,
      updatedById: userId,
    });
  });

  it("publishes both languages: first-publication time, PENDING index state, a slug per language, and toIndex", async () => {
    const { userId } = await signedIn("STAFF");
    const category = await prisma.category.create({ data: { slug: "account" } });
    const { article, toIndex } = await createArticle(userId, {
      type: "FAQ",
      categoryId: category.id,
      sortOrder: 2,
      th: { title: "ลืมรหัสผ่าน", excerpt: "คำโปรย", content: "<p>ไทย</p>", status: "PUBLISHED" },
      en: { title: "Forgot password", excerpt: null, content: "<p>English</p>", status: "PUBLISHED" },
    });

    expect(article).toMatchObject({ categoryId: category.id, sortOrder: 2, th: { status: "PUBLISHED", excerpt: "คำโปรย" }, en: { status: "PUBLISHED" } });
    expect(article.th.publishedAt).not.toBeNull();
    expect(article.en!.slug).toMatch(/^forgot-password-[a-z0-9]+$/);
    expect(article.th.slug).not.toBe(article.en!.slug);

    const rows = await prisma.articleTranslation.findMany({ where: { articleId: article.id } });
    expect(rows.map((row) => row.indexStatus)).toEqual(["PENDING", "PENDING"]);
    expect([...toIndex].sort()).toEqual(rows.map((row) => row.id).sort());
  });

  it("refuses English published beside a Thai draft (422 EN_NEEDS_TH_PUBLISHED) and writes nothing", async () => {
    const { cookie } = await signedIn("STAFF");
    const res = await post(cookie, {
      th: { title: "ร่าง", content: "<p>ไทย</p>", status: "DRAFT" },
      en: { title: "Published", content: "<p>English</p>", status: "PUBLISHED" },
    });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: { code: "EN_NEEDS_TH_PUBLISHED" } });
    expect(await prisma.article.count()).toBe(0);
  });

  it("refuses to publish without content (422 CONTENT_REQUIRED) and an unknown category (422 CATEGORY_NOT_FOUND)", async () => {
    const { cookie } = await signedIn("STAFF");
    const empty = await post(cookie, { th: { title: "ว่าง", content: "<p></p>", status: "PUBLISHED" } });
    expect(empty.status).toBe(422);
    expect(await empty.json()).toMatchObject({ error: { code: "CONTENT_REQUIRED" } });

    const lost = await post(cookie, { categoryId: randomUUID(), th: { title: "ก", content: "" } });
    expect(lost.status).toBe(422);
    expect(await lost.json()).toMatchObject({ error: { code: "CATEGORY_NOT_FOUND" } });
    expect(await prisma.article.count()).toBe(0);
  });
});

describe("changing an article", () => {
  it("keeps the slug when the title changes, and the first publication time across unpublish and republish", async () => {
    const { cookie } = await signedIn("STAFF");
    const created = (await (await post(cookie, { th: { title: "หัวข้อเดิม", content: "<p>ก</p>", status: "PUBLISHED" } })).json()).data;

    const renamed = (await (await patch(cookie, created.id, { th: { title: "หัวข้อใหม่", content: "<p>ข</p>" } })).json()).data;
    expect(renamed.th).toMatchObject({ title: "หัวข้อใหม่", slug: created.th.slug, status: "PUBLISHED", publishedAt: created.th.publishedAt });

    const draft = (await (await patch(cookie, created.id, { th: { title: "หัวข้อใหม่", content: "<p>ข</p>", status: "DRAFT" } })).json()).data;
    expect(draft.th).toMatchObject({ status: "DRAFT", publishedAt: created.th.publishedAt });
    expect((await translation(created.id, "th"))!.indexStatus).toBe("NONE");

    const again = (await (await patch(cookie, created.id, { th: { title: "หัวข้อใหม่", content: "<p>ข</p>", status: "PUBLISHED" } })).json()).data;
    expect(again.th.publishedAt).toBe(created.th.publishedAt);
    expect((await translation(created.id, "th"))!.indexStatus).toBe("PENDING");
  });

  it("sets English back to draft with Thai, deletes the chunks of both, and reports nothing to index", async () => {
    const { userId } = await signedIn("STAFF");
    const { article } = await createArticle(userId, {
      type: "FAQ",
      categoryId: null,
      sortOrder: 0,
      th: { title: "ไทย", excerpt: null, content: "<p>ไทย</p>", status: "PUBLISHED" },
      en: { title: "English", excerpt: null, content: "<p>English</p>", status: "PUBLISHED" },
    });
    const th = (await translation(article.id, "th"))!;
    const en = (await translation(article.id, "en"))!;
    await insertChunk(th.id, article.id, "th");
    await insertChunk(en.id, article.id, "en");

    const saved = await updateArticle(userId, article.id, { th: { title: "ไทย", excerpt: null, content: "<p>ไทย</p>", status: "DRAFT" } });

    expect(saved.article.th.status).toBe("DRAFT");
    expect(saved.article.en).toMatchObject({ status: "DRAFT", title: "English" });
    expect(saved.toIndex).toEqual([]);
    expect((await translation(article.id, "en"))!.indexStatus).toBe("NONE");
    expect(await prisma.articleChunk.count()).toBe(0);
  });

  it("refuses to publish English while Thai is a draft, and publishes it once Thai is published", async () => {
    const { cookie } = await signedIn("STAFF");
    const created = (await (await post(cookie, { th: { title: "ไทย", content: "<p>ไทย</p>" } })).json()).data;
    const english = { title: "English", content: "<p>English</p>", status: "PUBLISHED" };

    const refused = await patch(cookie, created.id, { en: english });
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ error: { code: "EN_NEEDS_TH_PUBLISHED" } });
    expect(await translation(created.id, "en")).toBeNull();

    const both = await patch(cookie, created.id, { th: { title: "ไทย", content: "<p>ไทย</p>", status: "PUBLISHED" }, en: english });
    expect(both.status).toBe(200);
    expect((await both.json()).data).toMatchObject({ th: { status: "PUBLISHED" }, en: { status: "PUBLISHED" } });
  });

  it("adds English later with its own slug, and deletes it with en: null", async () => {
    const { cookie, userId } = await signedIn("STAFF");
    const created = (await (await post(cookie, { th: { title: "ไทย", content: "<p>ไทย</p>" } })).json()).data;

    const added = (await (await patch(cookie, created.id, { en: { title: "Later English", content: "<p>e</p>" } })).json()).data;
    expect(added.en).toMatchObject({ title: "Later English", status: "DRAFT" });
    expect(added.en.slug).toMatch(/^later-english-[a-z0-9]+$/);
    expect((await translation(created.id, "en"))!.updatedById).toBe(userId);

    const removed = (await (await patch(cookie, created.id, { en: null })).json()).data;
    expect(removed.en).toBeNull();
    expect(removed.th.title).toBe("ไทย");
    expect(await translation(created.id, "en")).toBeNull();
  });

  it("moves an article between categories, and answers 422 for an unknown one and 404 for an unknown article", async () => {
    const { cookie } = await signedIn("STAFF");
    const category = await prisma.category.create({ data: { slug: "fees" } });
    const created = (await (await post(cookie, { categoryId: category.id, th: { title: "ก", content: "" } })).json()).data;

    expect((await (await patch(cookie, created.id, { categoryId: null, type: "GUIDE", sortOrder: 7 })).json()).data).toMatchObject({
      categoryId: null,
      type: "GUIDE",
      sortOrder: 7,
    });
    const lost = await patch(cookie, created.id, { categoryId: randomUUID() });
    expect(lost.status).toBe(422);
    expect(await lost.json()).toMatchObject({ error: { code: "CATEGORY_NOT_FOUND" } });

    const unknown = randomUUID();
    expect((await patch(cookie, unknown, { sortOrder: 1 })).status).toBe(404);
    expect((await patch(cookie, "nope", { sortOrder: 1 })).status).toBe(404);
  });
});

describe("indexing again after a category change", () => {
  it("queues the published translations when the category changes, and not for other changes", async () => {
    const { userId } = await signedIn("STAFF");
    const category = await prisma.category.create({ data: { slug: "fees" } });
    const { article } = await createArticle(userId, {
      type: "FAQ",
      categoryId: null,
      sortOrder: 0,
      th: { title: "ไทย", excerpt: null, content: "<p>ไทย</p>", status: "PUBLISHED" },
      en: { title: "English", excerpt: null, content: "<p>English</p>", status: "DRAFT" },
    });
    const markReady = () =>
      prisma.articleTranslation.updateMany({ where: { articleId: article.id, locale: "th" }, data: { indexStatus: "READY" } });

    await markReady();
    expect((await updateArticle(userId, article.id, { sortOrder: 3 })).toIndex).toEqual([]);
    expect((await translation(article.id, "th"))!.indexStatus).toBe("READY");

    const moved = await updateArticle(userId, article.id, { categoryId: category.id });
    const th = (await translation(article.id, "th"))!;
    expect(th.indexStatus).toBe("PENDING");
    expect(moved.toIndex).toEqual([th.id]);
    expect((await translation(article.id, "en"))!.indexStatus).toBe("NONE");

    // The same category again is not a change.
    await markReady();
    expect((await updateArticle(userId, article.id, { categoryId: category.id })).toIndex).toEqual([]);
    expect((await translation(article.id, "th"))!.indexStatus).toBe("READY");
  });
});

describe("reading and deleting articles", () => {
  it("lists newest change first with paging, and filters by status, type and category", async () => {
    const { cookie } = await signedIn("STAFF");
    const category = await prisma.category.create({ data: { slug: "fees", translations: { create: { locale: "th", name: "ค่าธรรมเนียม" } } } });
    await post(cookie, { type: "FAQ", categoryId: category.id, th: { title: "หนึ่ง", content: "<p>1</p>", status: "PUBLISHED" } });
    await post(cookie, { type: "GUIDE", th: { title: "สอง", content: "<p>2</p>" } });
    await post(cookie, {
      type: "FAQ",
      th: { title: "สาม", content: "<p>3</p>", status: "PUBLISHED" },
      en: { title: "Three", content: "<p>3</p>", status: "DRAFT" },
    });

    const list = async (query: string) => (await listRoute(apiRequest("GET", `${PATH}${query}`, { cookie }))).json();

    const all = await list("");
    expect(all.data.map((row: { th: { title: string } }) => row.th.title)).toEqual(["สาม", "สอง", "หนึ่ง"]);
    expect(all.meta).toEqual({ page: 1, perPage: 20, total: 3, totalPages: 1 });
    expect(all.data[0]).toMatchObject({ type: "FAQ", category: null, th: { status: "PUBLISHED" }, en: { title: "Three", status: "DRAFT" } });
    expect(all.data[2].category).toEqual({ id: category.id, name: "ค่าธรรมเนียม" });

    const titles = async (query: string) => (await list(query)).data.map((row: { th: { title: string } }) => row.th.title);
    expect(await titles("?status=DRAFT")).toEqual(["สาม", "สอง"]);
    expect(await titles("?status=PUBLISHED")).toEqual(["สาม", "หนึ่ง"]);
    expect(await titles("?type=GUIDE")).toEqual(["สอง"]);
    expect(await titles(`?categoryId=${category.id}`)).toEqual(["หนึ่ง"]);
    expect(await titles("?categoryId=none&type=FAQ&status=")).toEqual(["สาม"]);

    const second = await list("?perPage=1&page=2");
    expect(second.data.map((row: { th: { title: string } }) => row.th.title)).toEqual(["สอง"]);
    expect(second.meta).toMatchObject({ page: 2, perPage: 1, total: 3, totalPages: 3 });

    expect((await listRoute(apiRequest("GET", `${PATH}?status=ARCHIVED`, { cookie }))).status).toBe(422);
  });

  it("returns one article, then deletes it with its translations", async () => {
    const { cookie } = await signedIn("ADMIN");
    const created = (await (await post(cookie, { th: { title: "ลบได้", content: "<p>x</p>" }, en: { title: "Deletable", content: "" } })).json()).data;
    const { id } = created;

    const read = await getRoute(apiRequest("GET", `${PATH}/${id}`, { cookie }), ctx({ id }));
    expect((await read.json()).data).toMatchObject({ id, th: { title: "ลบได้" }, en: { title: "Deletable" } });
    expect((await getRoute(apiRequest("GET", `${PATH}/nope`, { cookie }), ctx({ id: "nope" }))).status).toBe(404);

    const res = await deleteRoute(apiRequest("DELETE", `${PATH}/${id}`, { cookie }), ctx({ id }));
    expect(res.status).toBe(200);
    expect(await prisma.articleTranslation.count()).toBe(0);
    expect((await deleteRoute(apiRequest("DELETE", `${PATH}/${id}`, { cookie }), ctx({ id }))).status).toBe(404);
  });
});
```

Run: `npm run test:db -- tests/db/articles.db.test.ts`
Expected: FAIL. The route modules and `createArticle` do not exist.

- [ ] **Step 2: Write the service**

`src/features/articles/_internal/article.service.ts`:

```ts
import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma";
import type { Locale } from "@/shared/lib/i18n/config";
import { prisma } from "@/shared/lib/infra/prisma";
import { AppError, errors } from "@/shared/lib/utils/errors";
import { generateSlug } from "@/shared/lib/utils/slug";
import { buildPaginationMeta, type PaginationMeta } from "@/shared/types";
import { sanitizeHtml, toPlainText } from "./html";
import { publishFields, resolveEnglishStatus } from "./rules";
import type { AdminArticle, AdminArticleRow, AdminTranslation, ArticleStatus } from "./types";
import type { ArticleListQuery, CreateArticleInput, TranslationInput, UpdateArticleInput } from "./validation";

const INCLUDE = { translations: true } satisfies Prisma.ArticleInclude;
type Row = Prisma.ArticleGetPayload<{ include: typeof INCLUDE }>;
type TranslationRow = Row["translations"][number];

/**
 * What a save returns. `toIndex` lists the translations saved as PUBLISHED in this call, or every published one when
 * the article's category changed (chunks carry the category name): they are `indexStatus = PENDING`
 * and plan 1D enqueues `index-translation` for each of them after the transaction has committed (spec §8).
 */
export interface SavedArticle {
  article: AdminArticle;
  toIndex: string[];
}

const EN_RULE = "ฉบับภาษาอังกฤษเผยแพร่ได้เมื่อฉบับภาษาไทยเผยแพร่อยู่เท่านั้น";

function toAdminTranslation(row: TranslationRow): AdminTranslation {
  return {
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    content: row.content,
    status: row.status,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toAdminArticle(row: Row): AdminArticle {
  const th = row.translations.find((t) => t.locale === "th");
  if (!th) throw errors.internal("บทความไม่มีฉบับภาษาไทย");
  const en = row.translations.find((t) => t.locale === "en");
  return {
    id: row.id,
    type: row.type,
    categoryId: row.categoryId,
    sortOrder: row.sortOrder,
    viewCount: row.viewCount,
    th: toAdminTranslation(th),
    en: en ? toAdminTranslation(en) : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function saved(row: Row, savedLocales: Locale[]): SavedArticle {
  return {
    article: toAdminArticle(row),
    toIndex: row.translations.filter((t) => savedLocales.includes(t.locale) && t.status === "PUBLISHED").map((t) => t.id),
  };
}

/** The text columns of a translation: HTML sanitized on the way in (spec §10) and its plain text for pg_trgm. */
function contentFields(input: TranslationInput, status: ArticleStatus) {
  const content = sanitizeHtml(input.content);
  const contentText = toPlainText(content);
  if (status === "PUBLISHED" && !contentText) throw new AppError("CONTENT_REQUIRED", "ต้องมีเนื้อหาก่อนเผยแพร่", 422);
  return { title: input.title, excerpt: input.excerpt, content, contentText };
}

/** A slug nobody uses in this language. generateSlug adds a random suffix, so a second try is already rare. */
async function uniqueSlug(tx: Prisma.TransactionClient, locale: Locale, title: string): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = generateSlug(title);
    const taken = await tx.articleTranslation.findUnique({ where: { locale_slug: { locale, slug } }, select: { id: true } });
    if (!taken) return slug;
  }
  throw errors.internal("สร้าง slug ของบทความไม่สำเร็จ");
}

async function assertCategoryExists(categoryId: string | null | undefined): Promise<void> {
  if (!categoryId) return;
  const category = await prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } });
  if (!category) throw new AppError("CATEGORY_NOT_FOUND", "ไม่พบหมวดหมู่ที่เลือก", 422);
}

/**
 * Runs a write and names the two races the checks before it cannot rule out: another save took the same slug or added
 * the same language in between (P2002: 409 SAVE_CONFLICT, the person saves again), or the chosen category was deleted
 * in between (P2003: 422 CATEGORY_NOT_FOUND).
 */
async function writing<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const code = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined;
    if (code === "P2002") throw new AppError("SAVE_CONFLICT", "บันทึกชนกับการแก้ไขอื่น กรุณาบันทึกอีกครั้ง", 409);
    if (code === "P2003") throw new AppError("CATEGORY_NOT_FOUND", "ไม่พบหมวดหมู่ที่เลือก", 422);
    throw error;
  }
}

export async function listArticles(query: ArticleListQuery): Promise<{ data: AdminArticleRow[]; meta: PaginationMeta }> {
  const where: Prisma.ArticleWhereInput = {
    ...(query.type ? { type: query.type } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId === "none" ? null : query.categoryId } : {}),
    ...(query.status ? { translations: { some: { status: query.status } } } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.article.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip: (query.page - 1) * query.perPage,
      take: query.perPage,
      include: {
        translations: { select: { locale: true, title: true, status: true } },
        category: { select: { id: true, slug: true, translations: { where: { locale: "th" }, select: { name: true } } } },
      },
    }),
    prisma.article.count({ where }),
  ]);

  const data = rows.map((row): AdminArticleRow => {
    const th = row.translations.find((t) => t.locale === "th");
    const en = row.translations.find((t) => t.locale === "en");
    return {
      id: row.id,
      type: row.type,
      sortOrder: row.sortOrder,
      category: row.category ? { id: row.category.id, name: row.category.translations[0]?.name ?? row.category.slug } : null,
      th: { title: th?.title ?? "", status: th?.status ?? "DRAFT" },
      en: en ? { title: en.title, status: en.status } : null,
      updatedAt: row.updatedAt.toISOString(),
    };
  });
  return { data, meta: buildPaginationMeta(query.page, query.perPage, total) };
}

/** The article for the admin form, or null when there is none (an id that is not a uuid is also "none"). */
export async function findArticle(id: string): Promise<AdminArticle | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const row = await prisma.article.findUnique({ where: { id }, include: INCLUDE });
  return row ? toAdminArticle(row) : null;
}

export async function getArticle(id: string): Promise<AdminArticle> {
  const article = await findArticle(id);
  if (!article) throw errors.notFound("ไม่พบบทความ");
  return article;
}

export async function createArticle(userId: string, input: CreateArticleInput): Promise<SavedArticle> {
  const thStatus: ArticleStatus = input.th.status ?? "DRAFT";
  const english = resolveEnglishStatus({
    currentEn: null,
    nextTh: thStatus,
    requestedEn: input.en ? (input.en.status ?? "DRAFT") : undefined,
  });
  if (!english.ok) throw new AppError(english.code, EN_RULE, 422);
  const enStatus: ArticleStatus = english.en ?? "DRAFT";

  const thFields = contentFields(input.th, thStatus);
  const enFields = input.en ? contentFields(input.en, enStatus) : null;
  await assertCategoryExists(input.categoryId);
  const now = new Date();

  const row = await writing(() => prisma.$transaction(async (tx) => {
    const article = await tx.article.create({
      data: { type: input.type, categoryId: input.categoryId, sortOrder: input.sortOrder, createdById: userId },
    });
    await tx.articleTranslation.create({
      data: {
        articleId: article.id,
        locale: "th",
        slug: await uniqueSlug(tx, "th", thFields.title),
        ...thFields,
        status: thStatus,
        ...publishFields(null, thStatus, now),
        aiDrafted: false,
        updatedById: userId,
      },
    });
    if (enFields) {
      await tx.articleTranslation.create({
        data: {
          articleId: article.id,
          locale: "en",
          slug: await uniqueSlug(tx, "en", enFields.title),
          ...enFields,
          status: enStatus,
          ...publishFields(null, enStatus, now),
          aiDrafted: false,
          updatedById: userId,
        },
      });
    }
    return tx.article.findUniqueOrThrow({ where: { id: article.id }, include: INCLUDE });
  }));
  return saved(row, enFields ? ["th", "en"] : ["th"]);
}

export async function updateArticle(userId: string, id: string, input: UpdateArticleInput): Promise<SavedArticle> {
  if (!z.uuid().safeParse(id).success) throw errors.notFound("ไม่พบบทความ");
  const existing = await prisma.article.findUnique({ where: { id }, include: INCLUDE });
  if (!existing) throw errors.notFound("ไม่พบบทความ");
  const curTh = existing.translations.find((t) => t.locale === "th");
  if (!curTh) throw errors.internal("บทความไม่มีฉบับภาษาไทย");
  const curEn = existing.translations.find((t) => t.locale === "en") ?? null;

  const thStatus: ArticleStatus = input.th?.status ?? curTh.status;
  const removeEn = input.en === null;
  const english = resolveEnglishStatus({
    currentEn: removeEn ? null : (curEn?.status ?? null),
    nextTh: thStatus,
    requestedEn: input.en?.status,
  });
  if (!english.ok) throw new AppError(english.code, EN_RULE, 422);
  const enStatus: ArticleStatus = english.en ?? "DRAFT";

  const thFields = input.th ? contentFields(input.th, thStatus) : null;
  const enFields = input.en ? contentFields(input.en, enStatus) : null;
  if (input.categoryId !== undefined) await assertCategoryExists(input.categoryId);
  const categoryChanged = input.categoryId !== undefined && input.categoryId !== existing.categoryId;
  const now = new Date();

  const row = await writing(() => prisma.$transaction(async (tx) => {
    // updatedAt is set by hand so the admin list (newest change first) moves this article up even when only a translation changed.
    await tx.article.update({
      where: { id },
      data: {
        updatedAt: now,
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
    });

    if (thFields) {
      await tx.articleTranslation.update({
        where: { id: curTh.id },
        data: { ...thFields, status: thStatus, ...publishFields(curTh, thStatus, now), aiDrafted: false, updatedById: userId },
      });
      if (thStatus === "DRAFT") await tx.articleChunk.deleteMany({ where: { translationId: curTh.id } });
    }

    if (removeEn) {
      // The chunks go with the translation (ON DELETE CASCADE).
      await tx.articleTranslation.deleteMany({ where: { articleId: id, locale: "en" } });
    } else if (enFields) {
      const data = { ...enFields, status: enStatus, ...publishFields(curEn, enStatus, now), aiDrafted: false, updatedById: userId };
      if (curEn) {
        await tx.articleTranslation.update({ where: { id: curEn.id }, data });
        if (enStatus === "DRAFT") await tx.articleChunk.deleteMany({ where: { translationId: curEn.id } });
      } else {
        await tx.articleTranslation.create({
          data: { articleId: id, locale: "en", slug: await uniqueSlug(tx, "en", enFields.title), ...data },
        });
      }
    } else if (english.cascaded && curEn) {
      // Thai went back to draft and the request did not mention English: English follows (spec §4).
      await tx.articleTranslation.update({
        where: { id: curEn.id },
        data: { status: "DRAFT", ...publishFields(curEn, "DRAFT", now), updatedById: userId },
      });
      await tx.articleChunk.deleteMany({ where: { translationId: curEn.id } });
    }

    if (categoryChanged) {
      // Every chunk starts with the category name (spec §8 step 3): whatever is published is indexed again.
      await tx.articleTranslation.updateMany({
        where: { articleId: id, status: "PUBLISHED" },
        data: { indexStatus: "PENDING", indexError: null },
      });
    }

    return tx.article.findUniqueOrThrow({ where: { id }, include: INCLUDE });
  }));

  const savedLocales: Locale[] = categoryChanged
    ? ["th", "en"]
    : [...(thFields ? (["th"] as const) : []), ...(enFields ? (["en"] as const) : [])];
  return saved(row, savedLocales);
}

/** Deletes the article with its translations and their chunks (ON DELETE CASCADE). */
export async function deleteArticle(id: string): Promise<void> {
  if (!(await findArticle(id))) throw errors.notFound("ไม่พบบทความ");
  await prisma.article.delete({ where: { id } });
}
```

In `src/features/articles/server.ts`, add:

```ts
export {
  createArticle,
  deleteArticle,
  findArticle,
  getArticle,
  listArticles,
  updateArticle,
  type SavedArticle,
} from "./_internal/article.service";
```

- [ ] **Step 3: Write the route handlers**

`src/app/api/v1/admin/articles/route.ts`:

```ts
import { articleListQuery, cleanQuery, createArticle, createArticleInput, listArticles } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok, okList } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Articles with drafts, newest change first. Filters: status, type, categoryId (`none`: without a category), page, perPage. */
export async function GET(request: Request) {
  try {
    await requireRole(STAFF_ROLES, request.headers);
    const query = articleListQuery.parse(cleanQuery(new URL(request.url).searchParams));
    const { data, meta } = await listArticles(query);
    return okList(data, meta);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole(STAFF_ROLES, request.headers);
    const input = createArticleInput.parse(await readJson(request));
    // `toIndex` is not used yet: plan 1D enqueues the index jobs here.
    const { article } = await createArticle(user.id, input);
    return ok(article, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
```

`src/app/api/v1/admin/articles/[id]/route.ts`:

```ts
import { deleteArticle, getArticle, updateArticle, updateArticleInput } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok, okEmpty } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Ctx) {
  try {
    await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    return ok(await getArticle(id));
  } catch (error) {
    return handleApiError(error);
  }
}

/** Edit, publish, unpublish, or (with `en: null`) remove the English translation. */
export async function PATCH(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    const input = updateArticleInput.parse(await readJson(request));
    // `toIndex` is not used yet: plan 1D enqueues the index jobs here.
    const { article } = await updateArticle(user.id, id, input);
    return ok(article);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    await deleteArticle(id);
    return okEmpty();
  } catch (error) {
    return handleApiError(error);
  }
}
```

- [ ] **Step 4: Run the tests**

Run: `npm run test:db -- tests/db/articles.db.test.ts`
Expected: PASS, +14 tests.

Run: `npm run check`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add src/features/articles src/app/api/v1/admin/articles tests/db/articles.db.test.ts
git commit -m "feat(articles): article service with the two-language status rule, and admin API"
```

---

### Task 7: Portal reads: public service and public API

**Files:**
- Create: `src/features/articles/_internal/public.service.ts`
- Create: `src/app/api/v1/public/categories/route.ts`, `src/app/api/v1/public/articles/route.ts`, `src/app/api/v1/public/articles/[slug]/route.ts`
- Modify: `src/features/articles/server.ts`
- Test: `tests/db/public-content.db.test.ts`

**Interfaces:**
- Consumes: `prepareArticle`, `makeExcerpt` (`_internal/html.ts`); `pickTranslation` (`_internal/rules.ts`); `decodeSlug` (`_internal/paths.ts`); `publicLocaleQuery`, `publicArticlesQuery`, `cleanQuery`; types `PublicCategory`, `PublicArticleLink`, `PublicArticle`, `PublicArticleResult`, `ArticleType` (Task 4); `ok`, `fail` from `@/shared/lib/utils/api-response`.
- Produces, from `@/features/articles/server`:
  - `listPublicCategories(locale: Locale): Promise<PublicCategory[]>` (active only, display order, `articleCount` = articles whose Thai translation is published)
  - `getPublicCategory(locale: Locale, slug: string): Promise<PublicCategory | null>` (null when missing or hidden)
  - `listPublicArticles(params: { locale: Locale; categoryId?: string; type?: ArticleType; orderBy?: "manual" | "views"; limit?: number; excludeId?: string }): Promise<PublicArticleLink[]>` (never the articles of a hidden category; default order: `sortOrder`, then newest; default and maximum limit 100)
  - `getPublicArticle(locale: Locale, slug: string): Promise<PublicArticleResult>`
  - `recordArticleView(articleId: string): Promise<void>`
- Produces, HTTP (no sign-in):
  - `GET /api/v1/public/categories?locale=` → `ok(PublicCategory[])`
  - `GET /api/v1/public/articles?locale=&category=<category slug>&type=` → `ok(PublicArticleLink[])` (an unknown or hidden category gives `[]`)
  - `GET /api/v1/public/articles/[slug]?locale=` → `ok(PublicArticle)` and one more view; 404 `NOT_FOUND` when nothing published has that slug

- [ ] **Step 1: Write the failing db test**

`tests/db/public-content.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as categoriesRoute } from "@/app/api/v1/public/categories/route";
import { GET as articlesRoute } from "@/app/api/v1/public/articles/route";
import { GET as articleRoute } from "@/app/api/v1/public/articles/[slug]/route";
import { getPublicArticle, getPublicCategory, listPublicArticles, listPublicCategories } from "@/features/articles/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent } from "./content-helpers";

beforeEach(resetContent);

afterAll(async () => {
  await prisma.$disconnect();
});

type Seed = { title: string; slug: string; status?: "DRAFT" | "PUBLISHED"; content?: string; excerpt?: string };

/** Writes rows directly, the way the article service would have left them. */
async function seedArticle(opts: { th: Seed; en?: Seed; type?: "FAQ" | "GUIDE"; categoryId?: string; sortOrder?: number; viewCount?: number }) {
  const article = await prisma.article.create({
    data: { type: opts.type ?? "FAQ", categoryId: opts.categoryId, sortOrder: opts.sortOrder ?? 0, viewCount: opts.viewCount ?? 0 },
  });
  for (const [locale, seed] of [["th", opts.th], ["en", opts.en]] as const) {
    if (!seed) continue;
    const content = seed.content ?? `<p>${seed.title}</p>`;
    await prisma.articleTranslation.create({
      data: {
        articleId: article.id,
        locale,
        title: seed.title,
        slug: seed.slug,
        excerpt: seed.excerpt ?? null,
        content,
        contentText: content.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
        status: seed.status ?? "PUBLISHED",
        publishedAt: (seed.status ?? "PUBLISHED") === "PUBLISHED" ? new Date() : null,
      },
    });
  }
  return article;
}

async function seedCategory(slug: string, opts: { th: string; en?: string; sortOrder?: number; isActive?: boolean }) {
  return prisma.category.create({
    data: {
      slug,
      sortOrder: opts.sortOrder ?? 0,
      isActive: opts.isActive ?? true,
      translations: { create: [{ locale: "th", name: opts.th }, ...(opts.en ? [{ locale: "en" as const, name: opts.en }] : [])] },
    },
  });
}

describe("public categories", () => {
  it("lists active categories in order, in the visitor's language, counting published articles only", async () => {
    const fees = await seedCategory("fees", { th: "ค่าธรรมเนียม", sortOrder: 1 });
    const reg = await seedCategory("registration", { th: "ทะเบียน", en: "Registration", sortOrder: 0 });
    await seedCategory("hidden", { th: "ซ่อน", isActive: false });
    await seedArticle({ categoryId: reg.id, th: { title: "ก", slug: "a" } });
    await seedArticle({ categoryId: reg.id, th: { title: "ข", slug: "b", status: "DRAFT" } });
    await seedArticle({ categoryId: fees.id, th: { title: "ค", slug: "c" }, en: { title: "C", slug: "c-en", status: "DRAFT" } });

    expect((await listPublicCategories("th")).map((c) => [c.slug, c.name, c.articleCount])).toEqual([
      ["registration", "ทะเบียน", 1],
      ["fees", "ค่าธรรมเนียม", 1],
    ]);
    expect((await listPublicCategories("en")).map((c) => c.name)).toEqual(["Registration", "ค่าธรรมเนียม"]);

    expect(await getPublicCategory("en", "registration")).toMatchObject({ id: reg.id, name: "Registration" });
    expect(await getPublicCategory("th", "hidden")).toBeNull();
    expect(await getPublicCategory("th", "nope")).toBeNull();
  });
});

describe("public article lists", () => {
  it("shows published articles only; in English, the English title when published and the Thai one otherwise", async () => {
    const reg = await seedCategory("registration", { th: "ทะเบียน", en: "Registration" });
    await seedArticle({ sortOrder: 0, categoryId: reg.id, th: { title: "ทั้งสองภาษา", slug: "both-th" }, en: { title: "Both", slug: "both-en" } });
    await seedArticle({ sortOrder: 1, type: "GUIDE", th: { title: "ไทยอย่างเดียว", slug: "th-only", content: "<p>เนื้อหาไทย</p>" } });
    await seedArticle({ sortOrder: 2, th: { title: "อังกฤษยังร่าง", slug: "en-draft-th" }, en: { title: "Draft", slug: "en-draft-en", status: "DRAFT" } });
    await seedArticle({ sortOrder: 3, th: { title: "ร่าง", slug: "draft", status: "DRAFT" } });

    expect((await listPublicArticles({ locale: "th" })).map((a) => a.title)).toEqual(["ทั้งสองภาษา", "ไทยอย่างเดียว", "อังกฤษยังร่าง"]);

    const english = await listPublicArticles({ locale: "en" });
    expect(english.map((a) => [a.title, a.slug, a.contentLocale])).toEqual([
      ["Both", "both-en", "en"],
      ["ไทยอย่างเดียว", "th-only", "th"],
      ["อังกฤษยังร่าง", "en-draft-th", "th"],
    ]);
    expect(english[0].category).toEqual({ slug: "registration", name: "Registration" });
    expect(english[1]).toMatchObject({ type: "GUIDE", category: null, excerpt: "เนื้อหาไทย" });
  });

  it("filters by category and type, orders by views, limits, and leaves one article out", async () => {
    const reg = await seedCategory("registration", { th: "ทะเบียน" });
    const a = await seedArticle({ categoryId: reg.id, viewCount: 1, th: { title: "หนึ่ง", slug: "one" } });
    await seedArticle({ categoryId: reg.id, type: "GUIDE", viewCount: 9, th: { title: "สอง", slug: "two" } });
    await seedArticle({ viewCount: 5, th: { title: "สาม", slug: "three" } });

    const titles = async (params: Omit<Parameters<typeof listPublicArticles>[0], "locale">) =>
      (await listPublicArticles({ locale: "th", ...params })).map((article) => article.title);

    expect(await titles({ categoryId: reg.id })).toHaveLength(2);
    expect(await titles({ categoryId: reg.id, type: "GUIDE" })).toEqual(["สอง"]);
    expect(await titles({ orderBy: "views" })).toEqual(["สอง", "สาม", "หนึ่ง"]);
    expect(await titles({ orderBy: "views", limit: 1 })).toEqual(["สอง"]);
    expect(await titles({ categoryId: reg.id, excludeId: a.id })).toEqual(["สอง"]);
  });
});

describe("one public article", () => {
  it("returns the article in the URL's language, sanitized again, with ids for the table of contents", async () => {
    const reg = await seedCategory("registration", { th: "ทะเบียน", en: "Registration" });
    const article = await seedArticle({
      categoryId: reg.id,
      th: { title: "วิธีลงทะเบียน", slug: "วิธีลงทะเบียน-ab12cd", content: '<h2>ขั้นที่หนึ่ง</h2><p onclick="x()">กรอกแบบฟอร์ม</p><script>alert(1)</script>' },
      en: { title: "How to enrol", slug: "how-to-enrol-ef34gh", content: "<p>Fill in the form</p>", excerpt: "Short" },
    });

    const th = await getPublicArticle("th", "วิธีลงทะเบียน-ab12cd");
    expect(th).toMatchObject({
      kind: "found",
      article: {
        id: article.id,
        title: "วิธีลงทะเบียน",
        slug: "วิธีลงทะเบียน-ab12cd",
        contentLocale: "th",
        html: '<h2 id="sec-1">ขั้นที่หนึ่ง</h2><p>กรอกแบบฟอร์ม</p>',
        toc: [{ id: "sec-1", text: "ขั้นที่หนึ่ง", level: 2 }],
        excerpt: "ขั้นที่หนึ่ง กรอกแบบฟอร์ม alert(1)",
        categoryId: reg.id,
        category: { slug: "registration", name: "ทะเบียน" },
        alternates: { th: "วิธีลงทะเบียน-ab12cd", en: "how-to-enrol-ef34gh" },
      },
    });

    const en = await getPublicArticle("en", "how-to-enrol-ef34gh");
    expect(en).toMatchObject({ kind: "found", article: { title: "How to enrol", contentLocale: "en", excerpt: "Short", category: { name: "Registration" } } });
  });

  it("redirects a slug of the other language to this language's slug", async () => {
    await seedArticle({ th: { title: "ไทย", slug: "thai-slug" }, en: { title: "English", slug: "english-slug" } });
    expect(await getPublicArticle("en", "thai-slug")).toEqual({ kind: "redirect", slug: "english-slug" });
    expect(await getPublicArticle("th", "english-slug")).toEqual({ kind: "redirect", slug: "thai-slug" });
  });

  it("shows the Thai text in /en when English is missing or still a draft", async () => {
    await seedArticle({ th: { title: "ไทยอย่างเดียว", slug: "th-only" } });
    await seedArticle({ th: { title: "อังกฤษยังร่าง", slug: "half" }, en: { title: "Draft", slug: "half-en", status: "DRAFT" } });

    expect(await getPublicArticle("en", "th-only")).toMatchObject({
      kind: "found",
      article: { title: "ไทยอย่างเดียว", contentLocale: "th", alternates: { th: "th-only" } },
    });
    expect(await getPublicArticle("en", "half")).toMatchObject({ kind: "found", article: { title: "อังกฤษยังร่าง", contentLocale: "th" } });
    expect(await getPublicArticle("en", "half-en")).toEqual({ kind: "missing" });
  });

  it("does not find a draft or an unknown slug, and hides a hidden category", async () => {
    const hidden = await seedCategory("hidden", { th: "ซ่อน", isActive: false });
    await seedArticle({ th: { title: "ร่าง", slug: "draft", status: "DRAFT" } });
    await seedArticle({ categoryId: hidden.id, th: { title: "ในหมวดที่ซ่อน", slug: "in-hidden" } });

    expect(await getPublicArticle("th", "draft")).toEqual({ kind: "missing" });
    expect(await getPublicArticle("th", "nope")).toEqual({ kind: "missing" });
    expect(await getPublicArticle("th", "in-hidden")).toMatchObject({ kind: "found", article: { category: null, categoryId: null } });
    // Readable by URL, but in no list (decision 15).
    expect(await listPublicArticles({ locale: "th", orderBy: "views" })).toEqual([]);

    // A published English row beside a Thai draft cannot come from the service; if it exists, it is still not public.
    await seedArticle({ th: { title: "ร่าง", slug: "orphan-th", status: "DRAFT" }, en: { title: "Orphan", slug: "orphan-en" } });
    expect(await getPublicArticle("en", "orphan-en")).toEqual({ kind: "missing" });
  });
});

describe("public API", () => {
  it("GET /api/v1/public/categories answers in the asked language and refuses an unknown one", async () => {
    await seedCategory("registration", { th: "ทะเบียน", en: "Registration" });
    const res = await categoriesRoute(apiRequest("GET", "/api/v1/public/categories?locale=en"));
    expect(res.status).toBe(200);
    expect((await res.json()).data).toMatchObject([{ slug: "registration", name: "Registration", articleCount: 0 }]);
    expect((await categoriesRoute(apiRequest("GET", "/api/v1/public/categories?locale=fr"))).status).toBe(422);
  });

  it("GET /api/v1/public/articles filters by category slug and type", async () => {
    const reg = await seedCategory("registration", { th: "ทะเบียน" });
    await seedArticle({ categoryId: reg.id, th: { title: "ในหมวด", slug: "in" } });
    await seedArticle({ type: "GUIDE", th: { title: "นอกหมวด", slug: "out" } });

    const titles = async (query: string) =>
      (await (await articlesRoute(apiRequest("GET", `/api/v1/public/articles${query}`))).json()).data.map((a: { title: string }) => a.title);

    expect(await titles("")).toHaveLength(2);
    expect(await titles("?locale=th&category=registration")).toEqual(["ในหมวด"]);
    expect(await titles("?type=GUIDE")).toEqual(["นอกหมวด"]);
    expect(await titles("?category=nope")).toEqual([]);

    await prisma.category.update({ where: { id: reg.id }, data: { isActive: false } });
    expect(await titles("")).toEqual(["นอกหมวด"]);
  });

  it("GET /api/v1/public/articles/[slug] returns the article, counts one view and leaves updated_at alone", async () => {
    const article = await seedArticle({ th: { title: "วิธี", slug: "วิธี-ab12cd" }, en: { title: "How", slug: "how-ef34gh" } });
    const before = await prisma.article.findUniqueOrThrow({ where: { id: article.id } });
    const encoded = encodeURIComponent("วิธี-ab12cd");

    const res = await articleRoute(apiRequest("GET", `/api/v1/public/articles/${encoded}?locale=th`), ctx({ slug: encoded }));
    expect(res.status).toBe(200);
    expect((await res.json()).data).toMatchObject({ title: "วิธี", html: "<p>วิธี</p>" });

    // A slug of the other language still answers with this language's article.
    const crossed = await articleRoute(apiRequest("GET", `/api/v1/public/articles/${encoded}?locale=en`), ctx({ slug: encoded }));
    expect((await crossed.json()).data).toMatchObject({ title: "How", slug: "how-ef34gh" });

    const after = await prisma.article.findUniqueOrThrow({ where: { id: article.id } });
    expect(after.viewCount).toBe(2);
    expect(after.updatedAt).toEqual(before.updatedAt);
  });

  it("GET /api/v1/public/articles/[slug] answers 404 for a draft", async () => {
    const article = await seedArticle({ th: { title: "ร่าง", slug: "draft", status: "DRAFT" } });
    const res = await articleRoute(apiRequest("GET", "/api/v1/public/articles/draft"), ctx({ slug: "draft" }));
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ success: false, error: { code: "NOT_FOUND" } });
    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).viewCount).toBe(0);
  });
});
```

This file signs nobody in, so it needs no `better-auth/next-js` mock; `content-helpers.ts` still imports `auth`, which loads without it.

Run: `npm run test:db -- tests/db/public-content.db.test.ts`
Expected: FAIL. The route modules and the public service do not exist.

- [ ] **Step 2: Write the service**

`src/features/articles/_internal/public.service.ts`:

```ts
import "server-only";
import type { Prisma } from "@/generated/prisma";
import type { Locale } from "@/shared/lib/i18n/config";
import { prisma } from "@/shared/lib/infra/prisma";
import { makeExcerpt, prepareArticle } from "./html";
import { pickTranslation } from "./rules";
import type { ArticleType, PublicArticle, PublicArticleLink, PublicArticleResult, PublicCategory } from "./types";

/** An article is public when its Thai translation is published: English is never published without it (spec §4). */
const PUBLISHED: Prisma.ArticleWhereInput = { translations: { some: { locale: "th", status: "PUBLISHED" } } };

/** Lists leave out the articles of a hidden category; their own URLs still work (plan decision 15). */
const LISTED: Prisma.ArticleWhereInput = { ...PUBLISHED, OR: [{ categoryId: null }, { category: { isActive: true } }] };

const CATEGORY_INCLUDE = {
  translations: true,
  _count: { select: { articles: { where: PUBLISHED } } },
} satisfies Prisma.CategoryInclude;
type CategoryRow = Prisma.CategoryGetPayload<{ include: typeof CATEGORY_INCLUDE }>;

const LINK_INCLUDE = {
  translations: {
    where: { status: "PUBLISHED" },
    select: { locale: true, title: true, slug: true, excerpt: true, contentText: true },
  },
  category: { include: { translations: true } },
} satisfies Prisma.ArticleInclude;
type LinkRow = Prisma.ArticleGetPayload<{ include: typeof LINK_INCLUDE }>;

const ARTICLE_INCLUDE = {
  article: { include: { translations: { where: { status: "PUBLISHED" } }, category: { include: { translations: true } } } },
} satisfies Prisma.ArticleTranslationInclude;

type CategoryRef = { slug: string; isActive: boolean; translations: Array<{ locale: Locale; name: string }> };

function toPublicCategory(row: CategoryRow, locale: Locale): PublicCategory {
  const text = pickTranslation(row.translations, locale);
  return {
    id: row.id,
    slug: row.slug,
    icon: row.icon,
    name: text?.name ?? row.slug,
    description: text?.description ?? null,
    articleCount: row._count.articles,
  };
}

/** The category to show beside an article: none when it is hidden (plan decision 15). */
function categoryLink(category: CategoryRef | null, locale: Locale): { slug: string; name: string } | null {
  if (!category || !category.isActive) return null;
  return { slug: category.slug, name: pickTranslation(category.translations, locale)?.name ?? category.slug };
}

function toLink(row: LinkRow, locale: Locale): PublicArticleLink | null {
  const text = pickTranslation(row.translations, locale);
  if (!text) return null;
  return {
    id: row.id,
    type: row.type,
    title: text.title,
    slug: text.slug,
    excerpt: makeExcerpt(text.excerpt, text.contentText),
    contentLocale: text.locale,
    category: categoryLink(row.category, locale),
  };
}

export async function listPublicCategories(locale: Locale): Promise<PublicCategory[]> {
  const rows = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: CATEGORY_INCLUDE,
  });
  return rows.map((row) => toPublicCategory(row, locale));
}

export async function getPublicCategory(locale: Locale, slug: string): Promise<PublicCategory | null> {
  const row = await prisma.category.findFirst({ where: { slug, isActive: true }, include: CATEGORY_INCLUDE });
  return row ? toPublicCategory(row, locale) : null;
}

/** Published articles as links, without those of a hidden category. In `/en` an article without a published English translation appears with its Thai text. */
export async function listPublicArticles(params: {
  locale: Locale;
  categoryId?: string;
  type?: ArticleType;
  orderBy?: "manual" | "views";
  limit?: number;
  excludeId?: string;
}): Promise<PublicArticleLink[]> {
  const rows = await prisma.article.findMany({
    where: {
      ...LISTED,
      ...(params.categoryId ? { categoryId: params.categoryId } : {}),
      ...(params.type ? { type: params.type } : {}),
      ...(params.excludeId ? { id: { not: params.excludeId } } : {}),
    },
    orderBy:
      params.orderBy === "views"
        ? [{ viewCount: "desc" }, { createdAt: "desc" }]
        : [{ sortOrder: "asc" }, { createdAt: "desc" }],
    take: Math.min(params.limit ?? 100, 100),
    include: LINK_INCLUDE,
  });
  return rows.flatMap((row) => {
    const link = toLink(row, params.locale);
    return link ? [link] : [];
  });
}

/**
 * The article for `/[locale]/a/[slug]` (spec §6, plan decision 9).
 * - A published translation in `locale` has this slug: found.
 * - Only the other language has this slug: redirect to this language's slug when that translation is published;
 *   otherwise, for `/en`, found with the Thai text (`contentLocale: "th"`).
 * - Nothing published has this slug: missing.
 */
export async function getPublicArticle(locale: Locale, slug: string): Promise<PublicArticleResult> {
  // `article: PUBLISHED` holds the two-language rule here too: an English row is public only while its Thai one is.
  const matches = await prisma.articleTranslation.findMany({
    where: { slug, status: "PUBLISHED", article: PUBLISHED },
    include: ARTICLE_INCLUDE,
  });
  const exact = matches.find((match) => match.locale === locale);
  const hit = exact ?? matches[0];
  if (!hit) return { kind: "missing" };

  const published = hit.article.translations;
  if (!exact) {
    const sameArticleHere = published.find((t) => t.locale === locale);
    if (sameArticleHere) return { kind: "redirect", slug: sameArticleHere.slug };
    if (hit.locale !== "th") return { kind: "missing" };
  }

  const { html, toc } = prepareArticle(hit.content);
  const category = categoryLink(hit.article.category, locale);
  const alternates: Partial<Record<Locale, string>> = {};
  for (const t of published) alternates[t.locale] = t.slug;

  const article: PublicArticle = {
    id: hit.article.id,
    type: hit.article.type,
    title: hit.title,
    slug: hit.slug,
    excerpt: makeExcerpt(hit.excerpt, hit.contentText),
    contentLocale: hit.locale,
    category,
    categoryId: category ? hit.article.categoryId : null,
    html,
    toc,
    publishedAt: hit.publishedAt?.toISOString() ?? null,
    updatedAt: hit.updatedAt.toISOString(),
    alternates,
  };
  return { kind: "found", article };
}

/** One more view. Raw SQL on purpose: a Prisma update would also move `updated_at`, which orders the admin list. */
export async function recordArticleView(articleId: string): Promise<void> {
  await prisma.$executeRaw`UPDATE articles SET view_count = view_count + 1 WHERE id = ${articleId}::uuid`;
}
```

In `src/features/articles/server.ts`, add:

```ts
export {
  getPublicArticle,
  getPublicCategory,
  listPublicArticles,
  listPublicCategories,
  recordArticleView,
} from "./_internal/public.service";
```

- [ ] **Step 3: Write the route handlers**

`src/app/api/v1/public/categories/route.ts`:

```ts
import { cleanQuery, listPublicCategories, publicLocaleQuery } from "@/features/articles/server";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Spec §8: the active categories with their number of published articles. No sign-in. */
export async function GET(request: Request) {
  try {
    const { locale } = publicLocaleQuery.parse(cleanQuery(new URL(request.url).searchParams));
    return ok(await listPublicCategories(locale));
  } catch (error) {
    return handleApiError(error);
  }
}
```

`src/app/api/v1/public/articles/route.ts`:

```ts
import { cleanQuery, getPublicCategory, listPublicArticles, publicArticlesQuery } from "@/features/articles/server";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Spec §8: published articles, optionally of one category (by its slug) and one type. No sign-in. */
export async function GET(request: Request) {
  try {
    const query = publicArticlesQuery.parse(cleanQuery(new URL(request.url).searchParams));
    if (query.category === undefined) return ok(await listPublicArticles({ locale: query.locale, type: query.type }));

    const category = await getPublicCategory(query.locale, query.category);
    if (!category) return ok([]);
    return ok(await listPublicArticles({ locale: query.locale, type: query.type, categoryId: category.id }));
  } catch (error) {
    return handleApiError(error);
  }
}
```

`src/app/api/v1/public/articles/[slug]/route.ts`:

```ts
import { cleanQuery, decodeSlug, getPublicArticle, publicLocaleQuery, recordArticleView } from "@/features/articles/server";
import { fail, ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ slug: string }> };

/** Spec §8: one published article, and one more view. A slug of the other language answers with this language's article. */
export async function GET(request: Request, { params }: Ctx) {
  try {
    const { locale } = publicLocaleQuery.parse(cleanQuery(new URL(request.url).searchParams));
    let result = await getPublicArticle(locale, decodeSlug((await params).slug));
    if (result.kind === "redirect") result = await getPublicArticle(locale, result.slug);
    if (result.kind !== "found") return fail("NOT_FOUND", "ไม่พบบทความ", 404);
    await recordArticleView(result.article.id);
    return ok(result.article);
  } catch (error) {
    return handleApiError(error);
  }
}
```

- [ ] **Step 4: Run the tests**

Run: `npm run test:db -- tests/db/public-content.db.test.ts`
Expected: PASS, +11 tests.

Run: `npm run check`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add src/features/articles src/app/api/v1/public tests/db/public-content.db.test.ts
git commit -m "feat(articles): public reads with language fallback, and the public API"
```

---

### Task 8: Admin categories page and the staff E2E path

**Files:**
- Create: `src/shared/lib/i18n/messages/content.ts`
- Create: `src/features/articles/components/admin/api.ts`, `api.test.ts`, `fields.tsx`, `category-manager.tsx`
- Create: `src/app/admin/categories/page.tsx`
- Create: `e2e/staff.ts`, `e2e/staff.spec.ts`
- Modify: `src/shared/lib/i18n/messages.ts`, `src/shared/lib/i18n/messages/admin.ts`, `src/shared/components/ui.ts`, `src/features/auth/_internal/admin-nav.ts`, `src/features/articles/index.ts`, `e2e/global-setup.ts`, `package.json`, `package-lock.json`

**Interfaces:**
- Consumes: `requireStaffPage` (Task 2); `listCategories` (Task 5); `AdminCategory`, `slugifyLatin` (Task 4); `FOCUS_RING`, `ADMIN_NAV` (Task 2); the category API of Task 5; `scripts/admin-create.ts` (`--email`, `--name`, password from `ADMIN_PASSWORD`).
- Produces:
  - `BTN_PRIMARY: string` in `@/shared/components/ui`.
  - `adminFetch<T>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T>`, `class ApiCallError extends Error { code: string; status: number }`, `errorKey(error: unknown): string` in `components/admin/api.ts`.
  - `TextField`, `TextAreaField`, `SelectField` in `components/admin/fields.tsx` (props in Step 5).
  - `CategoryManager({ initial }: { initial: AdminCategory[] })` from `@/features/articles`.
  - Message keys `cat.*`, `content.saved`, `content.error.*`, `admin.nav.categories`.
  - E2E: `E2E_ADMIN: { email: string; password: string; name: string }`, `signInAsAdmin(page: Page, callback?: string): Promise<void>` in `e2e/staff.ts`. The account exists in `ufaq_test` after global setup.

- [ ] **Step 1: Install the icon package**

```bash
npm install lucide-react@^0.576.0
```

- [ ] **Step 2: Write the failing unit test for the API helper**

`src/features/articles/components/admin/api.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { adminFetch, ApiCallError, errorKey } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(response: Response | Error) {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("adminFetch", () => {
  it("sends JSON and returns the data of a successful answer", async () => {
    const fetchMock = stubFetch(Response.json({ success: true, data: { id: "1" } }, { status: 201 }));
    expect(await adminFetch("POST", "/api/v1/admin/categories", { slug: "a" })).toEqual({ id: "1" });
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/admin/categories", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"slug":"a"}',
    });
  });

  it("sends no body and no content type without one", async () => {
    const fetchMock = stubFetch(Response.json({ success: true, data: [] }));
    await adminFetch("GET", "/api/v1/admin/categories");
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/admin/categories", { method: "GET", headers: undefined, body: undefined });
  });

  it("returns undefined for an answer without data", async () => {
    stubFetch(Response.json({ success: true }));
    expect(await adminFetch("DELETE", "/api/v1/admin/categories/1")).toBeUndefined();
  });

  it("throws ApiCallError with the API's code and status", async () => {
    stubFetch(Response.json({ success: false, error: { code: "SLUG_TAKEN", message: "x" } }, { status: 409 }));
    await expect(adminFetch("POST", "/x", {})).rejects.toMatchObject({ name: "ApiCallError", code: "SLUG_TAKEN", status: 409 });
  });

  it("throws NETWORK when the request fails and UNKNOWN when the answer is not the API's JSON", async () => {
    stubFetch(new TypeError("failed to fetch"));
    await expect(adminFetch("GET", "/x")).rejects.toMatchObject({ code: "NETWORK", status: 0 });
    stubFetch(new Response("<html>", { status: 502 }));
    await expect(adminFetch("GET", "/x")).rejects.toMatchObject({ code: "UNKNOWN", status: 502 });
  });
});

describe("errorKey", () => {
  it("maps the API's codes to message keys, and anything else to the generic one", () => {
    expect(errorKey(new ApiCallError("SLUG_TAKEN", 409))).toBe("content.error.slugTaken");
    expect(errorKey(new ApiCallError("EN_NEEDS_TH_PUBLISHED", 422))).toBe("content.error.enNeedsTh");
    expect(errorKey(new ApiCallError("UNAUTHORIZED", 401))).toBe("content.error.forbidden");
    expect(errorKey(new ApiCallError("SOMETHING_NEW", 500))).toBe("content.error.generic");
    expect(errorKey(new Error("boom"))).toBe("content.error.generic");
  });
});
```

Run: `npx vitest run src/features/articles/components`
Expected: FAIL. `./api` does not exist.

- [ ] **Step 3: Write the API helper**

`src/features/articles/components/admin/api.ts`:

```ts
/** Calls to /api/v1/admin/* from the admin client components. The browser adds the Origin header the API checks. */

export class ApiCallError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
  ) {
    super(code);
    this.name = "ApiCallError";
  }
}

type Envelope = { success?: boolean; data?: unknown; error?: { code?: string } } | null;

/** Returns `data` of the API's `{ success: true, data }`; throws ApiCallError for anything else. */
export async function adminFetch<T = void>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiCallError("NETWORK", 0);
  }
  const json = (await response.json().catch(() => null)) as Envelope;
  if (!response.ok || !json?.success) throw new ApiCallError(json?.error?.code ?? "UNKNOWN", response.status);
  return json.data as T;
}

const ERROR_KEYS: Record<string, string> = {
  SLUG_TAKEN: "content.error.slugTaken",
  REORDER_MISMATCH: "content.error.reorderMismatch",
  EN_NEEDS_TH_PUBLISHED: "content.error.enNeedsTh",
  CONTENT_REQUIRED: "content.error.contentRequired",
  CATEGORY_NOT_FOUND: "content.error.categoryNotFound",
  VALIDATION_ERROR: "content.error.validation",
  UNAUTHORIZED: "content.error.forbidden",
  FORBIDDEN: "content.error.forbidden",
  NOT_FOUND: "content.error.notFound",
  NETWORK: "content.error.network",
};

/** The message key to show for a failed call. */
export function errorKey(error: unknown): string {
  return (error instanceof ApiCallError && ERROR_KEYS[error.code]) || "content.error.generic";
}
```

Run: `npx vitest run src/features/articles/components`
Expected: PASS, +6 tests.

- [ ] **Step 4: Add the messages, the button class and the navigation entry**

`src/shared/lib/i18n/messages/content.ts`:

```ts
import type { Message } from "../messages";

/** Admin pages for categories and articles. */
export const MESSAGES: Record<string, Message> = {
  "content.saved": { th: "บันทึกแล้ว", en: "Saved" },
  "content.error.slugTaken": { th: "slug นี้ถูกใช้แล้ว กรุณาใช้ชื่ออื่น", en: "This slug is already in use. Choose another." },
  "content.error.reorderMismatch": {
    th: "รายการหมวดหมู่เปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่",
    en: "The category list has changed. Reload the page.",
  },
  "content.error.enNeedsTh": {
    th: "เผยแพร่ฉบับภาษาอังกฤษได้เมื่อฉบับภาษาไทยเผยแพร่อยู่เท่านั้น",
    en: "English can be published only while Thai is published.",
  },
  "content.error.contentRequired": { th: "ต้องมีเนื้อหาก่อนเผยแพร่", en: "Add content before publishing." },
  "content.error.categoryNotFound": { th: "ไม่พบหมวดหมู่ที่เลือก", en: "The chosen category no longer exists." },
  "content.error.validation": { th: "ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบแล้วลองใหม่", en: "Some fields are not valid. Check them and try again." },
  "content.error.forbidden": { th: "คุณไม่มีสิทธิ์ทำรายการนี้ กรุณาเข้าสู่ระบบใหม่", en: "You cannot do this. Sign in again." },
  "content.error.notFound": { th: "ไม่พบรายการนี้แล้ว กรุณาโหลดหน้าใหม่", en: "This item no longer exists. Reload the page." },
  "content.error.network": { th: "เชื่อมต่อไม่ได้ กรุณาลองใหม่", en: "Could not connect. Try again." },
  "content.error.generic": { th: "บันทึกไม่สำเร็จ กรุณาลองใหม่", en: "Could not save. Try again." },

  "cat.title": { th: "หมวดหมู่", en: "Categories" },
  "cat.sub": {
    th: "หมวดหมู่แสดงบน Portal ตามลำดับในตารางนี้",
    en: "Categories appear on the Portal in the order of this table.",
  },
  "cat.new": { th: "เพิ่มหมวดหมู่ใหม่", en: "New category" },
  "cat.edit": { th: "แก้ไขหมวดหมู่: {name}", en: "Edit category: {name}" },
  "cat.field.thName": { th: "ชื่อ (ไทย)", en: "Name (Thai)" },
  "cat.field.thDescription": { th: "คำอธิบาย (ไทย)", en: "Description (Thai)" },
  "cat.field.enName": { th: "ชื่อ (อังกฤษ)", en: "Name (English)" },
  "cat.field.enDescription": { th: "คำอธิบาย (อังกฤษ)", en: "Description (English)" },
  "cat.field.enHint": { th: "เว้นว่างได้ Portal ภาษาอังกฤษจะแสดงชื่อภาษาไทยแทน", en: "Optional. Without it the English Portal shows the Thai name." },
  "cat.field.slug": { th: "Slug", en: "Slug" },
  "cat.field.slugHint": {
    th: "ใช้ใน URL ของหมวดหมู่ ตัวอักษร a-z ตัวเลข และขีดกลาง เปลี่ยนภายหลังไม่ได้",
    en: "Used in the category URL. Letters a-z, digits and hyphens. It cannot be changed later.",
  },
  "cat.field.icon": { th: "ไอคอน", en: "Icon" },
  "cat.field.iconHint": { th: "อีโมจิหรือตัวอักษร 1-2 ตัว เว้นว่างได้", en: "An emoji or one or two letters. Optional." },
  "cat.field.active": { th: "แสดงบน Portal", en: "Show on the Portal" },
  "cat.create": { th: "เพิ่มหมวดหมู่", en: "Add category" },
  "cat.save": { th: "บันทึก", en: "Save" },
  "cat.cancel": { th: "ยกเลิก", en: "Cancel" },
  "cat.col.order": { th: "ลำดับ", en: "Order" },
  "cat.col.name": { th: "ชื่อ", en: "Name" },
  "cat.col.slug": { th: "Slug", en: "Slug" },
  "cat.col.articles": { th: "บทความ", en: "Articles" },
  "cat.col.status": { th: "สถานะ", en: "Status" },
  "cat.col.actions": { th: "จัดการ", en: "Actions" },
  "cat.status.active": { th: "แสดง", en: "Shown" },
  "cat.status.hidden": { th: "ซ่อน", en: "Hidden" },
  "cat.action.up": { th: "เลื่อน {name} ขึ้น", en: "Move {name} up" },
  "cat.action.down": { th: "เลื่อน {name} ลง", en: "Move {name} down" },
  "cat.action.edit": { th: "แก้ไข", en: "Edit" },
  "cat.action.hide": { th: "ซ่อน", en: "Hide" },
  "cat.action.show": { th: "แสดง", en: "Show" },
  "cat.action.delete": { th: "ลบ", en: "Delete" },
  "cat.action.of": { th: "{action} {name}", en: "{action} {name}" },
  "cat.deleteConfirm": {
    th: "ลบหมวดหมู่ “{name}” ใช่ไหม บทความในหมวดนี้จะไม่ถูกลบ แต่จะไม่มีหมวดหมู่",
    en: "Delete the category “{name}”? Its articles are kept, without a category.",
  },
  "cat.empty": { th: "ยังไม่มีหมวดหมู่", en: "No categories yet" },
};
```

In `src/shared/lib/i18n/messages.ts`, add `import { MESSAGES as content } from "./messages/content";` after the `admin` import and `...content,` after `...admin,`.

In `src/shared/lib/i18n/messages/admin.ts`, add after `"admin.nav.home"`:

```ts
  "admin.nav.categories": { th: "หมวดหมู่", en: "Categories" },
```

In `src/shared/components/ui.ts`, add:

```ts
/** The primary button: on-brand text on the deep brand colour (Liyon's .btn-pri puts white on --brand, 3.5:1). */
export const BTN_PRIMARY = `inline-flex h-10 items-center justify-center gap-2 rounded-[12px] bg-brand-deep px-5 text-[14.5px] font-bold text-on-brand hover:brightness-110 disabled:opacity-60 ${FOCUS_RING}`;
```

In `src/features/auth/_internal/admin-nav.ts`, the list becomes:

```ts
export const ADMIN_NAV: ReadonlyArray<{ href: string; key: string }> = [
  { href: "/admin", key: "admin.nav.home" },
  { href: "/admin/categories", key: "admin.nav.categories" },
];
```

- [ ] **Step 5: Write the form fields**

`src/features/articles/components/admin/fields.tsx`:

```tsx
"use client";

import { useId, type ReactNode } from "react";

type Common = { label: string; hint?: string; lang?: string; disabled?: boolean };

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint ? (
        <span className="hint" id={`${id}-hint`}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export function TextField(props: Common & { value: string; onChange: (value: string) => void; maxLength?: number }) {
  const id = useId();
  return (
    <Field id={id} label={props.label} hint={props.hint}>
      <input
        id={id}
        className="input"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        maxLength={props.maxLength}
        lang={props.lang}
        disabled={props.disabled}
        aria-describedby={props.hint ? `${id}-hint` : undefined}
      />
    </Field>
  );
}

export function TextAreaField(props: Common & { value: string; onChange: (value: string) => void; maxLength?: number; rows?: number }) {
  const id = useId();
  return (
    <Field id={id} label={props.label} hint={props.hint}>
      <textarea
        id={id}
        className="textarea"
        rows={props.rows ?? 2}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        maxLength={props.maxLength}
        lang={props.lang}
        disabled={props.disabled}
        aria-describedby={props.hint ? `${id}-hint` : undefined}
      />
    </Field>
  );
}

export function SelectField(
  props: Common & {
    value: string;
    onChange: (value: string) => void;
    options: Array<{ value: string; label: string; disabled?: boolean }>;
  },
) {
  const id = useId();
  return (
    <Field id={id} label={props.label} hint={props.hint}>
      <select
        id={id}
        className="select"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        disabled={props.disabled}
        aria-describedby={props.hint ? `${id}-hint` : undefined}
      >
        {props.options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}
```

- [ ] **Step 6: Write the category manager and its page**

`src/features/articles/components/admin/category-manager.tsx`:

```tsx
"use client";

import { useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";
import type { AdminCategory } from "../../_internal/types";
import { slugifyLatin } from "../../_internal/category-slug";
import { adminFetch, errorKey } from "./api";
import { TextAreaField, TextField } from "./fields";

const API = "/api/v1/admin/categories";

interface Draft {
  id: string | null;
  slug: string;
  /** false until staff type in the slug field: until then the slug follows the English name */
  slugTyped: boolean;
  icon: string;
  isActive: boolean;
  thName: string;
  thDescription: string;
  enName: string;
  enDescription: string;
}

const EMPTY: Draft = {
  id: null,
  slug: "",
  slugTyped: false,
  icon: "",
  isActive: true,
  thName: "",
  thDescription: "",
  enName: "",
  enDescription: "",
};

function toDraft(category: AdminCategory): Draft {
  return {
    id: category.id,
    slug: category.slug,
    slugTyped: true,
    icon: category.icon ?? "",
    isActive: category.isActive,
    thName: category.th.name,
    thDescription: category.th.description ?? "",
    enName: category.en?.name ?? "",
    enDescription: category.en?.description ?? "",
  };
}

/** The whole /admin/categories page below its heading: the form to add or edit one category, and the ordered table. */
export function CategoryManager({ initial }: { initial: AdminCategory[] }) {
  const t = useT();
  const [categories, setCategories] = useState(initial);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const set = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));

  /** Runs one change, then reads the list again. Returns whether it worked. */
  const run = async (change: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    try {
      await change();
      setCategories(await adminFetch<AdminCategory[]>("GET", API));
      return true;
    } catch (error) {
      setProblem(errorKey(error));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const th = { name: draft.thName, description: draft.thDescription };
    const en = draft.enName.trim() ? { name: draft.enName, description: draft.enDescription } : null;
    const body = { icon: draft.icon, isActive: draft.isActive, th, en };
    const worked = await run(() =>
      draft.id ? adminFetch("PATCH", `${API}/${draft.id}`, body) : adminFetch("POST", API, { slug: draft.slug, ...body }),
    );
    if (worked) setDraft(EMPTY);
  };

  const move = (index: number, delta: -1 | 1) => {
    const ids = categories.map((category) => category.id);
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    void run(() => adminFetch("POST", `${API}/reorder`, { ids }));
  };

  const remove = (category: AdminCategory) => {
    if (!window.confirm(t("cat.deleteConfirm", { name: category.th.name }))) return;
    if (draft.id === category.id) setDraft(EMPTY);
    void run(() => adminFetch("DELETE", `${API}/${category.id}`));
  };

  const editing = draft.id ? categories.find((category) => category.id === draft.id) : undefined;
  const actionLabel = (action: string, category: AdminCategory) => t("cat.action.of", { action, name: category.th.name });

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4 rounded-[16px] bg-surface px-6 py-6">
        <h2 className="text-[18px] font-bold">{editing ? t("cat.edit", { name: editing.th.name }) : t("cat.new")}</h2>
        <div className="form-grid">
          <TextField label={t("cat.field.thName")} value={draft.thName} onChange={(thName) => set({ thName })} maxLength={255} lang="th" />
          <TextField
            label={t("cat.field.enName")}
            hint={t("cat.field.enHint")}
            value={draft.enName}
            onChange={(enName) => set(draft.id || draft.slugTyped ? { enName } : { enName, slug: slugifyLatin(enName) })}
            maxLength={255}
            lang="en"
          />
          <TextAreaField
            label={t("cat.field.thDescription")}
            value={draft.thDescription}
            onChange={(thDescription) => set({ thDescription })}
            maxLength={2000}
            lang="th"
          />
          <TextAreaField
            label={t("cat.field.enDescription")}
            value={draft.enDescription}
            onChange={(enDescription) => set({ enDescription })}
            maxLength={2000}
            lang="en"
          />
          <TextField
            label={t("cat.field.slug")}
            hint={t("cat.field.slugHint")}
            value={draft.slug}
            onChange={(slug) => set({ slug, slugTyped: true })}
            maxLength={100}
            lang="en"
            disabled={draft.id !== null}
          />
          <TextField label={t("cat.field.icon")} hint={t("cat.field.iconHint")} value={draft.icon} onChange={(icon) => set({ icon })} maxLength={50} />
        </div>
        <label className="flex items-center gap-2 text-[14px] font-semibold">
          <input type="checkbox" checked={draft.isActive} onChange={(event) => set({ isActive: event.target.checked })} className="size-4" />
          {t("cat.field.active")}
        </label>
        {problem ? (
          <p role="alert" className="text-[14px] font-semibold text-[var(--tone-red-ink)]" data-testid="category-problem">
            {t(problem)}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy} className={BTN_PRIMARY}>
            {draft.id ? t("cat.save") : t("cat.create")}
          </button>
          {draft.id ? (
            <button type="button" className={`btn-sm ${FOCUS_RING}`} onClick={() => setDraft(EMPTY)}>
              {t("cat.cancel")}
            </button>
          ) : null}
        </div>
      </form>

      <div className="dt-wrap">
        <div className="scroll">
          <table className="dt">
            <thead>
              <tr>
                <th scope="col">{t("cat.col.order")}</th>
                <th scope="col">{t("cat.col.name")}</th>
                <th scope="col">{t("cat.col.slug")}</th>
                <th scope="col" className="num">
                  {t("cat.col.articles")}
                </th>
                <th scope="col">{t("cat.col.status")}</th>
                <th scope="col">{t("cat.col.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {categories.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    {t("cat.empty")}
                  </td>
                </tr>
              ) : null}
              {categories.map((category, index) => (
                <tr key={category.id} data-testid={`category-row-${category.slug}`}>
                  <td className="nowrap">
                    <button
                      type="button"
                      className={`btn-sm ${FOCUS_RING}`}
                      aria-label={t("cat.action.up", { name: category.th.name })}
                      disabled={busy || index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp aria-hidden />
                    </button>{" "}
                    <button
                      type="button"
                      className={`btn-sm ${FOCUS_RING}`}
                      aria-label={t("cat.action.down", { name: category.th.name })}
                      disabled={busy || index === categories.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown aria-hidden />
                    </button>
                  </td>
                  <td>
                    <span lang="th">
                      {category.icon ? `${category.icon} ` : ""}
                      {category.th.name}
                    </span>
                    <br />
                    <span className="muted" lang="en">
                      {category.en?.name ?? "—"}
                    </span>
                  </td>
                  <td className="muted">{category.slug}</td>
                  <td className="num">{category.articleCount}</td>
                  <td>
                    <span className={`st ${category.isActive ? "ok" : "off"}`}>
                      {category.isActive ? t("cat.status.active") : t("cat.status.hidden")}
                    </span>
                  </td>
                  <td className="acts nowrap">
                    <button
                      type="button"
                      className={`btn-sm ${FOCUS_RING}`}
                      aria-label={actionLabel(t("cat.action.edit"), category)}
                      disabled={busy}
                      onClick={() => {
                        setProblem(null);
                        setDraft(toDraft(category));
                      }}
                    >
                      {t("cat.action.edit")}
                    </button>{" "}
                    <button
                      type="button"
                      className={`btn-sm ${FOCUS_RING}`}
                      aria-label={actionLabel(category.isActive ? t("cat.action.hide") : t("cat.action.show"), category)}
                      disabled={busy}
                      onClick={() => void run(() => adminFetch("PATCH", `${API}/${category.id}`, { isActive: !category.isActive }))}
                    >
                      {category.isActive ? t("cat.action.hide") : t("cat.action.show")}
                    </button>{" "}
                    <button
                      type="button"
                      className={`btn-sm btn-danger ${FOCUS_RING}`}
                      aria-label={actionLabel(t("cat.action.delete"), category)}
                      disabled={busy}
                      onClick={() => remove(category)}
                    >
                      {t("cat.action.delete")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
```

In `src/features/articles/index.ts`, add:

```ts
export { CategoryManager } from "./components/admin/category-manager";
```

`src/app/admin/categories/page.tsx`:

```tsx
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
```

(The admin layout already wraps pages in `<main>`: a page never adds another.)

- [ ] **Step 7: Give the E2E run a staff account**

`e2e/staff.ts`:

```ts
import type { Page } from "@playwright/test";

/** The ADMIN account of the E2E run. It exists only in the throwaway ufaq_test database (global-setup creates it). */
export const E2E_ADMIN = {
  email: "e2e-admin@example.com",
  password: "e2e-only-password-0123456789",
  name: "E2E Admin",
};

/** Signs in through the password form of the login page and lands on `callback`. */
export async function signInAsAdmin(page: Page, callback = "/admin"): Promise<void> {
  await page.goto(`/th/login?callbackURL=${encodeURIComponent(callback)}`);
  const form = page.getByTestId("password-login");
  await form.locator("summary").click();
  await form.getByLabel("อีเมล").fill(E2E_ADMIN.email);
  await form.getByLabel("รหัสผ่าน").fill(E2E_ADMIN.password);
  await form.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await page.waitForURL((url) => url.pathname === callback);
}
```

In `e2e/global-setup.ts`:

1. Change the first import to `import { execFileSync, execSync, spawn, type ChildProcess } from "node:child_process";` and add `import { E2E_ADMIN } from "./staff";` after the `E2E_ENV` import.
2. In `globalSetup`, move the two lines that define `tsx` (the comment and `const tsx = …`) to directly after the `execSync("npx prisma migrate deploy", …)` line, and add after them:

```ts
  // The staff account of the run (e2e/staff.ts). The script creates the ADMIN or resets its password, so reruns are fine.
  execFileSync(tsx, ["--conditions=react-server", "scripts/admin-create.ts", "--email", E2E_ADMIN.email, "--name", E2E_ADMIN.name], {
    env: { ...env, ADMIN_PASSWORD: E2E_ADMIN.password },
    stdio: "inherit",
  });
```

The script loads `.env` without overriding variables that are already set, so `DATABASE_URL` from `E2E_ENV` wins and the account goes to `ufaq_test`.

- [ ] **Step 8: Write the E2E test**

`e2e/staff.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { signInAsAdmin } from "./staff";

test("an anonymous visitor of an admin page is sent to the login page and back", async ({ page }) => {
  await page.goto("/admin/categories");
  await expect(page).toHaveURL(/\/th\/login\?callbackURL=%2Fadmin%2Fcategories/);
});

test("staff add, rename, hide and delete a category", async ({ page }) => {
  const stamp = Date.now();
  const slug = `e2e-cat-${stamp}`;
  const row = page.getByTestId(`category-row-${slug}`);

  await signInAsAdmin(page, "/admin/categories");
  await expect(page.getByRole("heading", { level: 1, name: "หมวดหมู่" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "เมนูหลังบ้าน" }).getByRole("link", { name: "หมวดหมู่" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.getByLabel("ชื่อ (ไทย)").fill(`หมวดทดสอบ ${stamp}`);
  await page.getByLabel("ชื่อ (อังกฤษ)").fill(`E2E Cat ${stamp}`);
  await expect(page.getByLabel("Slug")).toHaveValue(slug);
  await page.getByRole("button", { name: "เพิ่มหมวดหมู่", exact: true }).click();
  await expect(row).toContainText(`หมวดทดสอบ ${stamp}`);
  await expect(row).toContainText(`E2E Cat ${stamp}`);
  await expect(row.getByText("แสดง", { exact: true })).toBeVisible();

  await row.getByRole("button", { name: `แก้ไข หมวดทดสอบ ${stamp}` }).click();
  await expect(page.getByLabel("Slug")).toBeDisabled();
  await page.getByLabel("ชื่อ (ไทย)").fill(`หมวดแก้แล้ว ${stamp}`);
  await page.getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect(row).toContainText(`หมวดแก้แล้ว ${stamp}`);

  await row.getByRole("button", { name: `ซ่อน หมวดแก้แล้ว ${stamp}` }).click();
  await expect(row.getByRole("button", { name: `แสดง หมวดแก้แล้ว ${stamp}` })).toBeVisible();

  page.once("dialog", (dialog) => void dialog.accept());
  await row.getByRole("button", { name: `ลบ หมวดแก้แล้ว ${stamp}` }).click();
  await expect(row).toHaveCount(0);
});
```

`AdminHeader` (Task 2) sets `aria-current="page"` on the current entry, which the second assertion reads.

- [ ] **Step 9: Verify**

Run: `npm run check`
Expected: clean. `messages.test.ts` passes with the new slice, `tests/access-guards.test.ts` covers `src/app/admin/categories/page.tsx`, and the `ADMIN_NAV` test still passes (first entry unchanged, hrefs unique).

Run: `npm run test:e2e`
Expected: +2 tests, all pass.

- [ ] **Step 10: Commit**

```bash
git add package.json package-lock.json src/shared src/features/auth/_internal/admin-nav.ts src/features/articles src/app/admin/categories e2e/staff.ts e2e/staff.spec.ts e2e/global-setup.ts
git commit -m "feat(admin): categories page, and a staff account for the E2E run"
```

---

### Task 9: Admin article pages and the editor

**Files:**
- Create: `src/shared/styles/article-content.css`
- Create: `src/features/articles/_internal/form-state.ts`, `form-state.test.ts`
- Create: `src/features/articles/components/admin/rich-text-editor.tsx`, `article-form.tsx`, `status-chip.tsx`
- Create: `src/app/admin/articles/page.tsx`, `src/app/admin/articles/new/page.tsx`, `src/app/admin/articles/[id]/page.tsx`
- Modify: `src/app/globals.css`, `src/shared/lib/i18n/messages/content.ts`, `src/shared/lib/i18n/messages/admin.ts`, `src/features/auth/_internal/admin-nav.ts`, `src/features/articles/index.ts`, `e2e/staff.spec.ts`, `package.json`, `package-lock.json`

**Interfaces:**
- Consumes: `AdminArticle`, `AdminArticleRow`, `ArticleStatus`, `ArticleType`, `articlePath` (Task 4); `listArticles`, `findArticle`, `articleListQuery`, `cleanQuery` (Tasks 4, 6); `listCategories` (Task 5); `adminFetch`, `errorKey`, `TextField`, `TextAreaField`, `SelectField`, `BTN_PRIMARY` (Task 8); the article API of Task 6.
- Produces:
  - `form-state.ts`: `interface LocaleForm { title: string; excerpt: string; content: string; status: ArticleStatus }`, `interface ArticleFormState { type: ArticleType; categoryId: string; sortOrder: number; th: LocaleForm; en: LocaleForm }`, `toFormState(article: AdminArticle | null): ArticleFormState`, `isBlankHtml(html: string): boolean`, `hasEnglish(state: ArticleFormState): boolean`, `withStatus(state, locale: Locale, status: ArticleStatus): ArticleFormState`, `formProblem(state): string | null` (a message key), `toPayload(state, hadEnglish: boolean)` (the body for POST and PATCH).
  - `RichTextEditor({ value, onChange, label, placeholder }: { value: string; onChange: (html: string) => void; label: string; placeholder: string })`.
  - `ArticleForm({ article, categories }: { article: AdminArticle | null; categories: Array<{ id: string; name: string }> })` and `StatusChip({ status, label }: { status: ArticleStatus; label: string })` from `@/features/articles`.
  - CSS class `article-content` (used with `ly-prose` wherever article HTML is shown or edited; Task 10 uses it).
  - Message keys `art.*`, `editor.*`, `admin.nav.articles`.

- [ ] **Step 1: Install the editor**

```bash
npm install @tiptap/react@^3.20.1 @tiptap/starter-kit@^3.20.1 @tiptap/pm@^3.20.1 @tiptap/extension-placeholder@^3.20.1
```

- [ ] **Step 2: Write the failing test for the form state**

`src/features/articles/_internal/form-state.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { formProblem, hasEnglish, isBlankHtml, toFormState, toPayload, withStatus } from "./form-state";
import type { AdminArticle } from "./types";

const article: AdminArticle = {
  id: "a1",
  type: "GUIDE",
  categoryId: "c1",
  sortOrder: 4,
  viewCount: 0,
  updatedAt: "2026-12-09T00:00:00.000Z",
  th: { title: "ไทย", slug: "ไทย-ab12cd", excerpt: null, content: "<p>ไทย</p>", status: "PUBLISHED", publishedAt: null, updatedAt: "" },
  en: { title: "English", slug: "english-ab12cd", excerpt: "Short", content: "<p>English</p>", status: "DRAFT", publishedAt: null, updatedAt: "" },
};

describe("toFormState", () => {
  it("starts a new article as an FAQ draft without a category", () => {
    expect(toFormState(null)).toEqual({
      type: "FAQ",
      categoryId: "",
      sortOrder: 0,
      th: { title: "", excerpt: "", content: "", status: "DRAFT" },
      en: { title: "", excerpt: "", content: "", status: "DRAFT" },
    });
  });

  it("copies a saved article, with empty English fields when there is no English", () => {
    expect(toFormState(article)).toMatchObject({
      type: "GUIDE",
      categoryId: "c1",
      sortOrder: 4,
      th: { title: "ไทย", excerpt: "", content: "<p>ไทย</p>", status: "PUBLISHED" },
      en: { title: "English", excerpt: "Short", status: "DRAFT" },
    });
    expect(toFormState({ ...article, categoryId: null, en: null })).toMatchObject({ categoryId: "", en: { title: "", content: "" } });
  });
});

describe("isBlankHtml and hasEnglish", () => {
  it("treats the editor's empty document as blank", () => {
    expect(isBlankHtml("")).toBe(true);
    expect(isBlankHtml("<p></p>")).toBe(true);
    expect(isBlankHtml("<p>&nbsp; </p><p><br></p>")).toBe(true);
    expect(isBlankHtml("<p>ก</p>")).toBe(false);
  });

  it("says English exists once it has a title or content", () => {
    const empty = toFormState(null);
    expect(hasEnglish(empty)).toBe(false);
    expect(hasEnglish({ ...empty, en: { ...empty.en, content: "<p></p>", title: " " } })).toBe(false);
    expect(hasEnglish({ ...empty, en: { ...empty.en, title: "T" } })).toBe(true);
    expect(hasEnglish({ ...empty, en: { ...empty.en, content: "<p>x</p>" } })).toBe(true);
  });
});

describe("withStatus", () => {
  it("takes English back to draft with Thai, and ignores publishing English beside a Thai draft", () => {
    const both = withStatus(withStatus(toFormState(article), "th", "PUBLISHED"), "en", "PUBLISHED");
    expect(both.en.status).toBe("PUBLISHED");
    const draft = withStatus(both, "th", "DRAFT");
    expect([draft.th.status, draft.en.status]).toEqual(["DRAFT", "DRAFT"]);
    expect(withStatus(draft, "en", "PUBLISHED").en.status).toBe("DRAFT");
  });
});

describe("formProblem", () => {
  const filled = toFormState(article);

  it("accepts a complete form and a new Thai draft with only a title", () => {
    expect(formProblem(filled)).toBeNull();
    const draft = toFormState(null);
    expect(formProblem({ ...draft, th: { ...draft.th, title: "ก" } })).toBeNull();
  });

  it("names what is missing", () => {
    expect(formProblem({ ...filled, th: { ...filled.th, title: " " } })).toBe("art.problem.thTitle");
    expect(formProblem({ ...filled, en: { ...filled.en, title: "" } })).toBe("art.problem.enTitle");
    expect(formProblem({ ...filled, th: { ...filled.th, content: "<p></p>" } })).toBe("content.error.contentRequired");
    expect(formProblem({ ...filled, en: { ...filled.en, status: "PUBLISHED", content: "<p></p>" } })).toBe("content.error.contentRequired");
    expect(formProblem({ ...filled, th: { ...filled.th, status: "DRAFT" }, en: { ...filled.en, status: "PUBLISHED" } })).toBe(
      "content.error.enNeedsTh",
    );
  });
});

describe("toPayload", () => {
  it("sends both languages when English is filled", () => {
    expect(toPayload(toFormState(article), true)).toEqual({
      type: "GUIDE",
      categoryId: "c1",
      sortOrder: 4,
      th: { title: "ไทย", excerpt: "", content: "<p>ไทย</p>", status: "PUBLISHED" },
      en: { title: "English", excerpt: "Short", content: "<p>English</p>", status: "DRAFT" },
    });
  });

  it("leaves English out when it was never there, and sends null to delete one that was", () => {
    const thaiOnly = toFormState({ ...article, categoryId: null, en: null });
    expect(toPayload(thaiOnly, false)).toEqual({
      type: "GUIDE",
      categoryId: null,
      sortOrder: 4,
      th: { title: "ไทย", excerpt: "", content: "<p>ไทย</p>", status: "PUBLISHED" },
    });
    expect(toPayload(thaiOnly, true).en).toBeNull();
  });
});
```

Run: `npx vitest run src/features/articles/_internal/form-state.test.ts`
Expected: FAIL. `./form-state` does not exist.

- [ ] **Step 3: Write the form state**

`src/features/articles/_internal/form-state.ts`:

```ts
import type { Locale } from "@/shared/lib/i18n/config";
import type { AdminArticle, AdminTranslation, ArticleStatus, ArticleType } from "./types";

/** One language in the article form. */
export interface LocaleForm {
  title: string;
  excerpt: string;
  content: string;
  status: ArticleStatus;
}

/** The article form. `categoryId` is "" for no category (the value of the select's first option). */
export interface ArticleFormState {
  type: ArticleType;
  categoryId: string;
  sortOrder: number;
  th: LocaleForm;
  en: LocaleForm;
}

const EMPTY_LOCALE: LocaleForm = { title: "", excerpt: "", content: "", status: "DRAFT" };

function toLocaleForm(translation: AdminTranslation | null): LocaleForm {
  if (!translation) return { ...EMPTY_LOCALE };
  return { title: translation.title, excerpt: translation.excerpt ?? "", content: translation.content, status: translation.status };
}

export function toFormState(article: AdminArticle | null): ArticleFormState {
  return {
    type: article?.type ?? "FAQ",
    categoryId: article?.categoryId ?? "",
    sortOrder: article?.sortOrder ?? 0,
    th: toLocaleForm(article?.th ?? null),
    en: toLocaleForm(article?.en ?? null),
  };
}

/** True for HTML without text: "", the editor's empty `<p></p>`, or only spaces and line breaks. */
export function isBlankHtml(html: string): boolean {
  return html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() === "";
}

/** English is part of the article once it has a title or content. */
export function hasEnglish(state: ArticleFormState): boolean {
  return state.en.title.trim() !== "" || !isBlankHtml(state.en.content);
}

/** The status selects follow spec §4: Thai back to draft takes English with it; English cannot be published beside a Thai draft. */
export function withStatus(state: ArticleFormState, locale: Locale, status: ArticleStatus): ArticleFormState {
  if (locale === "th") {
    const en = status === "DRAFT" ? { ...state.en, status: "DRAFT" as const } : state.en;
    return { ...state, th: { ...state.th, status }, en };
  }
  if (status === "PUBLISHED" && state.th.status !== "PUBLISHED") return state;
  return { ...state, en: { ...state.en, status } };
}

/** The message key of the first thing that stops a save, or null. The API checks the same rules again. */
export function formProblem(state: ArticleFormState): string | null {
  const english = hasEnglish(state);
  if (state.th.title.trim() === "") return "art.problem.thTitle";
  if (english && state.en.title.trim() === "") return "art.problem.enTitle";
  if (english && state.en.status === "PUBLISHED" && state.th.status !== "PUBLISHED") return "content.error.enNeedsTh";
  if (state.th.status === "PUBLISHED" && isBlankHtml(state.th.content)) return "content.error.contentRequired";
  if (english && state.en.status === "PUBLISHED" && isBlankHtml(state.en.content)) return "content.error.contentRequired";
  return null;
}

/**
 * The body for POST /api/v1/admin/articles and PATCH /api/v1/admin/articles/[id]. English is sent when it is filled;
 * `en: null` (delete it) when it was saved before and is now empty; left out when it never existed.
 */
export function toPayload(state: ArticleFormState, hadEnglish: boolean) {
  const base = {
    type: state.type,
    categoryId: state.categoryId || null,
    sortOrder: state.sortOrder,
    th: { ...state.th },
  };
  if (hasEnglish(state)) return { ...base, en: { ...state.en } };
  return hadEnglish ? { ...base, en: null } : base;
}
```

Run: `npx vitest run src/features/articles/_internal/form-state.test.ts`
Expected: PASS, +9 tests.

- [ ] **Step 4: Style article HTML**

`src/shared/styles/article-content.css`:

```css
/* Article HTML, in the editor and on the Portal. Used together with Liyon's .ly-prose, which has no list markers
   (Tailwind's preflight removes them), no code, pre or hr rules. */
.article-content ul { list-style: disc; padding-left: 1.5em; }
.article-content ol { list-style: decimal; padding-left: 1.5em; }
.article-content li > p { margin: 0; }
.article-content h4 { font-weight: 700; margin-top: 1em; }
.article-content a { text-decoration: underline; text-underline-offset: 2px; }
.article-content code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.92em;
  background: var(--isl-soft);
  border-radius: 6px;
  padding: 0.1em 0.35em;
}
.article-content pre { background: var(--isl-soft); border-radius: 12px; padding: 14px 16px; overflow-x: auto; }
.article-content pre code { background: none; padding: 0; }
.article-content hr { border: 0; border-top: 1px solid var(--isl-line); margin: 1.5em 0; }

/* The editor (TipTap adds .ProseMirror to the element that carries our classes). */
.article-content.ProseMirror { min-height: 260px; outline: none; }
.article-content.ProseMirror p.is-editor-empty:first-child::before {
  content: attr(data-placeholder);
  color: var(--text-muted);
  float: left;
  height: 0;
  pointer-events: none;
}
```

In `src/app/globals.css`, add after the `liyon-pages.css` import line:

```css
@import "../shared/styles/article-content.css" layer(components);
```

- [ ] **Step 5: Add the messages and the navigation entry**

In `src/shared/lib/i18n/messages/content.ts`, add before the closing `};`:

```ts
  "art.title": { th: "บทความ", en: "Articles" },
  "art.new": { th: "เขียนบทความ", en: "Write an article" },
  "art.newTitle": { th: "บทความใหม่", en: "New article" },
  "art.editTitle": { th: "แก้ไขบทความ", en: "Edit article" },
  "art.back": { th: "กลับไปรายการบทความ", en: "Back to the article list" },
  "art.filter.label": { th: "กรองบทความ", en: "Filter articles" },
  "art.filter.status": { th: "สถานะ", en: "Status" },
  "art.filter.type": { th: "ประเภท", en: "Type" },
  "art.filter.category": { th: "หมวดหมู่", en: "Category" },
  "art.filter.all": { th: "ทั้งหมด", en: "All" },
  "art.filter.apply": { th: "กรอง", en: "Filter" },
  "art.noCategory": { th: "ไม่มีหมวดหมู่", en: "No category" },
  "art.col.title": { th: "ชื่อเรื่อง", en: "Title" },
  "art.col.type": { th: "ประเภท", en: "Type" },
  "art.col.category": { th: "หมวดหมู่", en: "Category" },
  "art.col.th": { th: "ไทย", en: "Thai" },
  "art.col.en": { th: "อังกฤษ", en: "English" },
  "art.col.updated": { th: "แก้ไขล่าสุด", en: "Last change" },
  "art.type.FAQ": { th: "คำถามที่พบบ่อย", en: "FAQ" },
  "art.type.GUIDE": { th: "คู่มือ", en: "Guide" },
  "art.status.DRAFT": { th: "ร่าง", en: "Draft" },
  "art.status.PUBLISHED": { th: "เผยแพร่", en: "Published" },
  "art.empty": { th: "ไม่พบบทความ", en: "No articles found" },
  "art.pager.label": { th: "หน้าของรายการ", en: "List pages" },
  "art.pager.prev": { th: "ก่อนหน้า", en: "Previous" },
  "art.pager.next": { th: "ถัดไป", en: "Next" },
  "art.pager.at": { th: "หน้า {page} จาก {total}", en: "Page {page} of {total}" },
  "art.field.type": { th: "ประเภท", en: "Type" },
  "art.field.category": { th: "หมวดหมู่", en: "Category" },
  "art.field.sortOrder": { th: "ลำดับในหมวด", en: "Order in the category" },
  "art.field.sortOrderHint": { th: "เลขน้อยแสดงก่อน", en: "Lower numbers come first." },
  "art.field.title": { th: "ชื่อเรื่อง", en: "Title" },
  "art.field.excerpt": { th: "คำโปรย", en: "Excerpt" },
  "art.field.excerptHint": {
    th: "เว้นว่างได้ ระบบจะใช้ 200 ตัวอักษรแรกของเนื้อหา",
    en: "Optional. Without it, the first 200 characters of the content are used.",
  },
  "art.field.content": { th: "เนื้อหา", en: "Content" },
  "art.field.status": { th: "สถานะ", en: "Status" },
  "art.languages": { th: "ภาษาของบทความ", en: "Article languages" },
  "art.tab.th": { th: "ภาษาไทย", en: "Thai" },
  "art.tab.en": { th: "ภาษาอังกฤษ", en: "English" },
  "art.enHint": {
    th: "ฉบับภาษาอังกฤษเว้นว่างได้ Portal ภาษาอังกฤษจะแสดงฉบับภาษาไทยแทน และเผยแพร่ได้เมื่อฉบับภาษาไทยเผยแพร่แล้ว",
    en: "English is optional: without it the English Portal shows the Thai text. It can be published once Thai is published.",
  },
  "art.slug": { th: "ที่อยู่ของบทความ", en: "Article address" },
  "art.viewPublic": { th: "เปิดดูบน Portal", en: "Open on the Portal" },
  "art.save": { th: "บันทึก", en: "Save" },
  "art.delete": { th: "ลบบทความ", en: "Delete article" },
  "art.deleteConfirm": {
    th: "ลบบทความนี้ทั้งสองภาษาใช่ไหม ลบแล้วกู้คืนไม่ได้",
    en: "Delete this article in both languages? This cannot be undone.",
  },
  "art.problem.thTitle": { th: "กรุณาใส่ชื่อเรื่องภาษาไทย", en: "Enter the Thai title." },
  "art.problem.enTitle": { th: "กรุณาใส่ชื่อเรื่องภาษาอังกฤษ", en: "Enter the English title." },

  "editor.toolbar": { th: "จัดรูปแบบข้อความ", en: "Text formatting" },
  "editor.placeholder": { th: "พิมพ์เนื้อหา...", en: "Write the content..." },
  "editor.bold": { th: "ตัวหนา", en: "Bold" },
  "editor.italic": { th: "ตัวเอียง", en: "Italic" },
  "editor.underline": { th: "ขีดเส้นใต้", en: "Underline" },
  "editor.strike": { th: "ขีดฆ่า", en: "Strikethrough" },
  "editor.h2": { th: "หัวข้อใหญ่", en: "Heading" },
  "editor.h3": { th: "หัวข้อย่อย", en: "Subheading" },
  "editor.bullet": { th: "รายการแบบจุด", en: "Bulleted list" },
  "editor.ordered": { th: "รายการแบบตัวเลข", en: "Numbered list" },
  "editor.quote": { th: "ข้อความอ้างอิง", en: "Quote" },
  "editor.link": { th: "ลิงก์", en: "Link" },
  "editor.linkPrompt": { th: "ที่อยู่ของลิงก์ (เว้นว่างเพื่อลบลิงก์)", en: "Link address (leave empty to remove the link)" },
  "editor.undo": { th: "เลิกทำ", en: "Undo" },
  "editor.redo": { th: "ทำซ้ำ", en: "Redo" },
```

In `src/shared/lib/i18n/messages/admin.ts`, add after `"admin.nav.categories"`:

```ts
  "admin.nav.articles": { th: "บทความ", en: "Articles" },
```

In `src/features/auth/_internal/admin-nav.ts`, add `{ href: "/admin/articles", key: "admin.nav.articles" },` between the home and categories entries.

- [ ] **Step 6: Write the editor**

`src/features/articles/components/admin/rich-text-editor.tsx`:

```tsx
"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import Placeholder from "@tiptap/extension-placeholder";
import StarterKit from "@tiptap/starter-kit";
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Redo,
  Strikethrough,
  Underline,
  Undo,
  type LucideIcon,
} from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";

interface Tool {
  key: string;
  icon: LucideIcon;
  active?: boolean;
  disabled?: boolean;
  run: () => void;
}

/**
 * The article editor: TipTap 3 StarterKit (which already contains Link and Underline), headings 2 and 3 only, no images.
 * `value` is the initial HTML; the editor owns the text afterwards and reports every change through `onChange`.
 * The server sanitizes what is saved, so this component does not need to.
 */
export function RichTextEditor({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (html: string) => void;
  label: string;
  placeholder: string;
}) {
  const t = useT();
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Placeholder.configure({ placeholder }),
    ],
    content: value,
    // The page is server-rendered: create the editor after hydration.
    immediatelyRender: false,
    // Re-render on every transaction so the toolbar's pressed states follow the cursor.
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
        class: "ly-prose article-content px-4 py-3",
      },
    },
    onUpdate: ({ editor: current }) => onChange(current.getHTML()),
  });

  if (!editor) return <div className="min-h-[320px] rounded-[12px] bg-soft" aria-hidden />;

  const setLink = () => {
    const current = (editor.getAttributes("link").href as string | undefined) ?? "";
    const href = window.prompt(t("editor.linkPrompt"), current);
    if (href === null) return;
    const chain = editor.chain().focus().extendMarkRange("link");
    if (href.trim() === "") chain.unsetLink().run();
    else chain.setLink({ href: href.trim() }).run();
  };

  const tools: Tool[] = [
    { key: "bold", icon: Bold, active: editor.isActive("bold"), run: () => editor.chain().focus().toggleBold().run() },
    { key: "italic", icon: Italic, active: editor.isActive("italic"), run: () => editor.chain().focus().toggleItalic().run() },
    { key: "underline", icon: Underline, active: editor.isActive("underline"), run: () => editor.chain().focus().toggleUnderline().run() },
    { key: "strike", icon: Strikethrough, active: editor.isActive("strike"), run: () => editor.chain().focus().toggleStrike().run() },
    {
      key: "h2",
      icon: Heading2,
      active: editor.isActive("heading", { level: 2 }),
      run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      key: "h3",
      icon: Heading3,
      active: editor.isActive("heading", { level: 3 }),
      run: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
    },
    { key: "bullet", icon: List, active: editor.isActive("bulletList"), run: () => editor.chain().focus().toggleBulletList().run() },
    { key: "ordered", icon: ListOrdered, active: editor.isActive("orderedList"), run: () => editor.chain().focus().toggleOrderedList().run() },
    { key: "quote", icon: Quote, active: editor.isActive("blockquote"), run: () => editor.chain().focus().toggleBlockquote().run() },
    { key: "link", icon: Link2, active: editor.isActive("link"), run: setLink },
    { key: "undo", icon: Undo, disabled: !editor.can().undo(), run: () => editor.chain().focus().undo().run() },
    { key: "redo", icon: Redo, disabled: !editor.can().redo(), run: () => editor.chain().focus().redo().run() },
  ];

  return (
    <div className="overflow-hidden rounded-[12px] border border-line bg-surface">
      <div role="toolbar" aria-label={t("editor.toolbar")} className="flex flex-wrap gap-1 border-b border-line bg-soft px-2 py-2">
        {tools.map(({ key, icon: Icon, active, disabled, run }) => (
          <button
            key={key}
            type="button"
            aria-label={t(`editor.${key}`)}
            title={t(`editor.${key}`)}
            aria-pressed={active === undefined ? undefined : active}
            disabled={disabled}
            onClick={run}
            className={`grid size-9 place-items-center rounded-[9px] text-ink-2 hover:text-ink disabled:opacity-40 ${
              active ? "bg-surface text-ink" : ""
            } ${FOCUS_RING}`}
          >
            <Icon className="size-4" aria-hidden />
          </button>
        ))}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
```

- [ ] **Step 7: Write the status chip and the article form**

`src/features/articles/components/admin/status-chip.tsx`:

```tsx
import type { ArticleStatus } from "../../_internal/types";

/** Liyon's status chip: green for published, grey for a draft. The label comes from the caller's language. */
export function StatusChip({ status, label }: { status: ArticleStatus; label: string }) {
  return <span className={`st ${status === "PUBLISHED" ? "ok" : "off"}`}>{label}</span>;
}
```

`src/features/articles/components/admin/article-form.tsx`:

```tsx
"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";
import { LOCALES, type Locale } from "@/shared/lib/i18n/config";
import {
  formProblem,
  toFormState,
  toPayload,
  withStatus,
  type ArticleFormState,
  type LocaleForm,
} from "../../_internal/form-state";
import { articlePath } from "../../_internal/paths";
import type { AdminArticle, ArticleStatus, ArticleType } from "../../_internal/types";
import { adminFetch, errorKey } from "./api";
import { SelectField, TextAreaField, TextField } from "./fields";
import { RichTextEditor } from "./rich-text-editor";

const API = "/api/v1/admin/articles";

/**
 * The form of /admin/articles/new (article: null) and /admin/articles/[id]. Both languages are always mounted, so
 * switching the tab never loses what was typed; the hidden one is taken out with `hidden`.
 */
export function ArticleForm({ article, categories }: { article: AdminArticle | null; categories: Array<{ id: string; name: string }> }) {
  const t = useT();
  const router = useRouter();
  const [saved, setSaved] = useState(article);
  const [state, setState] = useState<ArticleFormState>(() => toFormState(article));
  const [tab, setTab] = useState<Locale>("th");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const change = (next: (current: ArticleFormState) => ArticleFormState) => {
    setDone(false);
    setState(next);
  };
  const setLocale = (locale: Locale, patch: Partial<LocaleForm>) =>
    change((current) => ({ ...current, [locale]: { ...current[locale], ...patch } }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = formProblem(state);
    if (found) {
      setProblem(found);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const body = toPayload(state, saved?.en != null);
      if (!saved) {
        const created = await adminFetch<AdminArticle>("POST", API, body);
        router.replace(`/admin/articles/${created.id}`);
        return;
      }
      setSaved(await adminFetch<AdminArticle>("PATCH", `${API}/${saved.id}`, body));
      setDone(true);
    } catch (error) {
      setProblem(errorKey(error));
    }
    setBusy(false);
  };

  const remove = async () => {
    if (!saved || !window.confirm(t("art.deleteConfirm"))) return;
    setBusy(true);
    setProblem(null);
    try {
      await adminFetch("DELETE", `${API}/${saved.id}`);
      router.replace("/admin/articles");
      router.refresh();
    } catch (error) {
      setProblem(errorKey(error));
      setBusy(false);
    }
  };

  const statusOptions = (locale: Locale) => [
    { value: "DRAFT", label: t("art.status.DRAFT") },
    { value: "PUBLISHED", label: t("art.status.PUBLISHED"), disabled: locale === "en" && state.th.status !== "PUBLISHED" },
  ];

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link href="/admin/articles" className={`inline-flex items-center gap-1.5 self-start text-[14px] font-semibold text-ink-2 hover:text-ink ${FOCUS_RING}`}>
          <ArrowLeft className="size-4" aria-hidden />
          {t("art.back")}
        </Link>
        <h1 className="text-[26px] font-bold">{saved ? t("art.editTitle") : t("art.newTitle")}</h1>
      </div>

      <div className="form-grid rounded-[16px] bg-surface px-6 py-6">
        <SelectField
          label={t("art.field.type")}
          value={state.type}
          onChange={(type) => change((current) => ({ ...current, type: type as ArticleType }))}
          options={[
            { value: "FAQ", label: t("art.type.FAQ") },
            { value: "GUIDE", label: t("art.type.GUIDE") },
          ]}
        />
        <SelectField
          label={t("art.field.category")}
          value={state.categoryId}
          onChange={(categoryId) => change((current) => ({ ...current, categoryId }))}
          options={[{ value: "", label: t("art.noCategory") }, ...categories.map((category) => ({ value: category.id, label: category.name }))]}
        />
        <TextField
          label={t("art.field.sortOrder")}
          hint={t("art.field.sortOrderHint")}
          value={String(state.sortOrder)}
          onChange={(text) => change((current) => ({ ...current, sortOrder: Math.min(Number(text.replace(/\D/g, "")) || 0, 100_000) }))}
          maxLength={6}
        />
      </div>

      <div className="rounded-[16px] bg-surface px-6 py-6">
        <div className="tabs" role="tablist" aria-label={t("art.languages")}>
          {LOCALES.map((locale) => (
            <button
              key={locale}
              type="button"
              role="tab"
              id={`tab-${locale}`}
              aria-selected={tab === locale}
              aria-controls={`panel-${locale}`}
              className={`tab ${tab === locale ? "on" : ""} ${FOCUS_RING}`}
              onClick={() => setTab(locale)}
            >
              {t(`art.tab.${locale}`)}
            </button>
          ))}
        </div>

        {LOCALES.map((locale) => {
          const translation = saved?.[locale] ?? null;
          return (
            <div
              key={locale}
              role="tabpanel"
              id={`panel-${locale}`}
              aria-labelledby={`tab-${locale}`}
              data-testid={`panel-${locale}`}
              hidden={tab !== locale}
              className="flex flex-col gap-4"
            >
              {locale === "en" ? <p className="text-[14px] text-ink-2">{t("art.enHint")}</p> : null}
              <TextField
                label={t("art.field.title")}
                value={state[locale].title}
                onChange={(title) => setLocale(locale, { title })}
                maxLength={500}
                lang={locale}
              />
              <TextAreaField
                label={t("art.field.excerpt")}
                hint={t("art.field.excerptHint")}
                value={state[locale].excerpt}
                onChange={(excerpt) => setLocale(locale, { excerpt })}
                maxLength={500}
                lang={locale}
              />
              <div className="field" lang={locale}>
                <span className="text-[13.5px] font-semibold">{t("art.field.content")}</span>
                <RichTextEditor
                  value={state[locale].content}
                  onChange={(content) => setLocale(locale, { content })}
                  label={`${t("art.field.content")} (${t(`art.tab.${locale}`)})`}
                  placeholder={t("editor.placeholder")}
                />
              </div>
              <SelectField
                label={t("art.field.status")}
                value={state[locale].status}
                onChange={(status) => change((current) => withStatus(current, locale, status as ArticleStatus))}
                options={statusOptions(locale)}
              />
              {translation ? (
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-ink-2">
                  <span>{t("art.slug")}:</span>
                  <code data-testid={`slug-${locale}`}>{translation.slug}</code>
                  {translation.status === "PUBLISHED" ? (
                    <a
                      href={articlePath(locale, translation.slug)}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`public-link-${locale}`}
                      className={`inline-flex items-center gap-1 font-semibold text-brand-ink underline ${FOCUS_RING}`}
                    >
                      {t("art.viewPublic")}
                      <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  ) : null}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      {problem ? (
        <p role="alert" className="text-[14px] font-semibold text-[var(--tone-red-ink)]" data-testid="article-problem">
          {t(problem)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className={BTN_PRIMARY}>
          {t("art.save")}
        </button>
        {done ? (
          <span role="status" className="text-[14px] font-semibold text-ink-2" data-testid="article-saved">
            {t("content.saved")}
          </span>
        ) : null}
        {saved ? (
          <button type="button" disabled={busy} onClick={() => void remove()} className={`btn-sm btn-danger ml-auto ${FOCUS_RING}`}>
            {t("art.delete")}
          </button>
        ) : null}
      </div>
    </form>
  );
}
```

The public link is a plain `<a>`: it leaves the `/admin` root layout for the Portal's.

In `src/features/articles/index.ts`, add:

```ts
export { ArticleForm } from "./components/admin/article-form";
export { StatusChip } from "./components/admin/status-chip";
```

- [ ] **Step 8: Write the three pages**

`src/app/admin/articles/page.tsx`:

```tsx
import Link from "next/link";
import { StatusChip } from "@/features/articles";
import { articleListQuery, cleanQuery, listArticles, listCategories } from "@/features/articles/server";
import { requireStaffPage } from "@/features/auth/server";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { makeT } from "@/shared/lib/i18n/translate";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The article list: filters in the URL (`?status=&type=&categoryId=&page=`), newest change first. */
export default async function AdminArticlesPage({ searchParams }: Props) {
  await requireStaffPage("/admin/articles");
  const locale = await getCookieLocale();
  const t = makeT(locale);

  // An unreadable filter (a hand-typed URL) shows the unfiltered list.
  const parsed = articleListQuery.safeParse(cleanQuery(await searchParams));
  const query = parsed.success ? parsed.data : articleListQuery.parse({});
  const [{ data, meta }, categories] = await Promise.all([listArticles(query), listCategories()]);

  const pageHref = (page: number) => {
    const params = new URLSearchParams();
    if (query.status) params.set("status", query.status);
    if (query.type) params.set("type", query.type);
    if (query.categoryId) params.set("categoryId", query.categoryId);
    params.set("page", String(page));
    return `/admin/articles?${params.toString()}`;
  };
  const when = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  });

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-bold">{t("art.title")}</h1>
        <Link href="/admin/articles/new" className={BTN_PRIMARY}>
          {t("art.new")}
        </Link>
      </div>

      <form method="get" action="/admin/articles" aria-label={t("art.filter.label")} className="dt-tools">
        <div className="field">
          <label htmlFor="filter-status">{t("art.filter.status")}</label>
          <select id="filter-status" name="status" defaultValue={query.status ?? ""} className="select">
            <option value="">{t("art.filter.all")}</option>
            <option value="DRAFT">{t("art.status.DRAFT")}</option>
            <option value="PUBLISHED">{t("art.status.PUBLISHED")}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-type">{t("art.filter.type")}</label>
          <select id="filter-type" name="type" defaultValue={query.type ?? ""} className="select">
            <option value="">{t("art.filter.all")}</option>
            <option value="FAQ">{t("art.type.FAQ")}</option>
            <option value="GUIDE">{t("art.type.GUIDE")}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-category">{t("art.filter.category")}</label>
          <select id="filter-category" name="categoryId" defaultValue={query.categoryId ?? ""} className="select">
            <option value="">{t("art.filter.all")}</option>
            <option value="none">{t("art.noCategory")}</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.th.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={`btn-sm self-end ${FOCUS_RING}`}>
          {t("art.filter.apply")}
        </button>
      </form>

      <div className="dt-wrap">
        <div className="scroll">
          <table className="dt">
            <thead>
              <tr>
                <th scope="col">{t("art.col.title")}</th>
                <th scope="col">{t("art.col.type")}</th>
                <th scope="col">{t("art.col.category")}</th>
                <th scope="col">{t("art.col.th")}</th>
                <th scope="col">{t("art.col.en")}</th>
                <th scope="col">{t("art.col.updated")}</th>
              </tr>
            </thead>
            <tbody>
              {data.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    {t("art.empty")}
                  </td>
                </tr>
              ) : null}
              {data.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link href={`/admin/articles/${row.id}`} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
                      {row.th.title}
                    </Link>
                    {row.en ? (
                      <>
                        <br />
                        <span className="muted" lang="en">
                          {row.en.title}
                        </span>
                      </>
                    ) : null}
                  </td>
                  <td>{t(`art.type.${row.type}`)}</td>
                  <td className={row.category ? undefined : "muted"}>{row.category?.name ?? t("art.noCategory")}</td>
                  <td>
                    <StatusChip status={row.th.status} label={t(`art.status.${row.th.status}`)} />
                  </td>
                  <td>{row.en ? <StatusChip status={row.en.status} label={t(`art.status.${row.en.status}`)} /> : <span className="muted">—</span>}</td>
                  <td className="muted nowrap">{when.format(new Date(row.updatedAt))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {meta.totalPages > 1 ? (
        <nav className="pager" aria-label={t("art.pager.label")}>
          {meta.page > 1 ? (
            <Link href={pageHref(meta.page - 1)} className={`btn-sm ${FOCUS_RING}`}>
              {t("art.pager.prev")}
            </Link>
          ) : null}
          <span className="at">{t("art.pager.at", { page: meta.page, total: meta.totalPages })}</span>
          {meta.page < meta.totalPages ? (
            <Link href={pageHref(meta.page + 1)} className={`btn-sm ${FOCUS_RING}`}>
              {t("art.pager.next")}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}
```

`src/app/admin/articles/new/page.tsx`:

```tsx
import { ArticleForm } from "@/features/articles";
import { listCategories } from "@/features/articles/server";
import { requireStaffPage } from "@/features/auth/server";

export default async function AdminNewArticlePage() {
  await requireStaffPage("/admin/articles/new");
  const categories = (await listCategories()).map((category) => ({ id: category.id, name: category.th.name }));
  return <ArticleForm article={null} categories={categories} />;
}
```

`src/app/admin/articles/[id]/page.tsx`:

```tsx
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
```

(Reading `params` touches no data, so the access check is still the first thing that can fail.)

- [ ] **Step 9: Add the E2E test**

In `e2e/staff.spec.ts`, add:

```ts
test("staff write an article in two languages, publish it, edit it and take it back to draft", async ({ page }) => {
  const stamp = Date.now();
  const th = page.getByTestId("panel-th");
  const en = page.getByTestId("panel-en");

  await signInAsAdmin(page, "/admin/articles/new");
  await expect(page.getByRole("heading", { level: 1, name: "บทความใหม่" })).toBeVisible();

  // English cannot be published while Thai is a draft.
  await page.getByRole("tab", { name: "ภาษาอังกฤษ" }).click();
  await expect(en.getByLabel("สถานะ").locator("option[value=PUBLISHED]")).toBeDisabled();

  await page.getByRole("tab", { name: "ภาษาไทย" }).click();
  await th.getByLabel("ชื่อเรื่อง").fill(`บทความทดสอบ ${stamp}`);
  await th.getByRole("textbox", { name: "เนื้อหา (ภาษาไทย)" }).click();
  await page.keyboard.type("เนื้อหาภาษาไทยของบทความทดสอบ");
  await th.getByLabel("สถานะ").selectOption("PUBLISHED");

  await page.getByRole("tab", { name: "ภาษาอังกฤษ" }).click();
  await en.getByLabel("ชื่อเรื่อง").fill(`E2E article ${stamp}`);
  await en.getByRole("textbox", { name: "เนื้อหา (ภาษาอังกฤษ)" }).click();
  await page.keyboard.type("English content of the test article");
  await en.getByLabel("สถานะ").selectOption("PUBLISHED");

  await page.getByRole("button", { name: "บันทึก", exact: true }).click();
  await page.waitForURL(/\/admin\/articles\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: "แก้ไขบทความ" })).toBeVisible();

  // Each language has its own slug and a link to the Portal.
  await expect(page.getByTestId("slug-th")).toHaveText(new RegExp(`^บทความทดสอบ-${stamp}-[a-z0-9]+$`));
  const thaiSlug = await page.getByTestId("slug-th").textContent();
  await expect(page.getByTestId("public-link-th")).toHaveAttribute("href", `/th/a/${encodeURIComponent(thaiSlug!)}`);
  await page.getByRole("tab", { name: "ภาษาอังกฤษ" }).click();
  await expect(page.getByTestId("slug-en")).toHaveText(new RegExp(`^e2e-article-${stamp}-[a-z0-9]+$`));

  // A new title keeps the slug.
  await page.getByRole("tab", { name: "ภาษาไทย" }).click();
  await th.getByLabel("ชื่อเรื่อง").fill(`บทความแก้แล้ว ${stamp}`);
  await page.getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect(page.getByTestId("article-saved")).toBeVisible();
  await expect(page.getByTestId("slug-th")).toHaveText(thaiSlug!);

  // The list shows it as published in both languages.
  const editUrl = page.url();
  await page.goto("/admin/articles?status=PUBLISHED");
  const row = page.getByRole("row").filter({ hasText: `บทความแก้แล้ว ${stamp}` });
  await expect(row).toContainText(`E2E article ${stamp}`);
  await expect(row.getByText("เผยแพร่", { exact: true })).toHaveCount(2);

  // Thai back to draft takes English with it.
  await page.goto(editUrl);
  await th.getByLabel("สถานะ").selectOption("DRAFT");
  await page.getByRole("tab", { name: "ภาษาอังกฤษ" }).click();
  await expect(en.getByLabel("สถานะ")).toHaveValue("DRAFT");
  await page.getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect(page.getByTestId("article-saved")).toBeVisible();
  await expect(page.getByTestId("public-link-en")).toHaveCount(0);
});
```

- [ ] **Step 10: Verify**

Run: `npm run check`
Expected: clean.

Run: `npm run test:e2e`
Expected: +1 test, all pass.

Manual check (dev server on 3010, signed in as an ADMIN made with `npm run admin:create`): open `http://localhost:3010/admin/articles/new`, tab through the toolbar with the keyboard (each button shows a focus ring and its name), make a list and a link, save, and reopen the article: the formatting is still there.

- [ ] **Step 11: Commit**

```bash
git add package.json package-lock.json src/app/globals.css src/shared src/features/auth/_internal/admin-nav.ts src/features/articles src/app/admin/articles e2e/staff.spec.ts
git commit -m "feat(admin): article list, two-language article form and rich text editor"
```

---

### Task 10: Portal pages

**Files:**
- Create: `src/shared/lib/i18n/messages/portal.ts`
- Create: `src/shared/components/portal-header.tsx`, `src/shared/components/not-found-view.tsx`
- Create: `src/features/articles/_internal/portal-view.ts`, `portal-view.test.ts`
- Create: `src/features/articles/components/portal/category-cards.tsx`, `article-list.tsx`
- Create: `src/app/[locale]/not-found.tsx`, `src/app/[locale]/c/[slug]/page.tsx`, `src/app/[locale]/a/[slug]/page.tsx`
- Create: `e2e/portal.spec.ts`
- Modify: `src/app/[locale]/page.tsx`, `src/app/[locale]/layout.tsx`, `src/shared/lib/i18n/messages.ts`, `src/features/articles/server.ts`, `e2e/staff.ts`, `README.md`

**Interfaces:**
- Consumes: `listPublicCategories`, `getPublicCategory`, `listPublicArticles`, `getPublicArticle`, `recordArticleView` (Task 7); `PublicCategory`, `PublicArticleLink`, `ArticleType`, `articlePath`, `categoryPath`, `decodeSlug` (Task 4); CSS class `article-content` (Task 9); `FOCUS_RING` (Task 2); `BrandMark`, `LanguageSwitcher`; `E2E_ADMIN`, `signInAsAdmin` (Task 8); the admin API of Tasks 5 and 6.
- Produces:
  - `groupByType(links: PublicArticleLink[]): Array<{ type: ArticleType; items: PublicArticleLink[] }>` and `hreflangPaths(alternates: Partial<Record<Locale, string>>): Record<string, string> | null` in `_internal/portal-view.ts`.
  - `CategoryCards({ locale, categories })`, `ArticleList({ locale, items })`, `groupByType`, `hreflangPaths` from `@/features/articles/server` (Server Components and server helpers; the Portal never imports `@/features/articles`).
  - `PortalHeader({ locale })`, `NotFoundView()` in `src/shared/components`.
  - Routes `/[locale]` (home), `/[locale]/c/[slug]`, `/[locale]/a/[slug]`; a 404 view with `data-testid="portal-not-found"`.
  - E2E: `adminApi<T>(page: Page, method: "post" | "patch", path: string, data: unknown): Promise<T>` in `e2e/staff.ts`.
  - Message keys `portal.*`.

- [ ] **Step 1: Write the failing unit test**

`src/features/articles/_internal/portal-view.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { groupByType, hreflangPaths } from "./portal-view";
import type { PublicArticleLink } from "./types";

const link = (id: string, type: "FAQ" | "GUIDE"): PublicArticleLink => ({
  id,
  type,
  title: id,
  slug: id,
  excerpt: null,
  contentLocale: "th",
  category: null,
});

describe("groupByType", () => {
  it("puts FAQ before guides and keeps the order inside each group", () => {
    expect(groupByType([link("g1", "GUIDE"), link("f1", "FAQ"), link("g2", "GUIDE"), link("f2", "FAQ")])).toEqual([
      { type: "FAQ", items: [link("f1", "FAQ"), link("f2", "FAQ")] },
      { type: "GUIDE", items: [link("g1", "GUIDE"), link("g2", "GUIDE")] },
    ]);
  });

  it("leaves out an empty group", () => {
    expect(groupByType([link("g1", "GUIDE")])).toEqual([{ type: "GUIDE", items: [link("g1", "GUIDE")] }]);
    expect(groupByType([])).toEqual([]);
  });
});

describe("hreflangPaths", () => {
  it("lists both languages, with Thai as the default, when both are published", () => {
    expect(hreflangPaths({ th: "วิธี-ab12cd", en: "how-ef34gh" })).toEqual({
      th: "/th/a/%E0%B8%A7%E0%B8%B4%E0%B8%98%E0%B8%B5-ab12cd",
      en: "/en/a/how-ef34gh",
      "x-default": "/th/a/%E0%B8%A7%E0%B8%B4%E0%B8%98%E0%B8%B5-ab12cd",
    });
  });

  it("returns null when only one language is published", () => {
    expect(hreflangPaths({ th: "only-thai" })).toBeNull();
    expect(hreflangPaths({})).toBeNull();
  });
});
```

Run: `npx vitest run src/features/articles/_internal/portal-view.test.ts`
Expected: FAIL. `./portal-view` does not exist.

- [ ] **Step 2: Write the helpers**

`src/features/articles/_internal/portal-view.ts`:

```ts
import type { Locale } from "@/shared/lib/i18n/config";
import { articlePath } from "./paths";
import type { ArticleType, PublicArticleLink } from "./types";

const TYPE_ORDER: ArticleType[] = ["FAQ", "GUIDE"];

/** The articles of a category page in two groups, FAQ first; a group without articles is left out. */
export function groupByType(links: PublicArticleLink[]): Array<{ type: ArticleType; items: PublicArticleLink[] }> {
  return TYPE_ORDER.map((type) => ({ type, items: links.filter((link) => link.type === type) })).filter((group) => group.items.length > 0);
}

/** `alternates.languages` for an article page: only when both languages are published (spec §6). */
export function hreflangPaths(alternates: Partial<Record<Locale, string>>): Record<string, string> | null {
  if (!alternates.th || !alternates.en) return null;
  const th = articlePath("th", alternates.th);
  return { th, en: articlePath("en", alternates.en), "x-default": th };
}
```

Run: `npx vitest run src/features/articles/_internal/portal-view.test.ts`
Expected: PASS, +4 tests.

- [ ] **Step 3: Add the messages**

`src/shared/lib/i18n/messages/portal.ts`:

```ts
import type { Message } from "../messages";

/** The public Portal: home, category and article pages. */
export const MESSAGES: Record<string, Message> = {
  "portal.account": { th: "บัญชีของฉัน", en: "My account" },
  "portal.categories": { th: "หมวดหมู่", en: "Categories" },
  "portal.noCategories": { th: "ยังไม่มีหมวดหมู่", en: "No categories yet" },
  "portal.popular": { th: "บทความที่มีผู้อ่านมาก", en: "Most read" },
  "portal.count": { th: "{count} บทความ", en: "{count} articles" },
  "portal.empty": { th: "ยังไม่มีบทความในหมวดนี้", en: "No articles in this category yet" },
  "portal.type.FAQ": { th: "คำถามที่พบบ่อย", en: "Frequently asked questions" },
  "portal.type.GUIDE": { th: "คู่มือ", en: "Guides" },
  "portal.back.home": { th: "กลับหน้าแรก", en: "Back to the home page" },
  "portal.back.category": { th: "กลับไปหมวด {name}", en: "Back to {name}" },
  "portal.toc": { th: "ในหน้านี้", en: "On this page" },
  "portal.thaiOnly": {
    th: "บทความนี้ยังไม่มีฉบับภาษาอังกฤษ จึงแสดงฉบับภาษาไทย",
    en: "This article is not available in English yet. The Thai version is shown.",
  },
  "portal.thaiBadge": { th: "ภาษาไทย", en: "In Thai" },
  "portal.updated": { th: "ปรับปรุงล่าสุด {date}", en: "Last updated {date}" },
  "portal.related": { th: "บทความอื่นในหมวดนี้", en: "More in this category" },
  "portal.notFound.title": { th: "ไม่พบหน้านี้", en: "Page not found" },
  "portal.notFound.body": {
    th: "หน้านี้อาจถูกย้าย ถูกลบ หรือยังไม่เผยแพร่",
    en: "It may have been moved, removed, or not published yet.",
  },
};
```

In `src/shared/lib/i18n/messages.ts`, add `import { MESSAGES as portal } from "./messages/portal";` after the `content` import and `...portal,` after `...content,`.

- [ ] **Step 4: Write the shared Portal pieces**

`src/shared/components/portal-header.tsx`:

```tsx
import Link from "next/link";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { BrandMark } from "./brand-mark";
import { LanguageSwitcher } from "./language-switcher";
import { FOCUS_RING } from "./ui";

/** The header of every Portal content page: the brand (a link home), the account link and the language switch. */
export function PortalHeader({ locale }: { locale: Locale }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-6 py-3">
      <Link href={`/${locale}`} className={`rounded-[11px] ${FOCUS_RING}`}>
        <BrandMark />
      </Link>
      <div className="flex items-center gap-2">
        <Link
          href={`/${locale}/account`}
          className={`flex h-9 items-center rounded-[10px] px-3 text-[13px] font-semibold text-ink-2 hover:text-ink ${FOCUS_RING}`}
        >
          {translate(locale, "portal.account")}
        </Link>
        <LanguageSwitcher />
      </div>
    </header>
  );
}
```

`src/shared/components/not-found-view.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { FOCUS_RING } from "./ui";

/** The Portal's 404 view. A client component: not-found.tsx gets no params, so the language comes from the layout's provider. */
export function NotFoundView() {
  const locale = useLocale();
  const t = useT();
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center gap-3 px-6" data-testid="portal-not-found">
      <h1 className="text-[24px] font-bold">{t("portal.notFound.title")}</h1>
      <p className="text-ink-2">{t("portal.notFound.body")}</p>
      <Link href={`/${locale}`} className={`self-start font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
        {t("portal.back.home")}
      </Link>
    </main>
  );
}
```

`src/app/[locale]/not-found.tsx`:

```tsx
import { NotFoundView } from "@/shared/components/not-found-view";

/** Shown with HTTP 404 when a page under /[locale] calls notFound(): a missing, hidden or unpublished category or article. */
export default function PortalNotFound() {
  return <NotFoundView />;
}
```

In `src/app/[locale]/layout.tsx`, `generateMetadata` returns the site address too, so canonical and hreflang paths become full URLs:

```ts
export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    ...(process.env.APP_URL ? { metadataBase: new URL(process.env.APP_URL) } : {}),
    title: translate(locale, "site.name"),
    description: translate(locale, "site.tagline"),
  };
}
```

- [ ] **Step 5: Write the list components**

`src/features/articles/components/portal/category-cards.tsx`:

```tsx
import Link from "next/link";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { categoryPath } from "../../_internal/paths";
import type { PublicCategory } from "../../_internal/types";

/** The category cards of the Portal home (Liyon .help-cats). The icon is staff's short text, else the first letter of the name. */
export function CategoryCards({ locale, categories }: { locale: Locale; categories: PublicCategory[] }) {
  if (categories.length === 0) return <p className="mt-6 text-ink-2">{translate(locale, "portal.noCategories")}</p>;
  return (
    <ul className="help-cats">
      {categories.map((category) => (
        <li key={category.id} className="contents">
          <Link href={categoryPath(locale, category.slug)} className="hcat glass">
            <span className="ic" aria-hidden>
              {category.icon ?? Array.from(category.name)[0]}
            </span>
            <h3>{category.name}</h3>
            {category.description ? <p>{category.description}</p> : null}
            <span className="n">{translate(locale, "portal.count", { count: category.articleCount })}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
```

`src/features/articles/components/portal/article-list.tsx`:

```tsx
import Link from "next/link";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { articlePath } from "../../_internal/paths";
import type { PublicArticleLink } from "../../_internal/types";

/** A list of article links. In /en, an article shown with its Thai text carries a small "In Thai" badge. */
export function ArticleList({ locale, items }: { locale: Locale; items: PublicArticleLink[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => (
        <li key={item.id}>
          <Link href={articlePath(locale, item.slug)} className="glass flex flex-col gap-1 rounded-[14px] px-5 py-4 hover:bg-[var(--glass-hover)]">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink" lang={item.contentLocale}>
                {item.title}
              </span>
              {item.contentLocale !== locale ? <span className="st info">{translate(locale, "portal.thaiBadge")}</span> : null}
            </span>
            {item.excerpt ? (
              <span className="text-[14px] text-ink-2" lang={item.contentLocale}>
                {item.excerpt}
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
```

In `src/features/articles/server.ts`, add (these are Server Components and server helpers; `index.ts` stays for the admin client components):

```ts
export { ArticleList } from "./components/portal/article-list";
export { CategoryCards } from "./components/portal/category-cards";
export { groupByType, hreflangPaths } from "./_internal/portal-view";
```

- [ ] **Step 6: Write the home and category pages**

`src/app/[locale]/page.tsx` (whole file):

```tsx
import { notFound } from "next/navigation";
import { ArticleList, CategoryCards, listPublicArticles, listPublicCategories } from "@/features/articles/server";
import { PortalHeader } from "@/shared/components/portal-header";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

// The page reads the database: without this line Next prerenders /th and /en at build time (plan decision 10).
export const dynamic = "force-dynamic";

/** The Portal home: the categories and the most read articles. The search box comes with plan 1D. */
export default async function PortalHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = makeT(locale);
  const [categories, popular] = await Promise.all([
    listPublicCategories(locale),
    listPublicArticles({ locale, orderBy: "views", limit: 8 }),
  ]);

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <div className="page-head">
          <div className="head-row">
            <h1>{t("site.name")}</h1>
            <p className="sec-sub">{t("site.tagline")}</p>
          </div>
        </div>

        <section className="faq" aria-labelledby="home-categories">
          <h2 id="home-categories">{t("portal.categories")}</h2>
          <CategoryCards locale={locale} categories={categories} />
        </section>

        {popular.length > 0 ? (
          <section className="faq" aria-labelledby="home-popular">
            <h2 id="home-popular">{t("portal.popular")}</h2>
            <ArticleList locale={locale} items={popular} />
          </section>
        ) : null}
      </main>
    </>
  );
}
```

`src/app/[locale]/c/[slug]/page.tsx`:

```tsx
import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ArticleList, categoryPath, decodeSlug, getPublicCategory, groupByType, listPublicArticles } from "@/features/articles/server";
import { PortalHeader } from "@/shared/components/portal-header";
import { isLocale, type Locale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; slug: string }> };

// One read for generateMetadata and the page.
const loadCategory = cache((locale: Locale, slug: string) => getPublicCategory(locale, slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const category = await loadCategory(locale, decodeSlug(slug));
  if (!category) return {};
  return {
    title: `${category.name} | ${translate(locale, "site.name")}`,
    description: category.description ?? undefined,
    alternates: {
      canonical: categoryPath(locale, category.slug),
      languages: { th: categoryPath("th", category.slug), en: categoryPath("en", category.slug), "x-default": categoryPath("th", category.slug) },
    },
  };
}

/** One category: its published articles, FAQ first and then guides. A missing or hidden category answers 404. */
export default async function CategoryPage({ params }: Props) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const category = await loadCategory(locale, decodeSlug(slug));
  if (!category) notFound();

  const t = makeT(locale);
  const groups = groupByType(await listPublicArticles({ locale, categoryId: category.id }));

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <div className="page-head">
          <Link href={`/${locale}`} className="back">
            <ArrowLeft aria-hidden />
            {t("portal.back.home")}
          </Link>
          <div className="head-row">
            <h1>{category.name}</h1>
            {category.description ? <p className="sec-sub">{category.description}</p> : null}
          </div>
        </div>

        {groups.length === 0 ? <p className="mt-8 text-ink-2">{t("portal.empty")}</p> : null}
        {groups.map((group) => (
          <section key={group.type} className="faq" aria-labelledby={`group-${group.type}`}>
            <h2 id={`group-${group.type}`}>{t(`portal.type.${group.type}`)}</h2>
            <ArticleList locale={locale} items={group.items} />
          </section>
        ))}
      </main>
    </>
  );
}
```

- [ ] **Step 7: Write the article page**

`src/app/[locale]/a/[slug]/page.tsx`:

```tsx
import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  ArticleList,
  articlePath,
  categoryPath,
  decodeSlug,
  getPublicArticle,
  hreflangPaths,
  listPublicArticles,
  recordArticleView,
} from "@/features/articles/server";
import { PortalHeader } from "@/shared/components/portal-header";
import { isLocale, type Locale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; slug: string }> };

// One read for generateMetadata and the page.
const loadArticle = cache((locale: Locale, slug: string) => getPublicArticle(locale, slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const result = await loadArticle(locale, decodeSlug(slug));
  if (result.kind !== "found") return {};
  const { article } = result;
  const languages = hreflangPaths(article.alternates);
  return {
    title: `${article.title} | ${translate(locale, "site.name")}`,
    description: article.excerpt ?? undefined,
    // The canonical address is in the language of the text: /en showing Thai text points to the Thai page.
    alternates: { canonical: articlePath(article.contentLocale, article.slug), ...(languages ? { languages } : {}) },
  };
}

/**
 * One published article. A slug of the other language redirects to this language's address, which is how the language
 * switch reaches the translation; without a published English translation, /en shows the Thai text with a notice.
 */
export default async function ArticlePage({ params }: Props) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const result = await loadArticle(locale, decodeSlug(slug));
  if (result.kind === "redirect") redirect(articlePath(locale, result.slug));
  if (result.kind !== "found") notFound();

  const { article } = result;
  const t = makeT(locale);
  const [related] = await Promise.all([
    article.categoryId ? listPublicArticles({ locale, categoryId: article.categoryId, excludeId: article.id, limit: 5 }) : [],
    recordArticleView(article.id),
  ]);
  const updated = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "long", timeZone: "Asia/Bangkok" }).format(
    new Date(article.updatedAt),
  );

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <div className="page-head">
          {article.category ? (
            <Link href={categoryPath(locale, article.category.slug)} className="back">
              <ArrowLeft aria-hidden />
              {t("portal.back.category", { name: article.category.name })}
            </Link>
          ) : (
            <Link href={`/${locale}`} className="back">
              <ArrowLeft aria-hidden />
              {t("portal.back.home")}
            </Link>
          )}
          <div className="head-row">
            <h1 lang={article.contentLocale}>{article.title}</h1>
            <p className="sec-sub">{t("portal.updated", { date: updated })}</p>
          </div>
        </div>

        {article.contentLocale !== locale ? (
          <p role="note" className="mt-6 rounded-[12px] bg-soft px-4 py-3 text-[14px] font-semibold text-ink-2" data-testid="translation-notice">
            {t("portal.thaiOnly")}
          </p>
        ) : null}

        <div className={article.toc.length > 0 ? "hart-2col" : "mt-6"}>
          {/* The HTML comes from prepareArticle: sanitized again on the way out (spec §10). */}
          <article
            className="ly-prose article-content min-w-0"
            lang={article.contentLocale}
            data-testid="article-body"
            dangerouslySetInnerHTML={{ __html: article.html }}
          />
          {article.toc.length > 0 ? (
            <nav className="toc glass" aria-labelledby="toc-title">
              <h3 id="toc-title">{t("portal.toc")}</h3>
              {article.toc.map((item) => (
                <a key={item.id} href={`#${item.id}`} lang={article.contentLocale} className={item.level === 3 ? "pl-3" : undefined}>
                  {item.text}
                </a>
              ))}
            </nav>
          ) : null}
        </div>

        {related.length > 0 ? (
          <section className="faq" aria-labelledby="related-title">
            <h2 id="related-title">{t("portal.related")}</h2>
            <ArticleList locale={locale} items={related} />
          </section>
        ) : null}
      </main>
    </>
  );
}
```

- [ ] **Step 8: Write the Portal E2E test**

In `e2e/staff.ts`, add `import { E2E_ENV } from "../playwright.config";` and:

```ts
/**
 * Calls the admin API with the signed-in page's session, to prepare data for a test without clicking through forms.
 * The Origin header is what the API's same-origin check looks at; a browser adds it by itself, this client does not.
 */
export async function adminApi<T>(page: Page, method: "post" | "patch", path: string, data: unknown): Promise<T> {
  const response = await page.request[method](path, { data, headers: { origin: E2E_ENV.APP_URL } });
  if (!response.ok()) throw new Error(`${method} ${path} answered ${response.status()}: ${await response.text()}`);
  return ((await response.json()) as { data: T }).data;
}
```

`e2e/portal.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { adminApi, signInAsAdmin } from "./staff";

type Saved = { id: string; th: { slug: string }; en: { slug: string } | null };

test("anyone reads a published article in Thai and in English, and the language switch moves between them", async ({ page, browser }) => {
  const stamp = Date.now();
  await signInAsAdmin(page);
  const category = await adminApi<{ id: string }>(page, "post", "/api/v1/admin/categories", {
    slug: `e2e-portal-${stamp}`,
    th: { name: `หมวดพอร์ทัล ${stamp}`, description: "คำอธิบายหมวด" },
    en: { name: `Portal cat ${stamp}` },
  });
  const article = await adminApi<Saved>(page, "post", "/api/v1/admin/articles", {
    type: "GUIDE",
    categoryId: category.id,
    th: { title: `วิธีใช้งาน ${stamp}`, content: "<h2>ขั้นตอนแรก</h2><p>เนื้อหาภาษาไทย</p>", status: "PUBLISHED" },
    en: { title: `How to use ${stamp}`, content: "<h2>First step</h2><p>English content</p>", status: "PUBLISHED" },
  });

  // A visitor who is not signed in.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/th");
  await visitor.getByRole("link", { name: new RegExp(`หมวดพอร์ทัล ${stamp}`) }).click();
  await expect(visitor).toHaveURL(new RegExp(`/th/c/e2e-portal-${stamp}$`));
  await expect(visitor.getByRole("heading", { level: 1, name: `หมวดพอร์ทัล ${stamp}` })).toBeVisible();
  await expect(visitor.getByRole("heading", { level: 2, name: "คู่มือ" })).toBeVisible();

  await visitor.getByRole("link", { name: new RegExp(`วิธีใช้งาน ${stamp}`) }).click();
  await expect(visitor).toHaveURL(new RegExp(`/th/a/${encodeURIComponent(article.th.slug)}$`));
  await expect(visitor.getByRole("heading", { level: 1, name: `วิธีใช้งาน ${stamp}` })).toBeVisible();
  await expect(visitor.getByTestId("article-body")).toContainText("เนื้อหาภาษาไทย");
  await expect(visitor.getByRole("navigation", { name: "ในหน้านี้" }).getByRole("link", { name: "ขั้นตอนแรก" })).toHaveAttribute(
    "href",
    "#sec-1",
  );

  // The switch keeps the Thai slug in the URL; the page redirects to the English address.
  await visitor.getByRole("button", { name: "English" }).click();
  await expect(visitor).toHaveURL(new RegExp(`/en/a/${article.en!.slug}$`));
  await expect(visitor.locator("html")).toHaveAttribute("lang", "en");
  await expect(visitor.getByRole("heading", { level: 1, name: `How to use ${stamp}` })).toBeVisible();
  await expect(visitor.getByTestId("article-body")).toContainText("English content");
  await expect(visitor.getByTestId("translation-notice")).toHaveCount(0);
  await expect(visitor.getByRole("link", { name: `Back to Portal cat ${stamp}` })).toBeVisible();
  await visitor.context().close();
});

test("a Thai-only article shows in English pages with a notice; a draft is not listed and answers 404", async ({ page, browser }) => {
  const stamp = Date.now();
  await signInAsAdmin(page);
  const category = await adminApi<{ id: string }>(page, "post", "/api/v1/admin/categories", {
    slug: `e2e-draft-${stamp}`,
    th: { name: `หมวดร่าง ${stamp}` },
  });
  const thaiOnly = await adminApi<Saved>(page, "post", "/api/v1/admin/articles", {
    categoryId: category.id,
    th: { title: `ไทยอย่างเดียว ${stamp}`, content: "<p>มีเฉพาะภาษาไทย</p>", status: "PUBLISHED" },
  });
  const draft = await adminApi<Saved>(page, "post", "/api/v1/admin/articles", {
    categoryId: category.id,
    th: { title: `ยังไม่เผยแพร่ ${stamp}`, content: "<p>ร่าง</p>" },
  });

  const visitor = await (await browser.newContext()).newPage();

  await visitor.goto(`/en/c/e2e-draft-${stamp}`);
  await expect(visitor.getByRole("link", { name: new RegExp(`ไทยอย่างเดียว ${stamp}`) })).toBeVisible();
  await expect(visitor.getByText(`ยังไม่เผยแพร่ ${stamp}`)).toHaveCount(0);

  const shown = await visitor.goto(`/en/a/${encodeURIComponent(thaiOnly.th.slug)}`);
  expect(shown?.status()).toBe(200);
  await expect(visitor.getByTestId("translation-notice")).toBeVisible();
  await expect(visitor.getByTestId("article-body")).toContainText("มีเฉพาะภาษาไทย");
  await expect(visitor.getByTestId("article-body")).toHaveAttribute("lang", "th");

  const hidden = await visitor.goto(`/th/a/${encodeURIComponent(draft.th.slug)}`);
  expect(hidden?.status()).toBe(404);
  await expect(visitor.getByTestId("portal-not-found")).toBeVisible();

  // Unpublishing takes the article off the Portal at once.
  await adminApi<Saved>(page, "patch", `/api/v1/admin/articles/${thaiOnly.id}`, {
    th: { title: `ไทยอย่างเดียว ${stamp}`, content: "<p>มีเฉพาะภาษาไทย</p>", status: "DRAFT" },
  });
  const gone = await visitor.goto(`/th/a/${encodeURIComponent(thaiOnly.th.slug)}`);
  expect(gone?.status()).toBe(404);
  await visitor.context().close();
});
```

Run: `npm run test:e2e`
Expected: +2 tests, all pass.

- [ ] **Step 9: Update the README**

In `README.md`, add this section before `## Running in containers`:

```markdown
## Content

Staff (STAFF and ADMIN) manage content in the admin area:

- `/admin/categories`: add, rename, order, hide and delete categories. The slug is fixed once a category is created.
- `/admin/articles`: list and filter articles; `/admin/articles/new` writes one. An article has a Thai text and an optional English one, each with its own status and its own address. English can be published only while Thai is published.

Anyone reads published content on the Portal: `/th` and `/en` (home), `/<locale>/c/<category slug>`, `/<locale>/a/<article slug>`. Without a published English text, the English pages show the Thai one.

Article HTML is sanitized when saved and again when shown (`src/features/articles/_internal/html.ts` holds the one allow-list).
```

- [ ] **Step 10: Verify everything**

Run: `npm run check`
Expected: clean.

Run: `npm run test:db`
Expected: PASS.

Run: `npm run test:e2e`
Expected: PASS (the 4 tests of Tasks 2 and 3, 3 of Tasks 8 and 9, 2 of this task).

Run: `NEXT_DIST_DIR=.next-e2e npx next build` (after the E2E run has finished: both write `.next-e2e`, which is already ignored by git and known to `tsconfig.json`)
Expected: the build succeeds; in the route table `/[locale]`, `/[locale]/a/[slug]` and `/[locale]/c/[slug]` are marked `ƒ` (rendered on demand), and there is no error about `jsdom` or `isomorphic-dompurify`.

Manual check (dev server on 3010): open `http://localhost:3010/th`, tab from the address bar through the page (the brand, account link, language switch, each card and each article link show a focus ring), open an article with headings on a narrow window (the table of contents moves below the text), and switch the language on an article that has no English text (the notice appears and the text stays Thai).

- [ ] **Step 11: Commit**

```bash
git add README.md src/shared src/features/articles "src/app/[locale]" e2e/staff.ts e2e/portal.spec.ts
git commit -m "feat(portal): home, category and article pages in two languages"
```

---

## After this plan

- **1D (index and search)** starts from the seam of decision 2: the two admin article route handlers enqueue `index-translation` for each id in `toIndex`; `sweep-pending-index` picks up every translation left `PENDING` by this plan. 1D also adds the index status column, its filter and the re-index button to `/admin/articles` (spec §9), the search box to the Portal home and header, `/[locale]/search`. Re-indexing after a category change is already wired: moving an article, renaming a category and deleting one all leave the affected published translations `PENDING` (decision 2), so 1D only has to run the jobs.
- **1E (AI translation drafts)** adds the "draft with AI" button to the English tab of `ArticleForm` and sets `aiDrafted = true`; any save by a person already sets it back to `false` (decision 4).
- **1F (users and settings)** adds `/admin/users`, `/admin/settings` and `/[locale]/privacy`, each with `requireStaffPage` and an `ADMIN_NAV` entry; `tests/access-guards.test.ts` covers them without changes.
- Not planned anywhere yet, by decision: an author filter on the article list (decision 17), images in articles (decision 5, spec 2's attachments), changing a category slug (decision 8).
