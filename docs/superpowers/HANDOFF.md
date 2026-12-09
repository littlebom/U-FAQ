# U-FAQ handoff

This file lets a new Claude Code session or account carry on without the earlier conversation. It was written on 2026-12-09, after plan 1E was merged into `main`. Read it first, then the spec.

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
| Plans, done and merged | `docs/superpowers/plans/2026-12-09-u-faq-1a-skeleton.md`, `…-1b-auth-theme.md`, `…-1c-categories-articles.md`, `…-1d-index-search.md`, `…-1e-translation-drafts.md` |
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
| **1F users and settings (`/admin/users`, `/admin/settings`, policy page) plus deferred production hardening** | **next** |

Tests on `main`: 270 unit (`npm run check`), 122 db (`npm run test:db`), 14 E2E (`npm run test:e2e`). The production build passes.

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
  - E2E's `next dev` uses that same `.next-e2e`. After a `next build`, move `.next-e2e` aside (or delete only that folder) before `npm run test:e2e`; a leftover production build makes the E2E pages reload in a loop.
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
  - Nothing reachable from `worker.ts` may statically import `next/navigation`, because the worker runs under plain `tsx --conditions=react-server`. This is why `page-guard.ts` uses a dynamic import.
- **Admin access:**
  - Every `/admin` page starts with `await requireStaffPage(...)`.
  - Every admin route handler calls `requireRole(STAFF_ROLES, request.headers)`.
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
- **Time zone:** the local Postgres session runs in Asia/Bangkok, and the pg adapter writes JS Dates as local wall time. Prisma-only round trips are consistent, but raw `now()` (used for `indexed_at` and chunk timestamps) reads 7 hours ahead through Prisma. In db tests, never compare raw `now()` with Prisma-written timestamps. Fix it at the adapter (`-c TimeZone=UTC`) or the database before any feature shows or compares these times; note that existing local rows will then shift.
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

## Deferred to 1F (users, settings, production)

From the 1B review:
- **Rate limits and client IP:**
  - Production must sit behind a reverse proxy, with `CLIENT_IP_HEADER` / `TRUSTED_PROXIES` set (README "Production: client IP and rate limits"). Exposed directly, `X-Forwarded-For` can be spoofed.
  - Compose publishes the web port on all interfaces. Bind it to 127.0.0.1, or put a proxy in front.
- **Disabling accounts:** revoke verifications and sessions on disable. Until then, a disabled user who clicks a still-valid link sees raw 403 JSON.
- **Last-admin check:** move it into a transaction when demoting or deleting.
- **Secrets at boot:** `validateAuthEnv` should refuse the example and build-placeholder `BETTER_AUTH_SECRET` when `NODE_ENV=production`.
- **Microsoft account linking:** decide whether to reject guest (B2B) accounts, or check the email domain, before linking a Microsoft account to an existing email.
- **Link scanners:** test email links against Chula's mailbox link scanners (Defender Safe Links). If scanners use up the single-use links, add a page that signs in with a POST.
- **Email queue data:** the `send-email` queue keeps finished jobs (holding the link URL) in Redis. Remove them by age.
- **Worker entry:** give the worker its own auth entry, so it doesn't build the better-auth instance and page-guard needn't use a dynamic import.
- **Small fixes:**
  - The `NEXT_LOCALE` cookie lacks the `Secure` flag.
  - `admin:create` flag parsing is loose, for example `--name --email x`.
  - Compose requires `BETTER_AUTH_SECRET` for every command.

From the 1C review:
- `npm audit` reports 3 high advisories in `effect` 3.20.0, which comes in through `prisma` → `@prisma/config`. It is CLI-only and not exploitable at request time.
  - Never run `npm audit fix --force`: it downgrades Prisma to 6.
  - Fix it with `"overrides": { "effect": "^3.22.6" }`, then run `prisma generate`, test:db and the build, or wait for a Prisma release.
- `updateArticle` checks the language rule against a read made outside its transaction, so two concurrent saves can store English published beside a Thai draft. The Portal still hides it.
- In the category manager, an empty English name silently drops the English description.
- Tabs and the editor toolbar have no arrow-key (roving tabindex) navigation; everything is still reachable with Tab.
- `normalizeLinkHref` turns `mailto:123@x` into `https://…`, an edge case.
- No db test covers the `updateCategory` P2003/P2025 race; it is mapped to 404 but hard to reproduce.
- `tests/access-guards.test.ts` is a text search: handlers written only as `export const GET = …` are reported as "no handler found".

## Still needed from the user

- The Chula logo as SVG. `BrandMark` is a text wordmark until then.
- `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID` and `ENTRA_CLIENT_SECRET` from Chula IT. The Microsoft 365 button stays hidden until all three are set, and the tenant must be a GUID.
- `GEMINI_API_KEY` (and confirmation of the text model, default `gemini-4-hydrogen`) to switch `AI_PROVIDER` to `gemini`. The user types the key in; never echo it. With it, try one real draft of a long article and read the English: the prompts in `src/features/translation/_internal/prompt.ts` have only run against the fake and test providers.

## Starting in a new session

```text
Read docs/superpowers/HANDOFF.md. If docs/superpowers/plans/2026-12-09-u-faq-1f-users-settings.md is on main, execute it with subagent-driven-development; otherwise write plan 1F (users and settings) with the writing-plans skill.
```
