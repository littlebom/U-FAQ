# U-FAQ handoff

This file lets a new Claude Code session or account carry on without the earlier conversation. It was written on 2026-12-10, after plan 1F was merged into `main`. Spec 1 (foundation and content) is complete. Read it first, then the spec.

## What U-FAQ is

U-FAQ is a knowledge base and FAQ system for Chulalongkorn University, in Thai and English.
- **Portal:** public pages.
- **Admin:** pages for staff.
- **Content:** stored so that RAG search (plan 1D) and AI translation drafts (plan 1E) can use it.

The UI uses the Liyon theme with the Chula pink palette `chula-pink` (#DA5F8E). The tech stack follows U-Course-Builder.

| Document | Path |
|---|---|
| Spec (binding authority, in Thai) | `docs/superpowers/specs/2026-12-09-u-faq-1-foundation-design.md`. Build order is §13; open external facts to confirm are §15. |
| Overview | `docs/superpowers/specs/2026-12-09-u-faq-overview.md` |
| Plans, done and merged | `docs/superpowers/plans/2026-12-09-u-faq-1a-skeleton.md`, `…-1b-auth-theme.md`, `…-1c-categories-articles.md`, `…-1d-index-search.md`, `…-1e-translation-drafts.md`, `…-1f-users-settings.md`, `…-1g-admin-dashboard.md` |
| Admin dashboard design (approved 2026-12-10) | `docs/superpowers/design/1g-admin-dashboard/README.md` and its PNGs |
| Lessons carried from 1B to 1C (still useful) | `docs/superpowers/plans/1c-carry-over.md` |
| Setup and commands | `README.md` |

## Where things stand

| Stage (spec §13) | State |
|---|---|
| 1A skeleton: Next.js, Prisma, schema, i18n, BullMQ and worker, email | merged |
| 1B auth and theme: Liyon + chula-pink, better-auth (Microsoft 365, email link, ADMIN password), `requireRole`, `admin:create`, login and account pages | merged |
| 1C categories and articles: admin pages and APIs, TipTap editor, bilingual Portal, public API, no search | merged (81a3451) |
| 1D index and search: AI provider (Gemini/fake), chunker, index jobs and sweep, admin index status and re-index, hybrid search, public search API with a per-IP limit, Portal search page | merged |
| 1E AI translation drafts: translator (segments, markup checks), `translate-draft` job and worker, draft storage with `aiDrafted`, admin API, draft button in the article form, E2E path 1 complete | merged |
| 1F users and settings: `/admin/users` (ADMIN only, last-ADMIN guard in the service and a database trigger), `/admin/settings` (site name, contact email, privacy policy), `/[locale]/privacy`, site name and contact across the Portal, UTC database sessions, production hardening | merged |
| 1G admin dashboard and frame (an addition after spec 1, not in the spec): `/admin` overview from real tables, floating top bar and side menu on every admin page, `needs` filter in the article list, `POST /api/v1/admin/articles/reindex-failed` | done on `feat/1G-admin-dashboard` (write "merged" after the merge) |
| **Spec 2 (questions, attachments)** | **next: brainstorm with the user** |

All six steps of spec §13 are done. Tests on `main`: 392 unit (`npm run check`), 183 db (`npm run test:db`), 23 E2E (`npm run test:e2e`). The production build passes; `npm audit --omit=dev` reports 0.

## How the work was run

1. **Write the plan.** Use the superpowers `writing-plans` skill. Name the file `docs/superpowers/plans/YYYY-MM-DD-u-faq-1X-<topic>.md`. Follow the format of the 1B and 1C plans: a "Decisions this plan makes" section, then "Global Constraints", then tasks with exact code and TDD steps.
2. **Review the plan.** An independent reviewer checks it against the spec before any work starts. Fix what the reviewer finds, then commit the plan to `main`.
3. **Execute.** Use the superpowers `subagent-driven-development` skill on a branch `feat/1X-<topic>`:
   - one implementer subagent per task;
   - a reviewer after every task;
   - a whole-branch review at the end, then one fix wave and a scoped re-review.
   - The ledger lives in `.superpowers/sdd/<plan>/`. It is git-ignored; never commit it.
4. **Merge.** Merge into `main` locally, and only after the user says yes. Nothing has ever been pushed, and there is no git remote.

The user asked that plans be written with Fable and development be done with Opus. Every commit ends with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Unless told otherwise, the user writes in Thai and expects Thai replies.

## Rules that must not be broken

- **Never modify these folders:** `/Users/jira/SoftwareDev/U-Course-Builder` (porting source, read-only) and `/Users/jira/Liyon-Theme`. Theme CSS is copied in with `npm run sync:liyon`, and the copies are never edited.
- **Ports:**
  - Port 3000 belongs to another project. Never use it or stop its process.
  - `npm run dev` serves U-FAQ on 3010, and `.env` has `APP_URL=http://localhost:3010`. Mutations from any other origin get 403.
  - E2E uses 3011.
  - `next build` runs only with `NEXT_DIST_DIR=.next-e2e`, so it doesn't overwrite the running dev server's `.next`.
  - E2E's `next dev` uses that same `.next-e2e`. Delete only that folder before **every** `npm run test:e2e`: a leftover production build or a stale dev cache makes the E2E pages reload in a loop. `e2e/global-setup.ts` warms the routes up, so a cold run passes.
  - Write E2E logs outside the worktree (for example the session scratchpad) while the run lasts: `next dev` watches the worktree and reloads pages when a log in it changes.
  - A Mac going to sleep mid-run spoils an E2E run; run long suites under `caffeinate -dims`.
- **No Docker in development.**
  - Run `npm run services:local` after every reboot. It starts U-FAQ's own Redis on 127.0.0.1:6380 and Mailpit on 127.0.0.1:1026/8026.
  - PostgreSQL is the Homebrew server on 5432 (pgvector 0.8.2), with role `ufaq`/`ufaq` and databases `ufaq` and `ufaq_test`.
  - Never point U-FAQ at the shared Redis on 6379: other projects use almost every db index there.
  - Docker Desktop may restart U-FAQ's old compose containers on the same ports over IPv6. That is why these services are addressed as `127.0.0.1`, not `localhost`.
- **Commands that are never run:**
  - `prisma migrate reset`
  - `prisma migrate dev` without `--create-only`; if Prisma offers a reset, answer no and stop
  - `docker compose down -v`
  - anything else that deletes a database or volume
- **Prisma migrations:** generated migrations try to `DROP INDEX "article_chunks_embedding_hnsw"`. Delete that line every time.
- **Tests:** `npm run test:db` and `npm run test:e2e` share `ufaq_test`, so never run them at the same time.
- **Downloads:** never download browsers (`npx playwright install` is forbidden). Playwright uses the installed Chrome through `channel: "chrome"`.
- **Never commit** `.superpowers/`, `.claude/`, `.env`, `.local-services/` or `.next-e2e/`.
- **Privacy:** never print `.env`, and never log emails, passwords, tokens or sign-in link URLs.
- **Markup:** Liyon styles every bare `<footer>` as the site footer, so never use `<footer>` inside cards or pages.
- **Feature boundaries:**
  - `src/shared` never imports from `src/features`.
  - Code outside a feature imports it only through these entry points:
    - `index.ts`: client-safe; for articles it also carries the admin client components.
    - `server.ts`: server-only.
    - a small public module such as `features/auth/env.ts`.
  - Portal pages and public routes import the articles feature only from `server.ts`.
  - Nothing reachable from `worker.ts` may statically import `next/navigation`, `next/link` or a component, because the worker runs under plain `tsx --conditions=react-server`. `tests/worker-imports.test.ts` walks the graph from `worker.ts` and fails on these and on any unresolved local import. `page-guard.ts` keeps its dynamic import because `admin:create` also loads `features/auth/server.ts`.
- **Admin access:**
  - Every `/admin` page starts with `await requireStaffPage(...)`; ADMIN-only pages live in `src/app/admin/(admin-only)/` and call `requireAdminPage(...)`.
  - Every admin route handler calls `requireRole(STAFF_ROLES, request.headers)`; `/api/v1/admin/users` and `/api/v1/admin/settings` call `requireRole(ADMIN_ROLES, ...)`.
  - Every mutation calls `assertSameOrigin` first, then `readJson`, then zod, inside `handleApiError`.
  - `tests/access-guards.test.ts` enforces these checks.

## Dev sign-in

Open http://localhost:3010/admin and choose "ผู้ดูแลระบบ: เข้าสู่ระบบด้วยรหัสผ่าน". The dev ADMIN account and its password are in `docs/superpowers/plans/1c-carry-over.md`. `npm run admin:create` creates an ADMIN or resets one's password (see README).

## What 1D and 1E left for the next plans

Pieces later plans build on:
- **AI provider:** `getAi()` from `@/shared/lib/ai/provider` gives `embed(texts, kind)` and `generateText({ system, prompt })`. Every call writes an `ai_usage` row; `generateText` is recorded as `TRANSLATE`. Db tests swap the provider with `setAiProviderForTests`. `AI_PROVIDER=fake` (the default outside production) needs no network and answers `[fake] <prompt>` (it fails on `[[fail]]`); production refuses `fake`. Gemini calls time out after 60 s, and an answer that stopped early or has no text throws `AiAnswerError`.
- **Queue pattern:** `src/features/search/_internal/index-queue.ts` and `src/features/translation/_internal/translate-queue.ts` show `defineQueue` use, one job id per row with skip-if-busy, finished jobs kept by age, and a job state read back for the UI (`GET /api/v1/admin/articles/[id]/translation-draft`, polled by the form every 2 s, the form's wait capped at 5 minutes).
- **Job errors:** whatever a job throws to BullMQ goes through `safeMessage` (`translate-queue.ts`), so no article text reaches Redis; only the plan's own named errors keep their message.
- **Worker entry:** `worker.ts` imports small public modules (`@/features/search/worker`, `@/features/translation/worker`), so the worker never loads Portal components. Keep that shape for new jobs.
- **Drafts:** `@/features/articles/draft` is the only way the translation feature touches articles. An AI draft is an English DRAFT with `aiDrafted = true`; it is not indexed until published.
- **Two saves to publish an AI draft (user decision, 2026-12-09):** staff save the reviewed draft once (any form save clears `aiDrafted`), then publish. Publishing while `aiDrafted` is true answers 422 `AI_DRAFT_NEEDS_REVIEW`; this also stops a stale form from overwriting a fresh draft.
- **Switching provider:** after changing `AI_PROVIDER`, run `npm run index:rebuild` with the worker running.

Environment facts found during 1D:
- **Time zone (fixed in 1F):** every connection now runs its session in UTC (`options: "-c TimeZone=UTC"` in `pgAdapterConfig`), so raw `now()` and Prisma-written times agree. Don't put `options=` in `DATABASE_URL`. Rows written to a development database before 1F hold times a few hours early; they were not rewritten.
- **Thai word search** needs a database whose LC_CTYPE is not `C`/`POSIX` (README "Search index"). Both local databases are en_US.UTF-8.
- **Prisma in `next dev`:** pages and route handlers each bundle their own copy of `@/generated/prisma`, so `src/shared/lib/infra/prisma.ts` keeps one dev client per copy. Do not go back to a single global client: nested `Prisma.sql` fragments from the other copy fail with a `$1` syntax error.

Search backlog (from the 1D reviews):
- Word search calls `word_similarity()` directly, so the trigram GIN indexes are unused; switch to `<%` if search slows down.
- No db test seeds more than `hnsw.ef_search` chunks to lock in the `iterative_scan` setting in `nearestChunks`.
- A failure of the meaning query itself (not the embedding) fails the whole search instead of falling back to words.
- The query embedding waits for its `ai_usage` insert inside the 3 s timeout.
- Thai cut points in the chunker and snippets guard only combining marks, not leading vowels (เ แ โ ใ ไ) or ำ; `Intl.Segmenter` would fix it.
- The Gemini embed error message counts one batch of 8; `isRetryable` matches any 500–504 number in a message.
- The search page shows `hits.length` (at most 10) as "N articles found".
- The rate limiter's `INCR` then `EXPIRE` is not atomic; the `127.0.0.1` fallback applies to any non-production `NODE_ENV`.
- `listPublicArticles` still doesn't clamp a negative `limit` (no API exposes it yet).
- If the worker ever calls isomorphic-dompurify's `clearWindow()`, tie the `hooked` flag in `src/features/articles/_internal/html.ts` to the purify instance.

Translation backlog (from the 1E plan and reviews):
- If Redis accepts a request after the 3 s timeout, the job still runs although the person was told to try again; its write is still limited by `enVersion`.
- `enVersion` is read by the server when the POST arrives, not from the version the person confirmed; sending `saved.en.updatedAt` and answering 409 would close that gap.
- The admin article table does not mark AI drafts.
- `updateArticle` reads the current English before its transaction; a draft creating English in that gap makes the staff save answer 409 `SAVE_CONFLICT` (save again).
- A single top-level block over the 6,000-character budget is sent whole; a title over 500 characters is cut silently; nothing checks the answer is English (the review save is the check).
- A provider error mid-article makes the job's next attempt redo every piece.
- Every final failure shows the reason `MODEL`, also a Thai text that kept changing or a database error.
- The form: when a finished draft's re-fetch fails it shows the MODEL text although the draft was written; `setDirty(false)` after a save clears edits typed while the save was in flight; the button's timer and pick-up logic has no component test (no jsdom harness); the 5-minute wait restarts on each reload.
- Db tests do not run the retry path (`attempts: 1` only); storage tests miss a null excerpt, the 500-character title cut and the published-plus-stale order.
- `art.draft.needThai` and `content.error.thContentRequired` hold the same text.
- `segments.ts` lists only `br`/`hr` as void tags, because the sanitizer admits no other; add any new void tag there if the allow-list grows.

## What 1F left for the next plans

Pieces later plans build on:
- **Users:** `features/auth` users service (`listUsers`, `addStaff`, `updateUser`) takes advisory lock 7203105; the trigger `ufaq_keep_one_admin` (SQLSTATE `UF001`, migration `20261210000000_last_admin_guard`) keeps one active ADMIN even for psql and scripts. Closing or demoting removes sessions and pending email links in the same transaction. A deadlock is retried once, then answers 409 `CONFLICT`. better-auth's own delete goes through `closeAdminBeforeDelete`.
- **Settings:** `@/features/settings/server`: `getSettings()` (tolerant, React `cache`, for pages and the worker email) and `readSettings()` (strict, for the admin form). The policy is sanitized when saved and when shown.
- **Hardening done in 1F:** closing accounts revokes sessions and links (T2); last-ADMIN check in a transaction plus a trigger (T2); production refuses the published `BETTER_AUTH_SECRET` values, also with spaces or quotes around them (T9); the worker has its own auth entry and runs `validateAuthEnv` (T9); `send-email` jobs are removed when done and failed ones after an hour (T9); `NEXT_LOCALE` is `Secure` on https (T9); `admin:create` parses its flags strictly (T9); compose binds ports to `BIND_ADDRESS` (default 127.0.0.1) and requires no secret for every command (T10); `effect` lifted with an `overrides` entry, audit 0 (T10); `access-guards` catches `export const GET` (T1); UTC sessions (T8).

Open questions of plan 1F (no answers yet):
1. Who supplies the privacy policy text (Thai, and English if wanted), and should it name a data protection officer's contact? Until then `/[locale]/privacy` says no policy is published.
2. When Chula IT sends the `ENTRA_*` values: are there guest (B2B) accounts in the tenant, and should sign-in be limited to named email domains (for example `chula.ac.th`, `student.chula.ac.th`)?
3. Do Chula mailboxes run a link scanner (Defender Safe Links) that opens links in incoming mail? If yes, email sign-in links need a confirm page that signs in with a POST before production.

Production and deployment (not code): production must sit behind a reverse proxy with `CLIENT_IP_HEADER` / `TRUSTED_PROXIES` set (README "Production checklist"); never set `BIND_ADDRESS=0.0.0.0` for the database or Redis.

Backlog (from 1C and 1F; none blocks production):
- `updateArticle` checks the language rule against a read made outside its transaction, so two concurrent saves can store English published beside a Thai draft. The Portal still hides it.
- Content-editing polish: the category manager drops an English description without an English name; tabs and the toolbar have no arrow-key navigation; `normalizeLinkHref` turns `mailto:123@x` into `https://…`; no db test for the `updateCategory` P2003/P2025 race.
- `/admin/users` has no paging (200 rows and a search). Nobody but the person can delete an account; an admin can only close it.
- Settings are read on every request with no shared cache; revisit only if the Portal's database load shows it.
- `deleteEmailLinks` depends on better-auth's storage format (`magic-link:` prefix, JSON `{email}`); add a db test that creates a link through the real handler, then promotes the user.
- No db test drives a real 40P01 deadlock through the users service (the mapping was verified by reading `@prisma/adapter-pg`).
- The last-ADMIN trigger assumes READ COMMITTED; an ADMIN stays closed if better-auth's delete fails after `closeAdminBeforeDelete`.
- Users page: a failed refetch is reported as an action error; `retire()` in `finally` is unguarded; users E2E covers the main path only (db tests cover the rules). Origin tests cover one variant per handler.
- Unused `pageProblems`/`routeProblems` exports; `apiErrorCode` NETWORK case untested; the page/layout settings read-failure path has no unit test.
- No guard against `options=` already in `DATABASE_URL`.
- The email queue test checks the retention constant, not that `defineQueue` receives it; https detection for the Secure cookie is case-sensitive.
- The `effect` override can go once `@prisma/config` itself requires `effect` 3.22.6 or later.

## What 1G left for the next plans

Pieces later plans build on:
- **Frame:** `AdminFrame` (`@/features/auth`) wraps every `/admin` page from `src/app/admin/layout.tsx`. A new admin page needs only an entry in `ADMIN_NAV_GROUPS` (`src/features/auth/_internal/admin-nav.ts`: `icon`, optional `adminOnly`, optional `badge`) and its own `requireStaffPage` / `requireAdminPage`. The small-screen menu is a native `<dialog>`.
- **Dashboard:** `@/features/dashboard/server`: `getDashboard({ includeUsers, now? })` (eight aggregate queries, no cache; throws) and `countAiDrafts()` (tolerant; the layout's badge). A new card is a server component in `src/features/dashboard/components/` plus a field of `DashboardData`.
- **Definitions** (plan 1G decision 3): the three needs groups count **articles** (an article whose Thai and English index both failed is one item), and `needs.total` counts an article once even when it is in two groups; it equals `listArticles({ needs: "any" })`. The home computes them in SQL (`features/dashboard`), the list filter in Prisma (`NEEDS` in the articles service); `tests/db/article-needs.db.test.ts` checks that they agree. Change them in both places. The index card and the retry button count failed **translations**; the menu badge counts AI-drafted translations.
- **Days are Bangkok days** in the AI usage chart (`src/features/dashboard/_internal/time.ts`); the database session is UTC.
- **No `loading.tsx` or `<Suspense>` under `/admin`:** streaming would turn the 403 and the login redirect into a 200.
- **Language button:** `LanguageSwitcher` shows "EN" / "TH" everywhere (admin, Portal, login card) with the full name as `aria-label`; find it in tests by role and name ("English" / "ไทย") or by `data-testid="language-switch"`.
- **E2E:** `e2e/staff.ts` has `E2E_STAFF`, `signIn` and `lowerStaffAccount` for tests that need a STAFF member. `global-setup` creates **both** E2E accounts with `admin:create`, so at the start of every run the E2E database has two active ADMINs, and it stays so until a test calls `lowerStaffAccount`. A test about the last-ADMIN rule must not assume a single ADMIN.

Decided by the user for plan 1G (2026-12-10; plan decision 17):
1. The language button shows "TH" / "EN" in the admin frame and the Portal; screen readers get the full name.
2. STAFF see editors' display names in "แก้ไขล่าสุด".
3. A Thai-published article with an unpublished person-written English draft does not need action.
4. One theme choice for the admin area and the Portal.
5. Embedding tokens are not estimated yet (backlog below).
6. The chart's search series is #DA5F8E (the design's #E883A9 fails 3:1 contrast on white).
7. "ดูหน้าเว็บไซต์" opens in the same tab.

Backlog from 1G (none blocks production):
- Embedding calls record 0 tokens, so the token totals of the AI usage card are translation only; a later plan may estimate embedding tokens.
- The AI-draft badge in the menu refreshes on a full load or `router.refresh()`, not on every client navigation. `countAiDrafts()` (layout) and the same count inside `getDashboard()` are two queries on the home page.
- "Most viewed" is all-time: `articles.view_count` has no history, so there is no views-over-time chart.
- `requestReindexFailed` takes at most 500 translations per call; the button says how many were queued.
- The needs list shows the newest 6 per group; the rest is behind "ดูทั้งหมด".
- The components have no unit tests of their markup (E2E covers them); the "cannot load" view has no automated test.

## Still needed from the user

- The privacy policy text, to paste into `/admin/settings` (open question 1).
- The Chula logo as SVG. `BrandMark` is a text wordmark until then.
- `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID` and `ENTRA_CLIENT_SECRET` from Chula IT. The Microsoft 365 button stays hidden until all three are set, and the tenant must be a GUID. Then do one real Microsoft sign-in of a staff row an ADMIN added first: the linking path has only run against better-auth's own handlers in tests.
- `GEMINI_API_KEY` (and confirmation of the text model, default `gemini-4-hydrogen`) to switch `AI_PROVIDER` to `gemini`. The user types the key in; never echo it. With it, try one real draft of a long article and read the English: the prompts in `src/features/translation/_internal/prompt.ts` have only run against the fake and test providers.

## Starting in a new session

```text
Read docs/superpowers/HANDOFF.md. Spec 1 is complete. Brainstorm spec 2 (questions, attachments) with the user using the brainstorming skill.
```
