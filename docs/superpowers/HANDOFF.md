# U-FAQ handoff

This file lets a new Claude Code session or account carry on without the earlier conversation. It was written on 2026-12-09, after plan 1C was merged into `main` (81a3451). Read it first, then the spec.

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
| Plans, done and merged | `docs/superpowers/plans/2026-12-09-u-faq-1a-skeleton.md`, `…-1b-auth-theme.md`, `…-1c-categories-articles.md` |
| Lessons carried from 1B to 1C (still useful) | `docs/superpowers/plans/1c-carry-over.md` |
| Setup and commands | `README.md` |

## Where things stand

| Stage (spec §13) | State |
|---|---|
| 1A skeleton: Next.js, Prisma, schema, i18n, BullMQ and worker, email | merged |
| 1B auth and theme: Liyon + chula-pink, better-auth (Microsoft 365, email link, ADMIN password), `requireRole`, `admin:create`, login and account pages | merged |
| 1C categories and articles: admin pages and APIs, TipTap editor, bilingual Portal, public API, no search | merged (81a3451) |
| **1D index and search** | **next** |
| 1E AI translation drafts | later |
| 1F users and settings (`/admin/users`, `/admin/settings`, policy page) plus deferred production hardening | later |

Tests on `main`: 184 unit (`npm run check`), 73 db (`npm run test:db`), 9 E2E (`npm run test:e2e`). The production build passes.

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

## Plan 1D: index and search (next)

Spec §8 gives the design: AI provider, chunker, indexing jobs, `searchKnowledge`, `searchArticles`, the search page and the public search API. The following is already in place from 1C:

- **Re-index flag:** saves set `ArticleTranslation.indexStatus = PENDING`, in the same transaction, when any of these happen:
  - an article is published;
  - a title or content is saved;
  - an article moves to another category;
  - a category is renamed or deleted.

  Going back to draft sets `NONE` and deletes that translation's chunks.
- **`toIndex` hook:** article saves return `{ article, toIndex }`, where `toIndex` lists the published translations to index. The 1C routes ignore it; 1D enqueues index jobs from it.
- **Schema:** `ArticleChunk` and the HNSW index exist from 1A. `tests/db/schema.db.test.ts` checks that the HNSW index survives.

Notes the 1C final review left for 1D:
- **Avoid needless embeddings:** the admin form resends both languages on every save, so translations get re-marked PENDING even when nothing changed. Compare `contentHash` (spec §8 step 4) so only chunking repeats, not embedding.
- **Hidden categories:** hiding a category triggers no re-index. Search must filter on `category.isActive` when it queries (1C decision 15).
- **Sanitizer hook:** if the worker ever calls isomorphic-dompurify's `clearWindow()`, for example to bound jsdom memory, the `hooked` flag in `src/features/articles/_internal/html.ts` must be tied to the purify instance. Otherwise the link rel/target hook is lost.
- **Result limits:** `listPublicArticles` doesn't clamp a negative `limit`. Clamp it to 1–100 if a search API exposes one.
- **Model choice:** check the current Gemini text-model id against Google's list and U-Course-Builder's `text-models.ts` (spec §15).

Needed from the user:
- `GEMINI_API_KEY` in `.env`. The user types it in; never echo it.
- The model choice. Development and tests can use `AI_PROVIDER=fake`.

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
- `GEMINI_API_KEY` for plan 1D.

## Starting in a new session

```text
Read docs/superpowers/HANDOFF.md, then write plan 1D (index and search) with the writing-plans skill.
```
