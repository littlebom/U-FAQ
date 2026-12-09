# U-FAQ 1F: Users, Settings and Production Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An ADMIN manages the staff list in `/admin/users` and the site settings in `/admin/settings`; the Portal shows the privacy policy at `/[locale]/privacy`; and the production-hardening items that plans 1B to 1E deferred are closed.

**Architecture:**
- User management lives in the auth feature (spec §3): a users service, three ADMIN-only API handlers and one client component. The last-ADMIN rule is enforced twice: by the service inside a transaction, and by a database trigger that covers every other path (account deletion by better-auth, scripts, psql).
- A new feature, `src/features/settings`, reads and writes three rows of the existing `settings` table and gives the Portal the site name, the contact email and the sanitized policy HTML.
- ADMIN-only pages sit in a route group, `src/app/admin/(admin-only)/`, with their own guard (`requireAdminPage`) and their own "no access" view.
- Hardening is small, separate changes: database sessions in UTC, a boot check for the session secret, a worker entry for auth, shorter email-job retention, a `Secure` language cookie, strict `admin:create` arguments, and compose ports bound to 127.0.0.1.

**Tech Stack:** Next.js 16.4.6, React 19.2.8, Prisma 7.10, PostgreSQL 17 (local) / 16 (compose), better-auth 1.7.14, BullMQ 5, isomorphic-dompurify 3.7, zod 4, Vitest 4, Playwright (installed Chrome). No new package; one `overrides` entry (Task 10).

**Spec:** `docs/superpowers/specs/2026-12-09-u-faq-1-foundation-design.md`, these sections:
- §1: an ADMIN manages the staff list and the system settings
- §3: `features/auth` holds user management; `features/settings` holds the settings
- §4: `user.role`, `user.isActive` ("a closed account cannot sign in and its sessions are cancelled"); `Setting` with the keys `siteName`, `contactEmail`, `privacyPolicy`
- §5: "การเป็นเจ้าหน้าที่" (pre-created rows, role changes, the last-ADMIN rule) and the permissions table (users and settings: ADMIN only)
- §9: `/admin/users`, `/admin/settings`, `/[locale]/privacy`
- §10: the policy HTML passes DOMPurify before it is saved and again before it is shown; zod, one response shape, the `Origin` check
- §11: the last-ADMIN rule is unit-tested
- §12: the users and settings pages are written new
- §13 step 6, §14 (environment), §15 (open external facts)

Overview: `docs/superpowers/specs/2026-12-09-u-faq-overview.md`. Hand-off notes: `docs/superpowers/HANDOFF.md` ("Deferred to 1F" and the search backlog).

**Plan series:** 1A skeleton (done) → 1B auth and theme (done) → 1C categories and articles (done) → 1D index and search (done) → 1E AI translation drafts (done) → **1F users and settings (this plan, the last of spec 1)**. `SRC` means `/Users/jira/SoftwareDev/U-Course-Builder` (read-only).

## Decisions this plan makes

1. **Scope is spec §13 step 6 plus the deferred hardening.** After this plan, spec 1 is complete. Questions, attachments and the chatbot are specs 2 and 3.

2. **Nothing is ported from SRC.** Spec §12 lists the users and settings pages as new code. SRC's `/admin/users` and `/admin/settings` are built on tenants, a permission table, institutions and dialogs that U-FAQ does not have. Two ideas are kept: one table with inline actions, and a confirmation before a change that takes access away.

3. **Who may do what.**
   - Only an ADMIN opens `/admin/users` and `/admin/settings` and calls `/api/v1/admin/users*` and `/api/v1/admin/settings`. STAFF get HTTP 403 (spec §5).
   - An ADMIN may change any account's role (`USER`, `STAFF`, `ADMIN`) and close or reopen any account, **their own included**, as long as another active ADMIN remains. Settled in review: the spec forbids only removing the last active ADMIN, so this plan adds no other limit. The page asks for confirmation first, and after an ADMIN takes their own access away it leaves the page.
   - Nobody deletes another person's account. Spec §5 gives an ADMIN "change the role or close the account"; deleting stays a person's own act on `/[locale]/account` (plan 1B).
   - No password is set or reset here. Password accounts are made only by `npm run admin:create` (spec §5).

4. **Adding a staff member (spec §5 step 1).** `POST /api/v1/admin/users` with `{ email, name?, role: "STAFF" | "ADMIN" }`:
   - an unknown email creates the row in advance, with `emailVerified = true` (plan 1B decision 2: better-auth links a Microsoft account only to a verified row) and no account row. The name defaults to the part of the email before `@`; the person can change it on their account page;
   - an email that belongs to a `USER` is promoted to the role, and **its sessions are deleted**: they were made with an email link, and spec §5 allows email links for `USER` only. The person signs in again with Microsoft 365;
   - in both cases **the pending email sign-in links of that address are deleted** in the same transaction. A link is sent to any address that is not staff yet (also to one with no row), and opening it checks only that the account is open, so a link requested minutes before the promotion would otherwise sign a staff member in by email. The same holds when `/admin/users` changes a `USER` to staff, and when `npm run admin:create` turns an existing account into an ADMIN (that script also deletes the sessions of a former `USER`);
   - an email that is already `STAFF` or `ADMIN` answers 409 `USER_EXISTS`; its row is changed in the table.

5. **The last-ADMIN rule holds under concurrency, on every path.**
   - `updateUser` runs in one transaction. It first takes a transaction-level advisory lock (`pg_advisory_xact_lock(7203105)`), then reads the target and counts the active ADMINs, then writes. Two requests that each take a different ADMIN away therefore run one after the other, and the second answers 409 `LAST_ADMIN`.
   - A database trigger, `ufaq_keep_one_admin`, runs after any update or delete that takes an active ADMIN away. It takes the same lock, then raises an error (SQLSTATE `UF001`) if no active ADMIN is left. This covers the paths the app does not own: scripts and psql.
   - Every path of the app takes the lock before it touches a user row: `updateUser`, and account deletion, whose `beforeDelete` hook now closes an ADMIN's own row under the lock (or refuses with `LAST_ADMIN`) before better-auth deletes it. Two app paths therefore never deadlock, and the delete path answers 409 `LAST_ADMIN` under concurrency too, not a 500 from the trigger.
   - A change made **outside** the app (psql, a script that writes `users` directly) locks its row first and its trigger asks for the lock afterwards. Against an app change to the same row that is a real deadlock: PostgreSQL aborts one side with SQLSTATE `40P01`. The app's side retries once (`runAdminSetChange`); a second failure answers 409 `CONFLICT`. The trigger's own refusal (`UF001`) is answered as 409 `LAST_ADMIN` wherever it surfaces (`handleApiError` reads the SQLSTATE; `src/shared` learns the code, not the feature). Data is safe in every case.
   - The trigger relies on READ COMMITTED (the Postgres and Prisma default): its check sees what committed while it waited for the lock.
   - `TRUNCATE` (the db tests) does not fire row triggers. A database with no ADMIN at all is allowed; the trigger only refuses the step from one to none.
   - The pure rule `wouldRemoveLastAdmin` (plan 1B) stays the unit-tested statement of the rule (spec §11); `leavesActiveAdmins` is added beside it.

6. **Closing an account (spec §4).** Setting `isActive = false`, in the same transaction:
   - deletes the account's sessions. better-auth is configured without a cookie cache, so a deleted session row signs the person out on their next request;
   - deletes the pending email sign-in links of that address (rows of `verifications` whose identifier starts with `magic-link:` and whose stored value names the email). Until now a closed account that clicked a still-valid link got raw 403 JSON; with the link gone it lands on the login page with "link invalid".
   - Account rows (the Microsoft link, a password) are kept, so reopening the account restores access.
   - Content is untouched: the person's articles keep `createdById` and `updatedById`. Only the person's own account deletion sets them to null (spec §10, plan 1B).
   - A closed account already cannot start a session (`session.create.before`, plan 1B) and is treated as signed out by `getCurrentUser`.
   - A role change needs no session change when it lowers a role: `getCurrentUser` reads the role from the database on every request.

7. **The users list.** `GET /api/v1/admin/users?role=staff|user|all&q=`:
   - default `staff`: every `STAFF` and `ADMIN`, closed ones included, ADMINs first, then by email;
   - `q` matches part of the email or name, case-insensitively;
   - at most 200 rows (`USER_LIST_LIMIT`) and the total. The page says when there are more and asks for a search. Paging is not built: a staff list is short, and public users are found by email.
   - Each row carries how the person signs in: `microsoft`, `password`, or neither (a staff row waiting for its first Microsoft sign-in, or a `USER` who uses email links).

8. **Which settings exist, and where they are stored.** Three rows of the `settings` table from plan 1A (`key` unique, `value` JSONB), exactly the keys of spec §4:

   | key | value | empty means |
   |---|---|---|
   | `siteName` | `{ "th": string, "en": string }`, each at most 100 characters | that language uses the built-in name (the `site.name` message) |
   | `contactEmail` | a string: an email address, or `""` | no contact address is shown |
   | `privacyPolicy` | `{ "th": html, "en": html }`, sanitized | no policy in that language |

   - No row means the defaults; nothing is seeded and there is no migration for settings.
   - **No cache between requests.** `getSettings()` reads the three rows with one indexed query and is wrapped in React `cache`, so one request reads them once. A change is therefore visible at once on every web instance and in the worker. A shared cache (Redis) would need invalidation for a query this small.
   - `getSettings()` never throws: if the read fails it logs and returns the defaults, so a settings problem cannot take a Portal page down. The settings form uses `readSettings()`, which throws, so a failed read can never be saved back as empty values.
   - A stored value of the wrong shape (edited by hand) counts as empty for that key.
   - Environment values (spec §14) stay in the environment. Nothing secret is stored in `settings`; all three values are shown to the public.

9. **Where the settings show.**
   - Site name: the Portal home heading, every page title, the admin title, the brand subtitle (through an `overrides` prop of `I18nProvider`, so client components keep calling `t("site.name")`), and the sign-in email.
   - Contact email: a link in the Portal's closing strip and on the policy page.
   - Policy: `/[locale]/privacy`. A link to it is in the Portal's closing strip (home, category, article, search and policy pages) and on the login and account card.
   - The closing strip is a `<div role="contentinfo">`, not `<footer>`: Liyon styles every bare `<footer>` as the site footer.

10. **The policy page: source and languages.**
    - The text is written by an ADMIN in `/admin/settings` with the article editor (`RichTextEditor`), one text per language. It is sanitized with the articles feature's one allow-list (`sanitizeHtml`) before it is saved and again before it is shown (spec §10). A text with no words after sanitizing (an empty paragraph) is stored as `""`.
    - **Ruling (the spec does not say which language is required):** the rule of articles applies. Thai is the base: English cannot be saved without Thai (422 `POLICY_TH_REQUIRED`). `/en/privacy` shows the English text, or the Thai text with a notice when there is no English. `/th/privacy` shows Thai.
    - With no policy at all the page answers 200 with "ยังไม่มีนโยบายความเป็นส่วนตัวที่เผยแพร่" (and the contact email when set), not 404: links to the page are on every Portal page.
    - This plan ships no policy text. The real text is the university's to supply (open question 1).

11. **Access checks for ADMIN-only code.**
    - `ADMIN_ROLES = ["ADMIN"]` beside `STAFF_ROLES`; `requireAdminPage(returnTo)` beside `requireStaffPage`.
    - ADMIN-only pages live in the route group `src/app/admin/(admin-only)/`. The group does not change URLs. Its `forbidden.tsx` says "for administrators only"; the existing `src/app/admin/forbidden.tsx` ("for staff only") stays for the other pages.
    - `tests/access-guards.test.ts` is rewritten: a page in the group must call `requireAdminPage`; a handler under `/api/v1/admin/users` or `/api/v1/admin/settings` must call `requireRole(ADMIN_ROLES, request.headers)`; every other page and handler must call a staff or admin guard; a handler written as `export const GET = …` is reported by name (this closes the 1C note about that test).
    - The admin navigation shows "ผู้ใช้" and "ตั้งค่า" only to an ADMIN.

12. **`adminFetch` moves to `src/shared/lib/http/admin-fetch.ts`.** Three features now call the admin API from client components. The articles file `components/admin/api.ts` keeps its error keys and re-exports `adminFetch` and `ApiCallError`, so no article component changes.

13. **Deferred hardening: what goes into 1F.**

    | Item (HANDOFF) | In 1F | Where |
    |---|---|---|
    | Disabling accounts: revoke sessions and verifications | yes | Task 2, decision 6 |
    | Last-admin check in a transaction | yes | Task 2, decision 5 |
    | Session time zone (Asia/Bangkok) | yes | Task 8, decision 14 |
    | Secrets at boot: refuse the example and build-placeholder `BETTER_AUTH_SECRET` in production | yes | Task 9 |
    | Worker entry for auth | yes, half | Task 9: `features/auth/worker.ts`, and the worker now runs `validateAuthEnv`. `page-guard.ts` keeps its dynamic import: `scripts/admin-create.ts` also loads `@/features/auth/server` outside Next |
    | Email queue data: remove finished jobs | yes | Task 9: completed jobs at once, failed ones after an hour |
    | `NEXT_LOCALE` cookie lacks `Secure` | yes | Task 9 |
    | `admin:create` flag parsing is loose | yes | Task 9 |
    | Compose publishes ports on all interfaces; compose requires `BETTER_AUTH_SECRET` (and `AI_PROVIDER`) for every command | yes | Task 10. Settled in review: every port is bound to `BIND_ADDRESS`, default `127.0.0.1`, with the override documented in the README; neither variable uses `:?` any more, the app's boot checks report them |
    | `npm audit`: `effect` 3.20.0 | yes | Task 10 (`overrides`), with a stated way back if the registry is unreachable |
    | `tests/access-guards.test.ts` misses `export const GET = …` | yes | Task 1 |

14. **Database sessions run in UTC.** `@prisma/adapter-pg` writes a JS `Date` as UTC wall time without a zone, and Postgres reads it in the session's zone. On a server whose zone is not UTC (the local one is Asia/Bangkok; a university server may be too) every Prisma-written time is stored 7 hours early, and SQL `now()` disagrees with it. `pgAdapterConfig` now adds `options: "-c TimeZone=UTC"` to every connection.
    - After the change, Prisma-written times and `now()` agree, on any server.
    - Rows of every kind written before the change on a non-UTC server read 7 hours early (`updatedAt`, `publishedAt`, session and link expiry). That is the local development database only (there is no production data yet). Nothing is rewritten: sessions there end 7 hours sooner, pending sign-in links are void, and old article dates show 7 hours early until the article is saved again. The README says so.
    - Display stays `Asia/Bangkok` in the pages, as today.

15. **Deferred hardening: what stays out, and why.**
    - **Microsoft guest (B2B) accounts and an email-domain check.** Out. The decision needs facts from Chula IT that spec §15 still lists as open (whether guests exist in the tenant, which claim carries the email). The tenant is already fixed to one GUID, and a staff row is matched only by an email an ADMIN typed. Decide it when the `ENTRA_*` values arrive (open question 2).
    - **Email links and mailbox link scanners (Defender Safe Links).** Out. It can only be tested against real Chula mailboxes. If scanners use up the links, a page that signs in with a POST is a small follow-up (open question 3).
    - **Reverse proxy.** Deployment, not code: the README already says the app must sit behind one and how to set `CLIENT_IP_HEADER` / `TRUSTED_PROXIES`. Task 10 binds the compose ports to 127.0.0.1 so the default is safe, and adds a production checklist.
    - **`updateArticle` reads the language rule outside its transaction** (two concurrent saves can store English published beside a Thai draft). Out: the Portal already hides that state, and the fix is a rewrite of the articles save path, which 1E has just changed. Backlog.
    - **Category manager drops an English description without an English name; arrow-key navigation in tabs and the toolbar; `normalizeLinkHref` and `mailto:123@x`; a db test for the `updateCategory` race.** Out: content-editing polish, not users, settings or production safety. Backlog.
    - **The whole search backlog of 1D and the backlog of 1E.** Out: none blocks production; each is listed in HANDOFF.

16. **Feature boundaries.**
    - `features/settings` has `index.ts` (the form, the types) and `server.ts` (services, no component). `server.ts` is reachable from the worker (the sign-in email uses the site name), so it imports the sanitizer from `@/features/articles/draft`, the small public module that carries `sanitizeHtml` without the Portal components.
    - `features/auth` imports `@/features/settings/server` in one place (`magic-link-mail.ts`). `features/settings` does not import auth; the two meet in the route handlers and pages.
    - The settings form loads `RichTextEditor` with `next/dynamic` from a new small public module, `@/features/articles/editor`. It is not added to the articles `index.ts`: the article form loads the editor lazily on purpose, so pages that import the barrel do not ship it.
    - `worker.ts` imports `@/features/auth/worker`, like `@/features/search/worker` and `@/features/translation/worker`.

17. **Privacy.** A log line about a user change carries the actor's id, the target's id, the role and the active flag: never an email or a name. A settings save logs the actor's id only.

18. **One migration, hand-written.** `prisma/migrations/20261210000000_last_admin_guard/migration.sql` holds the trigger function and two triggers. `schema.prisma` does not change (Prisma does not model triggers), so `prisma migrate dev` is not run at all; the file is written by hand and applied with `npm run db:migrate`.

19. **Tests.**
    - Unit: `leavesActiveAdmins` and `wouldRemoveLastAdmin`; `ADMIN_ROLES` and `requireAdminPage`; the navigation by role; the rewritten access-guards test; `adminFetch`; the users view helpers; the settings parsing, site name and policy rules; the translator override; `pgAdapterConfig`; the secret check; the cookie; the `admin:create` arguments; the compose file.
    - Db: the users service (adding, promoting, closing, revocation, the rule, two concurrent changes, the trigger alone); the users API; the settings service and API; the session time zone.
    - E2E: an ADMIN adds a staff member, changes the role, closes and reopens the account; an ADMIN writes the settings, and the Portal shows the site name, the closing strip and the policy in both languages.
    - **Not in E2E, on purpose:** the last-ADMIN refusal. The E2E database keeps rows between runs, so "the E2E admin is the only active ADMIN" is not a state a test can rely on, and a wrong guess would close the account every other spec signs in with. The db tests cover it, with real concurrency.
    - **Not in E2E:** a STAFF member opening `/admin/users`. The run has no STAFF account that can sign in (staff sign in with Microsoft). The page guard is unit-tested and the API answers are db-tested.

**Open questions for the user and Chula IT (none blocks execution of this plan):**
1. Who supplies the privacy policy text (Thai, and English if wanted), and should it name a data protection officer's contact? Until then `/[locale]/privacy` says no policy is published.
2. When Chula IT sends the `ENTRA_*` values: are there guest (B2B) accounts in the tenant, and should sign-in be limited to named email domains (for example `chula.ac.th`, `student.chula.ac.th`)?
3. Do Chula mailboxes run a link scanner that opens links in incoming mail? If yes, email sign-in links need a confirm page before production.

Two earlier questions are settled and recorded above: an ADMIN may lower or close their own account while another active ADMIN remains (decision 3), and compose binds every port to `BIND_ADDRESS`, default `127.0.0.1` (decision 13).

## Global Constraints

- **Node and packages:** Node `^22.13.0 || >=24.0.0`. This plan adds no package. Task 10 adds one `overrides` entry and is the only step that runs `npm install`.
- **Next.js:** this is Next.js 16.4.6 and differs from older versions (`AGENTS.md`). Before writing or changing a page, a layout or a route handler, read the matching guide in `node_modules/next/dist/docs/01-app/` (`01-getting-started/15-route-handlers.md`, `03-api-reference/03-file-conventions/forbidden.md`, `03-api-reference/03-file-conventions/route-groups.md`) and follow the existing files in `src/app/admin/` and `src/app/api/v1/admin/`.
- **Read-only folders:** never modify `/Users/jira/Liyon-Theme` or `/Users/jira/SoftwareDev/U-Course-Builder`. Never edit `src/shared/styles/liyon/*`.
- **Ports:**
  - PostgreSQL `5432` (Homebrew, no Docker), Redis `127.0.0.1:6380`, Mailpit `1026` (SMTP) and `8026` (UI).
  - Port 3000 belongs to another project: never use or stop it.
  - The dev server runs on `3010` and E2E on `3011`.
  - `next build` runs only with `NEXT_DIST_DIR=.next-e2e`.
  - A production build left in `.next-e2e` makes the E2E dev server (`next dev`, same folder) reload in a loop. After every build, run `rm -rf .next-e2e` before anything else. It removes that one folder only.
- **Services:** start them with `npm run services:local`.
- **Forbidden commands:**
  - `prisma migrate reset`
  - `prisma migrate dev` (this plan needs it in no form; the one migration is written by hand)
  - `docker compose down -v`
  - `npm audit fix --force`
  - any command that deletes a database or volume
- **Migrations:** apply with `npm run db:migrate` (development database) and `npm run test:db` (it applies them to `ufaq_test` first). A migration file never contains `DROP INDEX "article_chunks_embedding_hnsw"`.
- **Test databases:** `npm run test:db` and `npm run test:e2e` share `ufaq_test`, so never run them at the same time. `npm run test:db -- <file>` still runs every db file. Counts in this plan are relative ("+N").
- **Browsers:** never download one. Playwright uses `channel: "chrome"`.
- **Test types:**
  - Unit tests (`npm test`) touch no database, Redis, network or SMTP.
  - Tests that need a database are `*.db.test.ts`.
  - Tests import `describe`, `it`, `expect`, `vi` and the hooks from `vitest`.
  - A `vi.mock` factory that uses a top-level variable takes it from `vi.hoisted`.
- **better-auth mock:** a db test file that imports `tests/db/content-helpers.ts` starts with the `vi.mock("better-auth/next-js", …)` block used by `tests/db/articles.db.test.ts`.
- **Feature boundaries:**
  - `src/shared` never imports from `src/features`.
  - Code outside a feature imports it only through `index.ts` (client-safe), `server.ts` (server-only) or a named small public module (`features/auth/env.ts`, `features/auth/client-ip.ts`, `features/search/worker.ts`, `features/articles/draft.ts`, `features/translation/worker.ts`, and from this plan `features/auth/worker.ts` and `features/articles/editor.ts`).
  - Inside a feature, files import each other directly.
  - Nothing reachable from `worker.ts` imports `next/navigation`, `next/link` or React components. `features/settings/server.ts` is reachable from the worker.
  - Tests may reach a feature's `_internal` files.
- **Admin access:**
  - Every `/admin` page starts with `await requireStaffPage(...)`; a page under `src/app/admin/(admin-only)/` starts with `await requireAdminPage(...)`.
  - Every `/api/v1/admin` handler calls `requireRole(STAFF_ROLES, request.headers)`; a handler under `/api/v1/admin/users` or `/api/v1/admin/settings` calls `requireRole(ADMIN_ROLES, request.headers)`.
  - Every mutating handler calls `assertSameOrigin(request, process.env.APP_URL ?? "")` before it, and, when it has a body, `readJson` and zod.
  - Answers go through `ok` / `okEmpty` / `okList` / `fail` / `handleApiError`.
  - `tests/access-guards.test.ts` enforces these checks; handlers are written as `export async function GET|POST|PATCH|PUT|DELETE(...)`.
- **Privacy:** never log an email, a name, a password, a token or a sign-in link. Never print `.env`.
- **HTML:** every HTML string that reaches the `privacyPolicy` setting or a page passes `sanitizeHtml` of `src/features/articles/_internal/html.ts`. Do not add a second allow-list.
- **UI text:**
  - Every UI string is a key in `src/shared/lib/i18n/messages/*.ts` with Thai and English text.
  - Keys are prefixed by area: `users.*`, `settings.*`, `admin.*`, `portal.*`.
  - No `<footer>` element.
- **Commits:** commit after every task with the message given in its last step, ending with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never commit `.superpowers/`, `.claude/`, `.env`, `.local-services/` or `.next-e2e/`.

## File map

```
prisma/migrations/20261210000000_last_admin_guard/migration.sql   the trigger (T2)
worker.ts                                                auth worker entry, validateAuthEnv (T9)
docker-compose.yml, package.json, package-lock.json      ports, secret, effect override (T10)
README.md, .env.example                                  users, settings, UTC, production checklist (T8, T10)
scripts/admin-create.ts, admin-create-args.ts (+test)    strict arguments (T9)
tests/access-guards.test.ts                              staff and admin guards (T1)
tests/worker-imports.test.ts                             T9
tests/compose.test.ts                                    T10
tests/db/content-helpers.ts                              "PUT" in apiRequest (T5)
tests/db/auth.db.test.ts                                 one role changed for the trigger, 409 on delete (T2)
tests/db/admin-create.db.test.ts                         promotion drops sessions and links (T2)
tests/db/users.db.test.ts                                T2
tests/db/users-api.db.test.ts                            T3
tests/db/settings.db.test.ts                             T5
tests/db/timezone.db.test.ts                             T8
tests/db/account-api.db.test.ts                          cookie without Secure on http (T9)
e2e/staff.ts                                             "put" in adminApi (T6)
e2e/users.spec.ts                                        T4
e2e/settings.spec.ts                                     T6, T7
src/shared/lib/http/admin-fetch.ts (+test)               adminFetch, ApiCallError, apiErrorCode (T1)
src/shared/lib/utils/errors.ts (+test)                   sqlStateOf, isWriteConflict, UF001 and conflicts as 409 (T2)
src/shared/lib/infra/pg-adapter.mjs, .d.mts (+test)      UTC sessions (T8)
src/shared/lib/email/email.queue.ts (+test)              job retention (T9)
src/shared/lib/i18n/translate.ts (+test), client.tsx     withOverrides, I18nProvider overrides (T7)
src/shared/lib/i18n/switch-locale.ts (+test)             Secure cookie (T9)
src/shared/lib/i18n/messages.ts                          registers the two new slices (T4, T6)
src/shared/lib/i18n/messages/admin.ts                    nav and admin-only texts (T4, T6)
src/shared/lib/i18n/messages/users.ts                    T4
src/shared/lib/i18n/messages/settings.ts                 T6
src/shared/lib/i18n/messages/portal.ts                   portal.privacy.*, portal.contact (T6, T7)
src/shared/components/portal-footer.tsx                  the closing strip (T7)
src/shared/components/auth-card.tsx                      policy link (T7)
src/shared/components/language-switcher.tsx              Secure cookie (T9)
src/features/articles/components/admin/api.ts            re-exports adminFetch (T1)
src/features/articles/editor.ts                          the editor as a small public module (T6)
src/features/auth/
  _internal/authorize.ts (+test)                         ADMIN_ROLES (T1)
  _internal/page-guard.ts (+test)                        requireAdminPage (T1)
  _internal/admin-nav.ts (+test)                         adminOnly, navFor (T1); entries (T4, T6)
  _internal/policies.ts (+test)                          leavesActiveAdmins (T2)
  _internal/user-types.ts                                AdminUser, AdminUserList (T2)
  _internal/users.validation.ts                          T2
  _internal/users.service.ts                             listUsers, addStaff, updateUser, closeAdminBeforeDelete (T2)
  _internal/admin-set.ts (+test)                         the lock, retry on deadlock, UF001 as LAST_ADMIN (T2)
  _internal/email-links.ts                               deleteEmailLinks (T2)
  _internal/auth.ts, admin-create.ts                     delete hook under the lock; links and sessions on promotion (T2)
  _internal/user-view.ts (+test)                         error keys, list path (T4)
  _internal/auth-env.ts (+test)                          published-secret check (T9)
  _internal/magic-link-mail.ts (+test)                   site name from settings (T7)
  components/admin-header.tsx                            navFor (T1)
  components/admin/user-manager.tsx                      T4
  server.ts (T1, T2, T9), index.ts (T4), worker.ts (T9)
src/features/settings/
  _internal/settings.ts (+test)                          types, site name, policy choice (T5)
  _internal/validation.ts                                settingsInput, fromRows (T5)
  _internal/settings-view.ts (+test)                     error keys (T6)
  _internal/settings.service.ts                          getSettings, readSettings, saveSettings, preparePolicy (T5)
  components/settings-form.tsx                           T6
  server.ts (T5), index.ts (T5, T6)
src/app/api/v1/admin/users/route.ts, [id]/route.ts       T3
src/app/api/v1/admin/settings/route.ts                   T5
src/app/api/v1/account/route.ts                          Secure cookie (T9)
src/app/admin/(admin-only)/forbidden.tsx                 T4
src/app/admin/(admin-only)/users/page.tsx                T4
src/app/admin/(admin-only)/settings/page.tsx             T6
src/app/admin/layout.tsx                                 site name (T7)
src/app/[locale]/privacy/page.tsx                        T6
src/app/[locale]/layout.tsx, page.tsx, account/page.tsx, login/page.tsx,
  c/[slug]/page.tsx, a/[slug]/page.tsx, search/page.tsx  site name, closing strip (T7)
```

---

### Task 1: Guards for ADMIN-only pages and APIs, and a shared `adminFetch`

**Files:**
- Modify: `src/features/auth/_internal/authorize.ts`, `src/features/auth/_internal/authorize.test.ts`
- Modify: `src/features/auth/_internal/page-guard.ts`, `src/features/auth/_internal/page-guard.test.ts`
- Modify: `src/features/auth/_internal/admin-nav.ts`, `src/features/auth/_internal/admin-nav.test.ts`
- Modify: `src/features/auth/components/admin-header.tsx`
- Modify: `src/features/auth/server.ts`
- Modify: `tests/access-guards.test.ts` (replace the whole file)
- Create: `src/shared/lib/http/admin-fetch.ts`, `src/shared/lib/http/admin-fetch.test.ts`
- Modify: `src/features/articles/components/admin/api.ts`

**Interfaces:**
- Consumes: `authorize`, `STAFF_ROLES`, `CurrentUser` (`authorize.ts`); `getCurrentUser` (`session.ts`); `Role` (`policies.ts`).
- Produces:
  - `ADMIN_ROLES: readonly Role[]` and `requireAdminPage(returnTo: string): Promise<CurrentUser>`, both exported from `@/features/auth/server`.
  - `AdminNavItem { href: string; key: string; adminOnly?: boolean }`, `navFor(role: Role, items?: ReadonlyArray<AdminNavItem>): AdminNavItem[]` in `admin-nav.ts`.
  - `adminFetch<T = void>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T>`, `class ApiCallError { code: string; status: number }`, `apiErrorCode(error: unknown): string` from `@/shared/lib/http/admin-fetch`.

- [ ] **Step 1: Write the failing tests for the role list and the page guard**

Add to `src/features/auth/_internal/authorize.test.ts`: change the import line to

```ts
import { ADMIN_ROLES, authorize, STAFF_ROLES, type CurrentUser } from "./authorize";
```

and add this test inside `describe("authorize", …)`:

```ts
  it("ADMIN_ROLES lets only an ADMIN through", () => {
    expect(authorize(user("ADMIN"), ADMIN_ROLES)).toMatchObject({ ok: true });
    expect(authorize(user("STAFF"), ADMIN_ROLES)).toEqual({ ok: false, reason: "forbidden" });
    expect(authorize(user("USER"), ADMIN_ROLES)).toEqual({ ok: false, reason: "forbidden" });
  });
```

In `src/features/auth/_internal/page-guard.test.ts`, change the import line to

```ts
import { requireAdminPage, requireStaffPage } from "./page-guard";
```

and add at the end of the file:

```ts
describe("requireAdminPage", () => {
  it("returns the user for an ADMIN", async () => {
    mocks.getCurrentUser.mockResolvedValue(user("ADMIN"));
    await expect(requireAdminPage("/admin/users")).resolves.toMatchObject({ role: "ADMIN" });
  });

  it("answers forbidden to STAFF and to a USER", async () => {
    mocks.getCurrentUser.mockResolvedValue(user("STAFF"));
    await expect(requireAdminPage("/admin/users")).rejects.toThrow("FORBIDDEN");
    mocks.getCurrentUser.mockResolvedValue(user("USER"));
    await expect(requireAdminPage("/admin/users")).rejects.toThrow("FORBIDDEN");
  });

  it("sends an anonymous visitor to the login page, with the page to return to", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    await expect(requireAdminPage("/admin/settings")).rejects.toThrow("REDIRECT /en/login?callbackURL=%2Fadmin%2Fsettings");
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/features/auth/_internal/authorize.test.ts src/features/auth/_internal/page-guard.test.ts`
Expected: FAIL. `ADMIN_ROLES` and `requireAdminPage` are not exported.

- [ ] **Step 3: Add `ADMIN_ROLES` and `requireAdminPage`**

In `src/features/auth/_internal/authorize.ts`, below the `STAFF_ROLES` line, add:

```ts
/** Who manages users and settings (spec §5). */
export const ADMIN_ROLES: readonly Role[] = ["ADMIN"];
```

Replace the whole of `src/features/auth/_internal/page-guard.ts` with:

```ts
import "server-only";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { ADMIN_ROLES, authorize, STAFF_ROLES, type CurrentUser } from "./authorize";
import type { Role } from "./policies";
import { getCurrentUser } from "./session";

/**
 * Anonymous: to the login page, then back to `returnTo`. Signed in without one of `roles`: HTTP 403 and the nearest
 * forbidden.tsx.
 *
 * `next/navigation` is imported here, not at the top: `@/features/auth/server` is also loaded outside Next
 * (scripts/admin-create.ts, plain Node with `--conditions=react-server`), where a static import of `next/navigation`
 * resolves to its client build and fails.
 */
async function requirePage(roles: readonly Role[], returnTo: string): Promise<CurrentUser> {
  const result = authorize(await getCurrentUser(), roles);
  if (result.ok) return result.user;
  const { forbidden, redirect } = await import("next/navigation");
  if (result.reason === "unauthenticated") {
    return redirect(`/${await getCookieLocale()}/login?callbackURL=${encodeURIComponent(returnTo)}`);
  }
  // `return` because control-flow analysis does not see a destructured import as `never`; both calls throw.
  return forbidden();
}

/**
 * The first statement of every /admin page. In Next 16 a layout and its page render in parallel and a layout does not
 * re-run on navigation between pages, so the check in the layout never protects a page's data: each page checks itself.
 */
export async function requireStaffPage(returnTo: string): Promise<CurrentUser> {
  return requirePage(STAFF_ROLES, returnTo);
}

/** The first statement of every page under src/app/admin/(admin-only): users and settings (spec §5). */
export async function requireAdminPage(returnTo: string): Promise<CurrentUser> {
  return requirePage(ADMIN_ROLES, returnTo);
}
```

In `src/features/auth/server.ts`, replace the two lines

```ts
export { authorize, STAFF_ROLES, type Authorization, type CurrentUser } from "./_internal/authorize";
```

and

```ts
export { requireStaffPage } from "./_internal/page-guard";
```

with

```ts
export { ADMIN_ROLES, authorize, STAFF_ROLES, type Authorization, type CurrentUser } from "./_internal/authorize";
```

and

```ts
export { requireAdminPage, requireStaffPage } from "./_internal/page-guard";
```

- [ ] **Step 4: Run them to see them pass**

Run: `npx vitest run src/features/auth/_internal/authorize.test.ts src/features/auth/_internal/page-guard.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing test for the navigation by role**

In `src/features/auth/_internal/admin-nav.test.ts`, change the import line to

```ts
import { ADMIN_NAV, isCurrentNav, navFor, type AdminNavItem } from "./admin-nav";
```

and add at the end of the file:

```ts
describe("navFor", () => {
  const items: AdminNavItem[] = [
    { href: "/admin", key: "admin.nav.home" },
    { href: "/admin/users", key: "admin.nav.users", adminOnly: true },
  ];

  it("shows every entry to an ADMIN", () => {
    expect(navFor("ADMIN", items)).toEqual(items);
  });

  it("hides the admin-only entries from STAFF", () => {
    expect(navFor("STAFF", items)).toEqual([{ href: "/admin", key: "admin.nav.home" }]);
  });

  it("uses ADMIN_NAV by default", () => {
    expect(navFor("ADMIN")).toEqual([...ADMIN_NAV]);
  });
});
```

- [ ] **Step 6: Run it to see it fail**

Run: `npx vitest run src/features/auth/_internal/admin-nav.test.ts`
Expected: FAIL. `navFor` is not exported.

- [ ] **Step 7: Add `adminOnly` and `navFor`, and use it in the header**

Replace the whole of `src/features/auth/_internal/admin-nav.ts` with:

```ts
import type { Role } from "./policies";

export interface AdminNavItem {
  href: string;
  key: string;
  /** true: only an ADMIN sees the entry (the page itself checks with requireAdminPage) */
  adminOnly?: boolean;
}

/** The admin pages in the header navigation. A plan that adds a page under /admin adds its entry here. */
export const ADMIN_NAV: ReadonlyArray<AdminNavItem> = [
  { href: "/admin", key: "admin.nav.home" },
  { href: "/admin/articles", key: "admin.nav.articles" },
  { href: "/admin/categories", key: "admin.nav.categories" },
];

/** The entries this role sees. */
export function navFor(role: Role, items: ReadonlyArray<AdminNavItem> = ADMIN_NAV): AdminNavItem[] {
  return items.filter((item) => !item.adminOnly || role === "ADMIN");
}

/** Whether `href` is the section the visitor is in: `/admin` only on the home page, a section on itself and below. */
export function isCurrentNav(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}
```

In `src/features/auth/components/admin-header.tsx`:
- change `import { ADMIN_NAV, isCurrentNav } from "../_internal/admin-nav";` to `import { isCurrentNav, navFor } from "../_internal/admin-nav";`
- change `{ADMIN_NAV.map((item) => {` to `{navFor(user.role).map((item) => {`

- [ ] **Step 8: Run it to see it pass**

Run: `npx vitest run src/features/auth/_internal/admin-nav.test.ts`
Expected: PASS.

- [ ] **Step 9: Rewrite the access-guards test**

Replace the whole of `tests/access-guards.test.ts` with:

```ts
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");

/** Pages in this route group are for ADMIN only (users, settings). */
const ADMIN_ONLY_PAGES = "src/app/admin/(admin-only)/";
/** Handlers under these folders are for ADMIN only. */
const ADMIN_ONLY_ROUTES = ["src/app/api/v1/admin/users/", "src/app/api/v1/admin/settings/"];

const STAFF_PAGE = "await requireStaffPage(";
const ADMIN_PAGE = "await requireAdminPage(";
const STAFF_ROLE = "requireRole(STAFF_ROLES, request.headers)";
const ADMIN_ROLE = "requireRole(ADMIN_ROLES, request.headers)";

/** Every file called `name` under `dir`, as paths relative to the repository root with `/` separators. */
function find(dir: string, name: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return find(full, name);
    return entry.name === name ? [relative(ROOT, full).split("\\").join("/")] : [];
  });
}

const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

/** What is wrong with the access check of one admin page (an empty list: nothing). */
export function pageProblems(file: string, text: string): string[] {
  if (file.startsWith(ADMIN_ONLY_PAGES)) {
    return text.includes(ADMIN_PAGE) ? [] : [`${file}: an admin-only page must call requireAdminPage itself`];
  }
  return text.includes(STAFF_PAGE) || text.includes(ADMIN_PAGE) ? [] : [`${file}: the page must call requireStaffPage itself`];
}

/** What is wrong with the access checks of one admin route file (an empty list: nothing). */
export function routeProblems(file: string, text: string): string[] {
  const problems: string[] = [];
  const adminOnly = ADMIN_ONLY_ROUTES.some((prefix) => file.startsWith(prefix));
  // The split below finds only `export async function`: a handler written as a constant would be skipped unseen.
  const constant = /export const (GET|POST|PATCH|PUT|DELETE)\b/.exec(text);
  if (constant) problems.push(`${file} ${constant[1]}: write the handler as "export async function ${constant[1]}"`);

  const handlers = text.split(/export async function (?=GET|POST|PATCH|PUT|DELETE)/).slice(1);
  if (handlers.length === 0 && !constant) problems.push(`${file}: no handler found`);
  for (const handler of handlers) {
    const method = /^[A-Z]+/.exec(handler)![0];
    const admin = handler.indexOf(ADMIN_ROLE);
    const staff = handler.indexOf(STAFF_ROLE);
    const role = adminOnly ? admin : admin >= 0 ? admin : staff;
    const origin = handler.indexOf("assertSameOrigin(request,");
    if (role < 0) problems.push(`${file} ${method}: no ${adminOnly ? ADMIN_ROLE : STAFF_ROLE}`);
    // Without the right guard there is nothing to be "before": report the missing guard alone.
    else if (method !== "GET" && (origin < 0 || origin > role)) problems.push(`${file} ${method}: no assertSameOrigin before requireRole`);
  }
  return problems;
}

describe("the rules themselves", () => {
  const handler = (guard: string, origin = true) =>
    `export async function POST(request: Request) {\n  ${origin ? 'assertSameOrigin(request, "");\n  ' : ""}await ${guard};\n}\n`;

  it("accepts a staff handler and an admin handler outside the admin-only folders", () => {
    expect(routeProblems("src/app/api/v1/admin/articles/route.ts", handler(STAFF_ROLE))).toEqual([]);
    expect(routeProblems("src/app/api/v1/admin/articles/route.ts", handler(ADMIN_ROLE))).toEqual([]);
  });

  it("refuses a users or settings handler that lets STAFF in", () => {
    expect(routeProblems("src/app/api/v1/admin/users/route.ts", handler(STAFF_ROLE))).toEqual([
      `src/app/api/v1/admin/users/route.ts POST: no ${ADMIN_ROLE}`,
    ]);
    expect(routeProblems("src/app/api/v1/admin/settings/route.ts", handler(STAFF_ROLE))).toHaveLength(1);
    expect(routeProblems("src/app/api/v1/admin/users/[id]/route.ts", handler(ADMIN_ROLE))).toEqual([]);
  });

  it("refuses a handler that changes data without the Origin check first", () => {
    expect(routeProblems("src/app/api/v1/admin/users/route.ts", handler(ADMIN_ROLE, false))).toEqual([
      "src/app/api/v1/admin/users/route.ts POST: no assertSameOrigin before requireRole",
    ]);
  });

  it("names a handler written as a constant, and a file without handlers", () => {
    expect(routeProblems("src/app/api/v1/admin/x/route.ts", "export const GET = handler;\n")).toEqual([
      'src/app/api/v1/admin/x/route.ts GET: write the handler as "export async function GET"',
    ]);
    expect(routeProblems("src/app/api/v1/admin/x/route.ts", "const nothing = 1;\n")).toEqual(["src/app/api/v1/admin/x/route.ts: no handler found"]);
  });

  it("refuses an admin-only page that only checks for staff", () => {
    const page = "export default async function Page() {\n  await requireStaffPage(\"/admin/users\");\n}\n";
    expect(pageProblems("src/app/admin/(admin-only)/users/page.tsx", page)).toHaveLength(1);
    expect(pageProblems("src/app/admin/articles/page.tsx", page)).toEqual([]);
    expect(pageProblems("src/app/admin/articles/page.tsx", "export default function Page() {}\n")).toHaveLength(1);
  });
});

describe("access checks (spec §5)", () => {
  const pages = find(join(ROOT, "src/app/admin"), "page.tsx");
  const routes = find(join(ROOT, "src/app/api/v1/admin"), "route.ts");

  it("finds the admin pages and routes", () => {
    expect(pages).toContain("src/app/admin/page.tsx");
    expect(routes).toContain("src/app/api/v1/admin/me/route.ts");
  });

  it("every /admin page calls its guard itself (the layout does not protect page data)", () => {
    expect(pages.flatMap((file) => pageProblems(file, read(file)))).toEqual([]);
  });

  it("every /api/v1/admin handler calls requireRole, and a handler that changes data checks the Origin first", () => {
    expect(routes.flatMap((file) => routeProblems(file, read(file)))).toEqual([]);
  });
});
```

- [ ] **Step 10: Run it**

Run: `npx vitest run tests/access-guards.test.ts`
Expected: PASS, 8 tests. (The rules are new; the pages and routes that exist today already satisfy them.)

- [ ] **Step 11: Write the failing test for the shared `adminFetch`**

Create `src/shared/lib/http/admin-fetch.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { adminFetch, ApiCallError, apiErrorCode } from "./admin-fetch";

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
  it("sends a PUT with a JSON body and returns the data", async () => {
    const fetchMock = stubFetch(Response.json({ success: true, data: { saved: true } }));
    expect(await adminFetch("PUT", "/api/v1/admin/settings", { a: 1 })).toEqual({ saved: true });
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/admin/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: '{"a":1}',
    });
  });

  it("throws ApiCallError with the API's code and status", async () => {
    stubFetch(Response.json({ success: false, error: { code: "LAST_ADMIN", message: "x" } }, { status: 409 }));
    await expect(adminFetch("PATCH", "/api/v1/admin/users/1", {})).rejects.toMatchObject({ code: "LAST_ADMIN", status: 409 });
  });

  it("throws NETWORK when the request never arrives", async () => {
    stubFetch(new TypeError("fetch failed"));
    await expect(adminFetch("GET", "/api/v1/admin/users")).rejects.toMatchObject({ code: "NETWORK", status: 0 });
  });
});

describe("apiErrorCode", () => {
  it("is the code of an ApiCallError, and UNKNOWN for anything else", () => {
    expect(apiErrorCode(new ApiCallError("USER_EXISTS", 409))).toBe("USER_EXISTS");
    expect(apiErrorCode(new Error("boom"))).toBe("UNKNOWN");
    expect(apiErrorCode(undefined)).toBe("UNKNOWN");
  });
});
```

- [ ] **Step 12: Run it to see it fail**

Run: `npx vitest run src/shared/lib/http/admin-fetch.test.ts`
Expected: FAIL. The module does not exist.

- [ ] **Step 13: Move `adminFetch` to shared**

Create `src/shared/lib/http/admin-fetch.ts`:

```ts
/** Calls to this app's own JSON APIs from client components. The browser adds the Origin header the APIs check. */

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
export async function adminFetch<T = void>(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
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

/** The API's error code of a failed call: `NETWORK` when the request never arrived, `UNKNOWN` for anything unexpected. */
export function apiErrorCode(error: unknown): string {
  return error instanceof ApiCallError ? error.code : "UNKNOWN";
}
```

In `src/features/articles/components/admin/api.ts`, delete the class `ApiCallError`, the type `Envelope` and the function `adminFetch` (everything from the line `export class ApiCallError extends Error {` to the closing `}` of `adminFetch`), and put these two lines in their place, directly under the file's first comment:

```ts
import { adminFetch, ApiCallError } from "@/shared/lib/http/admin-fetch";

export { adminFetch, ApiCallError };
```

Leave `ERROR_KEYS` and `errorKey` as they are.

- [ ] **Step 14: Run the unit tests, type-check and lint**

Run: `npm run check`
Expected: PASS. The article tests in `src/features/articles/components/admin/api.test.ts` still pass through the re-export.

- [ ] **Step 15: Commit**

```bash
git add src/features/auth src/shared/lib/http/admin-fetch.ts src/shared/lib/http/admin-fetch.test.ts src/features/articles/components/admin/api.ts tests/access-guards.test.ts
git commit -m "feat(auth): guards for admin-only pages and APIs, and a shared adminFetch

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The users service and the last-ADMIN guard

**Files:**
- Modify: `src/features/auth/_internal/policies.ts`, `src/features/auth/_internal/policies.test.ts`
- Create: `prisma/migrations/20261210000000_last_admin_guard/migration.sql`
- Create: `src/features/auth/_internal/user-types.ts`
- Create: `src/features/auth/_internal/users.validation.ts`
- Modify: `src/shared/lib/utils/errors.ts`, `src/shared/lib/utils/errors.test.ts`
- Create: `src/features/auth/_internal/admin-set.ts`, `src/features/auth/_internal/admin-set.test.ts`
- Create: `src/features/auth/_internal/email-links.ts`
- Create: `src/features/auth/_internal/users.service.ts`
- Modify: `src/features/auth/_internal/auth.ts` (the `beforeDelete` hook), `src/features/auth/_internal/admin-create.ts`
- Modify: `src/features/auth/server.ts`
- Modify: `tests/db/auth.db.test.ts` (one role, one status), `tests/db/admin-create.db.test.ts` (one test)
- Test: `tests/db/users.db.test.ts`

**Interfaces:**
- Consumes: `wouldRemoveLastAdmin`, `Role` (`policies.ts`); `prisma`; `AppError`, `errors`; `logger`.
- Produces (all exported from `@/features/auth/server`; the types also from `@/features/auth` in Task 4):
  - `leavesActiveAdmins(before: { role: Role; isActive: boolean }, after: { role: Role; isActive: boolean }): boolean`
  - `type SignInMethod = "microsoft" | "password"`
  - `interface AdminUser { id: string; email: string; name: string; role: Role; isActive: boolean; signInMethods: SignInMethod[]; createdAt: string }`
  - `interface AdminUserList { users: AdminUser[]; total: number }`
  - `type UserRoleFilter = "staff" | "user" | "all"`
  - `USER_LIST_LIMIT = 200`
  - `userListQuery` (zod; output `{ q?: string; role: UserRoleFilter }`), `addStaffInput` (output `{ email: string; name?: string; role: "STAFF" | "ADMIN" }`), `updateUserInput` (output `{ role?: Role; isActive?: boolean }`)
  - `listUsers(query: UserListQuery): Promise<AdminUserList>`
  - `addStaff(actorId: string, input: AddStaffInput): Promise<{ user: AdminUser; created: boolean }>`: throws `AppError("USER_EXISTS", …, 409)`
  - `updateUser(actorId: string, id: string, input: UpdateUserInput): Promise<AdminUser>`: throws `AppError("LAST_ADMIN", …, 409)` and 404 `NOT_FOUND`
  - `closeAdminBeforeDelete(id: string): Promise<void>` in `users.service.ts` (used by `auth.ts` only): throws `AppError("LAST_ADMIN", …, 409)`
  - from `@/shared/lib/utils/errors`: `sqlStateOf(error: unknown): string | null`, `isWriteConflict(error: unknown): boolean`; `handleApiError` answers SQLSTATE `UF001` as 409 `LAST_ADMIN` and a write conflict as 409 `CONFLICT`
  - in `admin-set.ts`: `lockAdminSet(tx: Prisma.TransactionClient): Promise<void>`, `lastAdminError(): AppError`, `runAdminSetChange<T>(run: () => Promise<T>): Promise<T>`
  - in `email-links.ts`: `deleteEmailLinks(tx: Prisma.TransactionClient, email: string): Promise<void>` (`email` in lower case)
  - `POST /api/auth/delete-user` answers 409 `{ code: "LAST_ADMIN" }` for the last active ADMIN (it was 400), also when two ADMINs delete their accounts at the same moment

- [ ] **Step 1: Write the failing unit test for the rule**

In `src/features/auth/_internal/policies.test.ts`, change the import line to

```ts
import { leavesActiveAdmins, localeFromCallbackURL, magicLinkAllowed, mapMicrosoftProfile, wouldRemoveLastAdmin } from "./policies";
```

and add at the end of the file:

```ts
describe("leavesActiveAdmins", () => {
  const admin = { role: "ADMIN", isActive: true } as const;

  it("is true when an active ADMIN is demoted or closed", () => {
    expect(leavesActiveAdmins(admin, { role: "STAFF", isActive: true })).toBe(true);
    expect(leavesActiveAdmins(admin, { role: "USER", isActive: true })).toBe(true);
    expect(leavesActiveAdmins(admin, { role: "ADMIN", isActive: false })).toBe(true);
  });

  it("is false when the account stays an active ADMIN, or was not one", () => {
    expect(leavesActiveAdmins(admin, admin)).toBe(false);
    expect(leavesActiveAdmins({ role: "ADMIN", isActive: false }, { role: "STAFF", isActive: false })).toBe(false);
    expect(leavesActiveAdmins({ role: "STAFF", isActive: true }, { role: "USER", isActive: false })).toBe(false);
    expect(leavesActiveAdmins({ role: "STAFF", isActive: true }, admin)).toBe(false);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/features/auth/_internal/policies.test.ts`
Expected: FAIL. `leavesActiveAdmins` is not exported.

- [ ] **Step 3: Add the rule**

In `src/features/auth/_internal/policies.ts`, replace the comment and function `wouldRemoveLastAdmin` at the end of the file with:

```ts
/** The rule shared by account deletion (auth.ts) and by closing or demoting in /admin/users (users.service.ts). */
export function wouldRemoveLastAdmin(target: { role: Role; isActive: boolean; activeAdminCount: number }): boolean {
  return target.role === "ADMIN" && target.isActive && target.activeAdminCount <= 1;
}

/** Whether a change takes an account out of the set of active ADMINs. */
export function leavesActiveAdmins(before: { role: Role; isActive: boolean }, after: { role: Role; isActive: boolean }): boolean {
  return before.role === "ADMIN" && before.isActive && !(after.role === "ADMIN" && after.isActive);
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run src/features/auth/_internal/policies.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing db test**

Create `tests/db/users.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { addStaff, auth, listUsers, updateUser } from "@/features/auth/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { sqlStateOf } from "@/shared/lib/utils/errors";
import { authRequest, cookiesOf, createCredentialUser } from "./auth-helpers";
import { resetContent } from "./content-helpers";

const ACTOR = "00000000-0000-4000-8000-000000000001";

beforeEach(resetContent);

afterAll(async () => {
  await prisma.$disconnect();
});

type RoleName = "USER" | "STAFF" | "ADMIN";

function makeUser(email: string, role: RoleName, isActive = true) {
  return prisma.user.create({ data: { email, name: email.split("@")[0], role, isActive, emailVerified: true } });
}

function makeSession(userId: string, token: string) {
  return prisma.session.create({ data: { userId, token, expiresAt: new Date(Date.now() + 3_600_000) } });
}

function makeEmailLink(identifier: string, email: string) {
  return prisma.verification.create({
    data: {
      identifier: `magic-link:${identifier}`,
      value: JSON.stringify({ type: "magic-link", email }),
      expiresAt: new Date(Date.now() + 900_000),
    },
  });
}

const activeAdmins = () => prisma.user.count({ where: { role: "ADMIN", isActive: true } });
const emailLinks = async () => (await prisma.verification.findMany({ orderBy: { identifier: "asc" } })).map((row) => row.identifier);

describe("addStaff", () => {
  it("creates a verified row with no account, a lowercase email and a name from the address", async () => {
    // A link requested for this address before it was staff must not sign the new staff member in by email.
    await makeEmailLink("hash-new", "Somchai.S@chula.ac.th");
    await makeEmailLink("hash-other", "other@example.com");

    const { user, created } = await addStaff(ACTOR, { email: "somchai.s@chula.ac.th", role: "STAFF" });

    expect(created).toBe(true);
    expect(user).toMatchObject({ email: "somchai.s@chula.ac.th", name: "somchai.s", role: "STAFF", isActive: true, signInMethods: [] });
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: { accounts: true } });
    expect(row).toMatchObject({ emailVerified: true, role: "STAFF" });
    expect(row.accounts).toEqual([]);
    expect(await emailLinks()).toEqual(["magic-link:hash-other"]);
  });

  it("keeps the name an ADMIN typed", async () => {
    const { user } = await addStaff(ACTOR, { email: "malee@chula.ac.th", name: "Malee K.", role: "ADMIN" });
    expect(user).toMatchObject({ name: "Malee K.", role: "ADMIN" });
  });

  it("promotes an existing USER and deletes the sessions it made with email links, and its pending links", async () => {
    const existing = await makeUser("reader@example.com", "USER");
    await makeSession(existing.id, "reader-session");
    await makeEmailLink("hash-reader", "reader@example.com");

    const { user, created } = await addStaff(ACTOR, { email: "reader@example.com", role: "STAFF" });

    expect(created).toBe(false);
    expect(user).toMatchObject({ id: existing.id, role: "STAFF", name: "reader" });
    expect(await prisma.session.count({ where: { userId: existing.id } })).toBe(0);
    expect(await emailLinks()).toEqual([]);
  });

  it("refuses an address that is already staff", async () => {
    await makeUser("staff@example.com", "STAFF");
    await expect(addStaff(ACTOR, { email: "staff@example.com", role: "ADMIN" })).rejects.toMatchObject({
      code: "USER_EXISTS",
      statusCode: 409,
    });
    expect((await prisma.user.findUniqueOrThrow({ where: { email: "staff@example.com" } })).role).toBe("STAFF");
  });
});

describe("listUsers", () => {
  beforeEach(async () => {
    await makeUser("zoe@example.com", "STAFF");
    await makeUser("root@example.com", "ADMIN");
    await makeUser("closed@example.com", "STAFF", false);
    await makeUser("reader@example.com", "USER");
  });

  it("lists staff by default, closed accounts included, ADMINs first and then by email", async () => {
    const list = await listUsers({ role: "staff" });
    expect(list.total).toBe(3);
    expect(list.users.map((user) => user.email)).toEqual(["root@example.com", "closed@example.com", "zoe@example.com"]);
    expect(list.users[1].isActive).toBe(false);
  });

  it("lists public users, or everyone", async () => {
    expect((await listUsers({ role: "user" })).users.map((user) => user.email)).toEqual(["reader@example.com"]);
    expect((await listUsers({ role: "all" })).total).toBe(4);
  });

  it("searches part of the email or the name, in any letter case", async () => {
    expect((await listUsers({ role: "all", q: "ZOE" })).users.map((user) => user.email)).toEqual(["zoe@example.com"]);
    expect((await listUsers({ role: "staff", q: "reader" })).total).toBe(0);
  });

  it("says how each person signs in", async () => {
    const root = await prisma.user.findUniqueOrThrow({ where: { email: "root@example.com" } });
    await prisma.account.create({ data: { userId: root.id, providerId: "credential", accountId: root.id, password: "hash" } });
    await prisma.account.create({ data: { userId: root.id, providerId: "microsoft", accountId: "oid-1" } });

    const list = await listUsers({ role: "staff" });
    expect(list.users[0].signInMethods).toEqual(["microsoft", "password"]);
    expect(list.users[1].signInMethods).toEqual([]);
  });
});

describe("updateUser", () => {
  it("closes an account, deletes its sessions and its pending email links, and leaves other people's alone", async () => {
    await makeUser("root@example.com", "ADMIN");
    const target = await makeUser("reader@example.com", "USER");
    const other = await makeUser("other@example.com", "USER");
    await makeSession(target.id, "target-session");
    await makeSession(other.id, "other-session");
    await makeEmailLink("hash-1", "Reader@Example.com");
    await makeEmailLink("hash-2", "other@example.com");
    await prisma.verification.create({ data: { identifier: "something-else", value: "not json", expiresAt: new Date(Date.now() + 900_000) } });

    const user = await updateUser(ACTOR, target.id, { isActive: false });

    expect(user).toMatchObject({ id: target.id, isActive: false, role: "USER" });
    expect(await prisma.session.count({ where: { userId: target.id } })).toBe(0);
    expect(await prisma.session.count({ where: { userId: other.id } })).toBe(1);
    expect((await prisma.verification.findMany({ orderBy: { identifier: "asc" } })).map((row) => row.identifier)).toEqual([
      "magic-link:hash-2",
      "something-else",
    ]);
  });

  it("reopens an account", async () => {
    const target = await makeUser("closed@example.com", "STAFF", false);
    expect(await updateUser(ACTOR, target.id, { isActive: true })).toMatchObject({ isActive: true, role: "STAFF" });
  });

  it("changes a role; a USER who becomes staff loses the sessions and links made by email, a demoted one keeps them", async () => {
    await makeUser("root@example.com", "ADMIN");
    const reader = await makeUser("reader@example.com", "USER");
    const staff = await makeUser("staff@example.com", "STAFF");
    await makeSession(reader.id, "reader-session");
    await makeSession(staff.id, "staff-session");
    await makeEmailLink("hash-reader", "reader@example.com");
    await makeEmailLink("hash-staff", "staff@example.com");

    expect(await updateUser(ACTOR, reader.id, { role: "STAFF" })).toMatchObject({ role: "STAFF" });
    expect(await updateUser(ACTOR, staff.id, { role: "USER" })).toMatchObject({ role: "USER" });

    expect(await prisma.session.count({ where: { userId: reader.id } })).toBe(0);
    expect(await prisma.session.count({ where: { userId: staff.id } })).toBe(1);
    expect(await emailLinks()).toEqual(["magic-link:hash-staff"]);
  });

  it("refuses to demote or close the last active ADMIN", async () => {
    const only = await makeUser("only@example.com", "ADMIN");
    await makeUser("closed-admin@example.com", "ADMIN", false);

    await expect(updateUser(ACTOR, only.id, { role: "STAFF" })).rejects.toMatchObject({ code: "LAST_ADMIN", statusCode: 409 });
    await expect(updateUser(ACTOR, only.id, { isActive: false })).rejects.toMatchObject({ code: "LAST_ADMIN", statusCode: 409 });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: only.id } })).toMatchObject({ role: "ADMIN", isActive: true });
  });

  it("lets one of two ADMINs go", async () => {
    const first = await makeUser("first@example.com", "ADMIN");
    await makeUser("second@example.com", "ADMIN");
    expect(await updateUser(ACTOR, first.id, { role: "STAFF" })).toMatchObject({ role: "STAFF" });
    expect(await activeAdmins()).toBe(1);
  });

  it("lets only one of two changes at the same moment take an ADMIN away", async () => {
    const first = await makeUser("first@example.com", "ADMIN");
    const second = await makeUser("second@example.com", "ADMIN");

    const results = await Promise.allSettled([
      updateUser(ACTOR, first.id, { role: "STAFF" }),
      updateUser(ACTOR, second.id, { isActive: false }),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const refused = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(refused?.reason).toMatchObject({ code: "LAST_ADMIN", statusCode: 409 });
    expect(await activeAdmins()).toBe(1);
  });

  it("answers not found for an unknown id and for an id that is not a UUID", async () => {
    await expect(updateUser(ACTOR, "00000000-0000-4000-8000-00000000dead", { isActive: false })).rejects.toMatchObject({ statusCode: 404 });
    await expect(updateUser(ACTOR, "not-a-uuid", { isActive: false })).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("the database's own guard (the trigger)", () => {
  it("refuses an update or a delete outside the service that would leave no active ADMIN", async () => {
    const only = await makeUser("only@example.com", "ADMIN");

    const refused: unknown = await prisma.user.update({ where: { id: only.id }, data: { role: "STAFF" } }).catch((error: unknown) => error);
    // The app recognises the trigger by its SQLSTATE (handleApiError and runAdminSetChange rely on this).
    expect(sqlStateOf(refused)).toBe("UF001");
    await expect(prisma.user.update({ where: { id: only.id }, data: { isActive: false } })).rejects.toThrow();
    await expect(prisma.user.delete({ where: { id: only.id } })).rejects.toThrow();
    expect(await prisma.user.findUniqueOrThrow({ where: { id: only.id } })).toMatchObject({ role: "ADMIN", isActive: true });
  });

  it("lets a change through while another active ADMIN remains, and any change to other accounts", async () => {
    const first = await makeUser("first@example.com", "ADMIN");
    await makeUser("second@example.com", "ADMIN");
    const staff = await makeUser("staff@example.com", "STAFF");

    await prisma.user.delete({ where: { id: first.id } });
    await prisma.user.update({ where: { id: staff.id }, data: { isActive: false } });
    await prisma.user.delete({ where: { id: staff.id } });
    expect(await activeAdmins()).toBe(1);
  });

  it("lets only one of two deletes at the same moment remove an ADMIN", async () => {
    const first = await makeUser("first@example.com", "ADMIN");
    const second = await makeUser("second@example.com", "ADMIN");

    const results = await Promise.allSettled([
      prisma.user.delete({ where: { id: first.id } }),
      prisma.user.delete({ where: { id: second.id } }),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await activeAdmins()).toBe(1);
  });
});

describe("deleting your own account (better-auth's /delete-user)", () => {
  const PASSWORD = "a-long-password-1";

  async function adminCookie(email: string): Promise<string> {
    await createCredentialUser({ email, password: PASSWORD, role: "ADMIN" });
    return cookiesOf(await auth.handler(authRequest("/sign-in/email", { body: { email, password: PASSWORD } })));
  }

  it("lets only one of two ADMINs who delete their accounts at the same moment go; the other is told why", async () => {
    const [first, second] = [await adminCookie("first@example.com"), await adminCookie("second@example.com")];

    const answers = await Promise.all([
      auth.handler(authRequest("/delete-user", { body: {}, cookie: first })),
      auth.handler(authRequest("/delete-user", { body: {}, cookie: second })),
    ]);

    expect(answers.map((res) => res.status).sort()).toEqual([200, 409]);
    const refused = answers.find((res) => res.status === 409)!;
    expect(await refused.json()).toMatchObject({ code: "LAST_ADMIN" });
    expect(await prisma.user.count()).toBe(1);
    expect(await activeAdmins()).toBe(1);
  });
});
```

- [ ] **Step 6: Run it to see it fail**

First make sure `npm run test:e2e` is not running. Then run: `npm run test:db`
Expected: FAIL. `tests/db/users.db.test.ts` cannot import `addStaff`, `listUsers` and `updateUser` from `@/features/auth/server`.

- [ ] **Step 7: Write the migration**

Create `prisma/migrations/20261210000000_last_admin_guard/migration.sql`. Do not run `prisma migrate dev`: the schema file does not change, and this file is written by hand.

```sql
-- Spec 1 §5: the last active ADMIN can never be closed, demoted or deleted.
-- The application checks first, under the same lock, and answers a clear error (updateUser and
-- closeAdminBeforeDelete in features/auth/_internal/users.service.ts). These triggers are the guarantee for
-- every path outside the app (psql, scripts). The app reads SQLSTATE UF001 as 409 LAST_ADMIN.
--
-- 7203105 is the advisory lock the users service takes before it reads: one change to the set of active
-- ADMINs at a time. In READ COMMITTED the check below sees what committed while this session waited for the lock.

CREATE FUNCTION ufaq_keep_one_admin() RETURNS trigger AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(7203105);
  IF NOT EXISTS (SELECT 1 FROM "users" WHERE "role" = 'ADMIN' AND "is_active") THEN
    RAISE EXCEPTION 'LAST_ADMIN: the last active admin cannot be closed, demoted or deleted' USING ERRCODE = 'UF001';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "users_keep_one_admin_update"
  AFTER UPDATE OF "role", "is_active" ON "users"
  FOR EACH ROW
  WHEN (OLD."role" = 'ADMIN' AND OLD."is_active" AND NOT (NEW."role" = 'ADMIN' AND NEW."is_active"))
  EXECUTE FUNCTION ufaq_keep_one_admin();

CREATE TRIGGER "users_keep_one_admin_delete"
  AFTER DELETE ON "users"
  FOR EACH ROW
  WHEN (OLD."role" = 'ADMIN' AND OLD."is_active")
  EXECUTE FUNCTION ufaq_keep_one_admin();
```

- [ ] **Step 8: Change the existing tests the new rules touch**

In `tests/db/auth.db.test.ts`, the test `"signs in a credential account and refuses it once it is inactive"` closes the only ADMIN with a direct `prisma.user.update`, which the trigger now refuses. The test is about a closed account, not about ADMINs. In that test only, change

```ts
    const user = await createCredentialUser({ email: "admin@example.com", password: "a-long-password-1", role: "ADMIN" });
```

to

```ts
    const user = await createCredentialUser({ email: "admin@example.com", password: "a-long-password-1", role: "STAFF" });
```

In the same file, the test `"refuses to delete the last active ADMIN"` expects status 400. The refusal is now a conflict, like the one of `/api/v1/admin/users`: change `expect(res.status).toBe(400);` in that test to

```ts
    expect(res.status).toBe(409);
```

In `tests/db/admin-create.db.test.ts`, add this test inside `describe("createAdmin", …)`, before the test "refuses a password shorter than 12 characters and a bad email":

```ts
  it("signs a former USER out and voids their email links when it makes them an ADMIN", async () => {
    const reader = await prisma.user.create({ data: { email: "reader@example.com", name: "Reader", emailVerified: true } });
    await prisma.session.create({ data: { userId: reader.id, token: "reader-session", expiresAt: new Date(Date.now() + 3_600_000) } });
    await prisma.verification.create({
      data: {
        identifier: "magic-link:hash-1",
        value: JSON.stringify({ type: "magic-link", email: "reader@example.com" }),
        expiresAt: new Date(Date.now() + 900_000),
      },
    });

    await createAdmin({ email: "reader@example.com", password: "a-very-long-password" });

    expect(await prisma.session.count({ where: { userId: reader.id } })).toBe(0);
    expect(await prisma.verification.count()).toBe(0);
  });
```

- [ ] **Step 9: Write the types and the validation**

Create `src/features/auth/_internal/user-types.ts`:

```ts
import type { Role } from "./policies";

/** How a person can sign in: a linked Microsoft 365 account, or a password made by `npm run admin:create`. */
export type SignInMethod = "microsoft" | "password";

/** One row of /admin/users. */
export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  /** empty: a staff row that waits for its first Microsoft sign-in, or a USER who signs in with email links */
  signInMethods: SignInMethod[];
  createdAt: string;
}

/** At most USER_LIST_LIMIT rows, and how many match in all. */
export interface AdminUserList {
  users: AdminUser[];
  total: number;
}

export type UserRoleFilter = "staff" | "user" | "all";
```

Create `src/features/auth/_internal/users.validation.ts`:

```ts
import { z } from "zod";

/** The most rows one list answer carries (plan 1F decision 7): the page asks for a search beyond it. */
export const USER_LIST_LIMIT = 200;

export const userListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  role: z.enum(["staff", "user", "all"]).default("staff"),
});

const email = z.string().trim().toLowerCase().pipe(z.email().max(320));

/** Spec §5 step 1: an ADMIN adds an email and a staff role. */
export const addStaffInput = z.strictObject({
  email,
  name: z.string().trim().min(1).max(100).optional(),
  role: z.enum(["STAFF", "ADMIN"]),
});

export const updateUserInput = z
  .strictObject({
    role: z.enum(["USER", "STAFF", "ADMIN"]).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => value.role !== undefined || value.isActive !== undefined, { message: "nothing to update" });

export type UserListQuery = z.infer<typeof userListQuery>;
export type AddStaffInput = z.infer<typeof addStaffInput>;
export type UpdateUserInput = z.infer<typeof updateUserInput>;
```

- [ ] **Step 10: Write the failing unit tests for database errors and the retry**

In `src/shared/lib/utils/errors.test.ts`, change the import of the module under test to

```ts
import { errors, handleApiError, isWriteConflict, sqlStateOf } from "./errors";
```

and add at the end of the file:

```ts
/** The shape Prisma 7 with adapter-pg gives a PostgreSQL error it has no code of its own for (P2010). */
const rawFailure = (state: string, message: string) =>
  Object.assign(new Error(`Raw query failed. Code: \`${state}\`. Message: \`${message}\``), {
    name: "PrismaClientKnownRequestError",
    code: "P2010",
    meta: { driverAdapterError: { cause: { originalCode: state, originalMessage: message } } },
  });

describe("sqlStateOf", () => {
  it("reads the SQLSTATE the driver adapter kept", () => {
    expect(sqlStateOf(rawFailure("UF001", "LAST_ADMIN: the last active admin cannot be closed"))).toBe("UF001");
  });

  it("falls back to the code in the message", () => {
    const error = Object.assign(new Error("Raw query failed. Code: `40P01`. Message: `deadlock detected`"), { name: "PrismaClientUnknownRequestError" });
    expect(sqlStateOf(error)).toBe("40P01");
  });

  it("answers null for anything that is not a Prisma error", () => {
    expect(sqlStateOf(new Error("Code: `UF001`"))).toBeNull();
    expect(sqlStateOf(null)).toBeNull();
    expect(sqlStateOf("UF001")).toBeNull();
  });
});

describe("isWriteConflict", () => {
  it("knows Prisma's own code and PostgreSQL's deadlock and serialization states", () => {
    const p2034 = Object.assign(new Error("Transaction failed due to a write conflict or a deadlock."), {
      name: "PrismaClientKnownRequestError",
      code: "P2034",
    });
    expect(isWriteConflict(p2034)).toBe(true);
    expect(isWriteConflict(rawFailure("40P01", "deadlock detected"))).toBe(true);
    expect(isWriteConflict(rawFailure("40001", "could not serialize access"))).toBe(true);
    expect(isWriteConflict(rawFailure("UF001", "LAST_ADMIN"))).toBe(false);
    expect(isWriteConflict(new Error("deadlock detected"))).toBe(false);
  });
});

describe("handleApiError and the database's own refusals", () => {
  it("answers the last-admin trigger (UF001) as 409 LAST_ADMIN", async () => {
    const res = handleApiError(rawFailure("UF001", "LAST_ADMIN: the last active admin cannot be closed, demoted or deleted"));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("LAST_ADMIN");
  });

  it("answers a deadlock as 409 CONFLICT, not as a server fault", async () => {
    const res = handleApiError(rawFailure("40P01", "deadlock detected"));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("CONFLICT");
  });
});
```

Create `src/features/auth/_internal/admin-set.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { runAdminSetChange } from "./admin-set";

const prismaError = (state: string, code = "P2010") =>
  Object.assign(new Error(`Raw query failed. Code: \`${state}\`. Message: \`x\``), {
    name: "PrismaClientKnownRequestError",
    code,
    meta: { driverAdapterError: { cause: { originalCode: state } } },
  });

describe("runAdminSetChange", () => {
  it("answers what the change answers", async () => {
    expect(await runAdminSetChange(async () => "done")).toBe("done");
  });

  it("turns the trigger's refusal into 409 LAST_ADMIN", async () => {
    const run = vi.fn(async () => {
      throw prismaError("UF001");
    });
    await expect(runAdminSetChange(run)).rejects.toMatchObject({ code: "LAST_ADMIN", statusCode: 409 });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("runs the change once more after a deadlock", async () => {
    const run = vi.fn<() => Promise<string>>().mockRejectedValueOnce(prismaError("40P01", "P2034")).mockResolvedValueOnce("second try");
    expect(await runAdminSetChange(run)).toBe("second try");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("gives up after a second deadlock and lets the error through", async () => {
    const deadlock = prismaError("40P01", "P2034");
    const run = vi.fn<() => Promise<string>>().mockRejectedValue(deadlock);
    await expect(runAdminSetChange(run)).rejects.toBe(deadlock);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("does not repeat a change that failed for another reason", async () => {
    const run = vi.fn<() => Promise<string>>().mockRejectedValue(new Error("boom"));
    await expect(runAdminSetChange(run)).rejects.toThrow("boom");
    expect(run).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 11: Run them to see them fail**

Run: `npx vitest run src/shared/lib/utils/errors.test.ts src/features/auth/_internal/admin-set.test.ts`
Expected: FAIL. `sqlStateOf` and `isWriteConflict` are not exported, and `./admin-set` does not exist.

- [ ] **Step 12: Read the SQLSTATE, and write the lock, the retry and the link helper**

In `src/shared/lib/utils/errors.ts`, add above `export function handleApiError`:

```ts
type DatabaseErrorLike = {
  name?: unknown;
  code?: unknown;
  message?: unknown;
  meta?: { driverAdapterError?: { cause?: { originalCode?: unknown } } };
};

/**
 * The PostgreSQL SQLSTATE of a database error from Prisma, or null. adapter-pg keeps it as `originalCode`; for a state
 * Prisma has no code of its own for, the message carries it too ("Raw query failed. Code: `UF001`").
 */
export function sqlStateOf(error: unknown): string | null {
  if (error === null || typeof error !== "object") return null;
  const e = error as DatabaseErrorLike;
  if (!String(e.name).startsWith("PrismaClient")) return null;
  const original = e.meta?.driverAdapterError?.cause?.originalCode;
  if (typeof original === "string") return original;
  return /Code: `([0-9A-Z]{5})`/.exec(String(e.message))?.[1] ?? null;
}

/** A deadlock or a serialization failure: PostgreSQL rolled this transaction back so that another could finish. */
export function isWriteConflict(error: unknown): boolean {
  if (error === null || typeof error !== "object") return false;
  const e = error as DatabaseErrorLike;
  if (e.name === "PrismaClientKnownRequestError" && e.code === "P2034") return true;
  const state = sqlStateOf(error);
  return state === "40P01" || state === "40001";
}

/** SQLSTATE raised by the trigger `ufaq_keep_one_admin` (migration 20261210000000_last_admin_guard). */
const LAST_ADMIN_STATE = "UF001";
```

and in `handleApiError`, add directly above the line `logger.error("Unhandled API error", {`:

```ts
  // The database's own refusals. Shared code knows the SQLSTATE, not the feature that owns the rule.
  if (sqlStateOf(error) === LAST_ADMIN_STATE) {
    return fail("LAST_ADMIN", "ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อยหนึ่งคน", 409);
  }
  if (isWriteConflict(error)) {
    return fail("CONFLICT", "มีการแก้ไขข้อมูลเดียวกันพร้อมกัน กรุณาลองใหม่", 409);
  }

```

Create `src/features/auth/_internal/admin-set.ts`:

```ts
import type { Prisma } from "@/generated/prisma";
import { AppError, isWriteConflict, sqlStateOf } from "@/shared/lib/utils/errors";

/** Spec §5: the answer to a change that would leave no active ADMIN. */
export function lastAdminError(): AppError {
  return new AppError("LAST_ADMIN", "ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อยหนึ่งคน", 409);
}

/**
 * One change to the set of active ADMINs at a time. Every path of the app takes this lock before it touches a user
 * row; the database trigger `ufaq_keep_one_admin` takes the same lock (migration 20261210000000_last_admin_guard).
 * `$executeRaw`, not `$queryRaw`: the function returns `void`, a column type `$queryRaw` refuses to read.
 */
export async function lockAdminSet(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(7203105)`;
}

/**
 * Runs one transaction that may take an ADMIN away. A change made outside the app (psql, a script) locks its row
 * first and the advisory lock second, the other way round from the app, so the two can deadlock: PostgreSQL then
 * aborts one side, and when it is ours the change runs once more. The trigger's own refusal becomes 409 LAST_ADMIN.
 */
export async function runAdminSetChange<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      if (sqlStateOf(error) === "UF001") throw lastAdminError();
      if (attempt === 1 && isWriteConflict(error)) continue;
      throw error;
    }
  }
}
```

Create `src/features/auth/_internal/email-links.ts`:

```ts
import type { Prisma } from "@/generated/prisma";

/** The address a pending email sign-in link was requested for (better-auth's magic-link plugin stores `{ type, email }`). */
function emailOfLink(value: string): string | null {
  try {
    const parsed: unknown = JSON.parse(value);
    const email = parsed !== null && typeof parsed === "object" ? (parsed as { email?: unknown }).email : undefined;
    return typeof email === "string" ? email.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Delete the pending email sign-in links of one address (`email` in lower case). Called when an account is closed and
 * when an address becomes staff: spec §5 allows email links for USER only, a link is sent to any address that is not
 * staff yet, and opening one checks only that the account is open. Links live 15 minutes, so the rows read are few.
 */
export async function deleteEmailLinks(tx: Prisma.TransactionClient, email: string): Promise<void> {
  const pending = await tx.verification.findMany({
    where: { identifier: { startsWith: "magic-link:" } },
    select: { id: true, value: true },
  });
  const ids = pending.filter((row) => emailOfLink(row.value) === email).map((row) => row.id);
  if (ids.length > 0) await tx.verification.deleteMany({ where: { id: { in: ids } } });
}
```

- [ ] **Step 13: Run them to see them pass**

Run: `npx vitest run src/shared/lib/utils/errors.test.ts src/features/auth/_internal/admin-set.test.ts`
Expected: PASS.

- [ ] **Step 14: Write the service**

Create `src/features/auth/_internal/users.service.ts`:

```ts
import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { AppError, errors } from "@/shared/lib/utils/errors";
import { lastAdminError, lockAdminSet, runAdminSetChange } from "./admin-set";
import { deleteEmailLinks } from "./email-links";
import { leavesActiveAdmins, wouldRemoveLastAdmin } from "./policies";
import type { AdminUser, AdminUserList, SignInMethod } from "./user-types";
import { USER_LIST_LIMIT, type AddStaffInput, type UpdateUserInput, type UserListQuery } from "./users.validation";

const NOT_FOUND = "ไม่พบผู้ใช้";
const EXISTS = "อีเมลนี้เป็นเจ้าหน้าที่อยู่แล้ว";

const SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  isActive: true,
  createdAt: true,
  accounts: { select: { providerId: true } },
} satisfies Prisma.UserSelect;

type Row = Prisma.UserGetPayload<{ select: typeof SELECT }>;

function toAdminUser(row: Row): AdminUser {
  const providers = new Set(row.accounts.map((account) => account.providerId));
  const signInMethods: SignInMethod[] = [];
  if (providers.has("microsoft")) signInMethods.push("microsoft");
  if (providers.has("credential")) signInMethods.push("password");
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    isActive: row.isActive,
    signInMethods,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Staff by default (closed accounts included), ADMINs first, then by email. `q` matches part of the email or name. */
export async function listUsers(query: UserListQuery): Promise<AdminUserList> {
  const where: Prisma.UserWhereInput = {};
  if (query.role === "staff") where.role = { in: ["STAFF", "ADMIN"] };
  else if (query.role === "user") where.role = "USER";
  if (query.q) {
    where.OR = [{ email: { contains: query.q, mode: "insensitive" } }, { name: { contains: query.q, mode: "insensitive" } }];
  }
  const [rows, total] = await Promise.all([
    // The Role enum is declared USER, STAFF, ADMIN, so descending puts ADMINs first.
    prisma.user.findMany({ where, select: SELECT, orderBy: [{ role: "desc" }, { email: "asc" }], take: USER_LIST_LIMIT }),
    prisma.user.count({ where }),
  ]);
  return { users: rows.map(toAdminUser), total };
}

const isUniqueViolation = (error: unknown): boolean =>
  error !== null && typeof error === "object" && (error as { code?: unknown }).code === "P2002";

/**
 * Spec §5 step 1. An unknown address gets a row in advance: verified, because better-auth links a Microsoft account
 * only to a verified row (plan 1B decision 2), and without an account until the first Microsoft sign-in. An address
 * that is a USER is promoted and signed out: its sessions were made with email links, which staff may not use.
 * In both cases the pending email links of the address are deleted: a link requested before this moment would
 * otherwise still sign the new staff member in.
 */
export async function addStaff(actorId: string, input: AddStaffInput): Promise<{ user: AdminUser; created: boolean }> {
  let result: { user: AdminUser; created: boolean };
  try {
    result = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { email: input.email }, select: { id: true, role: true } });
      if (!existing) {
        const row = await tx.user.create({
          data: { email: input.email, name: input.name ?? input.email.split("@")[0], role: input.role, emailVerified: true },
          select: SELECT,
        });
        await deleteEmailLinks(tx, input.email);
        return { user: toAdminUser(row), created: true };
      }
      if (existing.role !== "USER") throw new AppError("USER_EXISTS", EXISTS, 409);
      await tx.session.deleteMany({ where: { userId: existing.id } });
      await deleteEmailLinks(tx, input.email);
      const row = await tx.user.update({
        where: { id: existing.id },
        data: { role: input.role, emailVerified: true, ...(input.name ? { name: input.name } : {}) },
        select: SELECT,
      });
      return { user: toAdminUser(row), created: false };
    });
  } catch (error) {
    // Two ADMINs added the same new address at the same moment.
    if (isUniqueViolation(error)) throw new AppError("USER_EXISTS", EXISTS, 409);
    throw error;
  }
  logger.info("staff added", { component: "users", actorId, targetId: result.user.id, role: result.user.role, created: result.created });
  return result;
}

/**
 * Change a role, or close or reopen an account (spec §5 step 3). The last active ADMIN is never closed or demoted.
 * Closing signs the person out and voids their pending email links (spec §4); account rows and content are kept.
 * A USER who becomes staff is signed out and loses their pending email links too (spec §5: email links are for USER).
 */
export async function updateUser(actorId: string, id: string, input: UpdateUserInput): Promise<AdminUser> {
  if (!z.uuid().safeParse(id).success) throw errors.notFound(NOT_FOUND);

  const user = await runAdminSetChange(() =>
    prisma.$transaction(async (tx) => {
      await lockAdminSet(tx);
      const target = await tx.user.findUnique({ where: { id }, select: { id: true, email: true, role: true, isActive: true } });
      if (!target) throw errors.notFound(NOT_FOUND);

      const next = { role: input.role ?? target.role, isActive: input.isActive ?? target.isActive };
      if (leavesActiveAdmins(target, next)) {
        const activeAdminCount = await tx.user.count({ where: { role: "ADMIN", isActive: true } });
        if (wouldRemoveLastAdmin({ ...target, activeAdminCount })) throw lastAdminError();
      }

      const row = await tx.user.update({ where: { id }, data: next, select: SELECT });
      const closed = target.isActive && !next.isActive;
      const becameStaff = target.role === "USER" && next.role !== "USER";
      if (closed || becameStaff) {
        await tx.session.deleteMany({ where: { userId: id } });
        await deleteEmailLinks(tx, target.email);
      }
      return toAdminUser(row);
    }),
  );

  logger.info("user changed", { component: "users", actorId, targetId: user.id, role: user.role, isActive: user.isActive });
  return user;
}

/**
 * For better-auth's `deleteUser.beforeDelete` (auth.ts). An active ADMIN who deletes their own account is first
 * closed here, under the same lock as every other change to the set of ADMINs, or refused with LAST_ADMIN when no
 * other active ADMIN would remain. better-auth then deletes a row that is no longer an active ADMIN, so its delete
 * cannot race another ADMIN's and never meets the database trigger. Any other account passes untouched.
 */
export async function closeAdminBeforeDelete(id: string): Promise<void> {
  await runAdminSetChange(() =>
    prisma.$transaction(async (tx) => {
      await lockAdminSet(tx);
      const target = await tx.user.findUnique({ where: { id }, select: { role: true, isActive: true } });
      if (!target || !(target.role === "ADMIN" && target.isActive)) return;
      const activeAdminCount = await tx.user.count({ where: { role: "ADMIN", isActive: true } });
      if (wouldRemoveLastAdmin({ ...target, activeAdminCount })) throw lastAdminError();
      await tx.user.update({ where: { id }, data: { isActive: false } });
    }),
  );
}
```

- [ ] **Step 15: Use the lock in account deletion, and drop sessions and links in `admin:create`**

In `src/features/auth/_internal/auth.ts`:

1. Change `import { mapMicrosoftProfile, wouldRemoveLastAdmin } from "./policies";` to `import { mapMicrosoftProfile } from "./policies";` and add these two imports:

```ts
import { AppError } from "@/shared/lib/utils/errors";
import { closeAdminBeforeDelete } from "./users.service";
```

2. Replace the whole `beforeDelete` function of `deleteUser` (the read, the count and the `throw`) with:

```ts
      // The check and the step that takes the ADMIN away are one transaction under the admin lock (users.service.ts):
      // two ADMINs who delete their accounts at the same moment cannot both pass.
      beforeDelete: async (user) => {
        try {
          await closeAdminBeforeDelete(user.id);
        } catch (error) {
          if (error instanceof AppError && error.code === "LAST_ADMIN") {
            throw new APIError("CONFLICT", { code: "LAST_ADMIN", message: "The last active admin cannot delete their account" });
          }
          throw error;
        }
      },
```

`src/features/auth/components/account-panel.tsx` reads `error.code === "LAST_ADMIN"` and needs no change.

In `src/features/auth/_internal/admin-create.ts`:

1. Add the import:

```ts
import { deleteEmailLinks } from "./email-links";
```

2. Change `select: { id: true }` of the `findUnique` that reads `existing` to `select: { id: true, role: true }`.

3. Add directly above the line `const account = await tx.account.findFirst(`:

```ts
    // Spec §5: email links are for USER only. A former USER loses the sessions made with them, and the address
    // loses its pending links, as when /admin/users makes someone staff.
    if (existing?.role === "USER") await tx.session.deleteMany({ where: { userId: user.id } });
    await deleteEmailLinks(tx, email);

```

- [ ] **Step 16: Export from the feature**

In `src/features/auth/server.ts`, replace the line

```ts
export { wouldRemoveLastAdmin, type Role } from "./_internal/policies";
```

with

```ts
export { leavesActiveAdmins, wouldRemoveLastAdmin, type Role } from "./_internal/policies";
export type { AdminUser, AdminUserList, SignInMethod, UserRoleFilter } from "./_internal/user-types";
export {
  addStaffInput,
  updateUserInput,
  userListQuery,
  USER_LIST_LIMIT,
  type AddStaffInput,
  type UpdateUserInput,
  type UserListQuery,
} from "./_internal/users.validation";
export { addStaff, listUsers, updateUser } from "./_internal/users.service";
```

- [ ] **Step 17: Apply the migration to the development database**

Run: `npm run db:migrate`
Expected: `1 migration found … Applying migration 20261210000000_last_admin_guard` and "All migrations have been successfully applied".

- [ ] **Step 18: Run the db tests**

First make sure `npm run test:e2e` is not running. Then run: `npm run test:db`
Expected: PASS, +19 tests in `tests/db/users.db.test.ts` and +1 in `tests/db/admin-create.db.test.ts`; every earlier db test still passes (the two changed tests in `auth.db.test.ts` included).

- [ ] **Step 19: Run the unit tests, type-check and lint**

Run: `npm run check`
Expected: PASS.

- [ ] **Step 20: Commit**

```bash
git add prisma/migrations/20261210000000_last_admin_guard src/features/auth src/shared/lib/utils/errors.ts src/shared/lib/utils/errors.test.ts tests/db/users.db.test.ts tests/db/auth.db.test.ts tests/db/admin-create.db.test.ts
git commit -m "feat(auth): users service with a last-admin guard that holds under concurrency

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: The users API

**Files:**
- Create: `src/app/api/v1/admin/users/route.ts`
- Create: `src/app/api/v1/admin/users/[id]/route.ts`
- Test: `tests/db/users-api.db.test.ts`

**Interfaces:**
- Consumes (from `@/features/auth/server`): `ADMIN_ROLES`, `requireRole`, `listUsers`, `addStaff`, `updateUser`, `userListQuery`, `addStaffInput`, `updateUserInput`; `cleanQuery` from `@/features/articles/server`; `readJson`, `assertSameOrigin`, `ok`, `handleApiError`.
- Produces:
  - `GET /api/v1/admin/users?role=staff|user|all&q=` → 200 `{ success: true, data: AdminUserList }`
  - `POST /api/v1/admin/users` body `{ email, name?, role: "STAFF" | "ADMIN" }` → 201 (row created) or 200 (a USER promoted) with `data: AdminUser`; 409 `USER_EXISTS`
  - `PATCH /api/v1/admin/users/[id]` body `{ role?, isActive? }` → 200 `data: AdminUser`; 409 `LAST_ADMIN`; 404 `NOT_FOUND`
  - Every handler: 401 without a session, 403 for USER and STAFF; 403 for another Origin on POST and PATCH; 422 `VALIDATION_ERROR`; 400 `BAD_REQUEST` for a body that is not JSON.

- [ ] **Step 1: Write the failing db test**

Create `tests/db/users-api.db.test.ts`:

```ts
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as meRoute } from "@/app/api/v1/admin/me/route";
import { GET as listRoute, POST as addRoute } from "@/app/api/v1/admin/users/route";
import { PATCH as patchRoute } from "@/app/api/v1/admin/users/[id]/route";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";

const PATH = "/api/v1/admin/users";

beforeEach(resetContent);

afterAll(async () => {
  await prisma.$disconnect();
});

const patch = (id: string, cookie: string | undefined, body: unknown) =>
  patchRoute(apiRequest("PATCH", `${PATH}/${id}`, { cookie, body }), ctx({ id }));

describe("access to /api/v1/admin/users", () => {
  it("answers 401 without a session, on every handler", async () => {
    expect((await listRoute(apiRequest("GET", PATH))).status).toBe(401);
    expect((await addRoute(apiRequest("POST", PATH, { body: { email: "a@example.com", role: "STAFF" } }))).status).toBe(401);
    expect((await patch(randomUUID(), undefined, { isActive: false })).status).toBe(401);
  });

  it("answers 403 to STAFF and to a USER, on every handler", async () => {
    for (const role of ["STAFF", "USER"] as const) {
      const { cookie } = await signedIn(role);
      expect((await listRoute(apiRequest("GET", PATH, { cookie }))).status).toBe(403);
      expect((await addRoute(apiRequest("POST", PATH, { cookie, body: { email: "a@example.com", role: "STAFF" } }))).status).toBe(403);
      expect((await patch(randomUUID(), cookie, { isActive: false })).status).toBe(403);
    }
    expect(await prisma.user.count({ where: { email: "a@example.com" } })).toBe(0);
  });

  it("refuses a change from another origin", async () => {
    const { cookie, userId } = await signedIn("ADMIN");
    const add = await addRoute(
      apiRequest("POST", PATH, { cookie, body: { email: "a@example.com", role: "STAFF" }, origin: "https://evil.example" }),
    );
    const change = await patchRoute(
      apiRequest("PATCH", `${PATH}/${userId}`, { cookie, body: { role: "STAFF" }, origin: null }),
      ctx({ id: userId }),
    );
    expect(add.status).toBe(403);
    expect(change.status).toBe(403);
    expect(await prisma.user.count()).toBe(1);
  });
});

describe("GET /api/v1/admin/users", () => {
  it("lists staff for an ADMIN, and filters with role and q", async () => {
    const { cookie } = await signedIn("ADMIN");
    await signedIn("STAFF");
    await signedIn("USER");

    const staff = await (await listRoute(apiRequest("GET", PATH, { cookie }))).json();
    expect(staff).toMatchObject({ success: true, data: { total: 2 } });
    expect(staff.data.users.map((user: { email: string }) => user.email)).toEqual(["admin@example.com", "staff@example.com"]);
    expect(staff.data.users[0]).toMatchObject({ role: "ADMIN", isActive: true, signInMethods: ["password"] });

    const found = await (await listRoute(apiRequest("GET", `${PATH}?role=all&q=USER%40`, { cookie }))).json();
    expect(found.data.users.map((user: { email: string }) => user.email)).toEqual(["user@example.com"]);
  });

  it("answers 422 to an unknown role filter", async () => {
    const { cookie } = await signedIn("ADMIN");
    expect((await listRoute(apiRequest("GET", `${PATH}?role=everyone`, { cookie }))).status).toBe(422);
  });
});

describe("POST /api/v1/admin/users", () => {
  it("creates a staff row in advance (201) and reads the email in any letter case", async () => {
    const { cookie } = await signedIn("ADMIN");
    const res = await addRoute(apiRequest("POST", PATH, { cookie, body: { email: " Somchai.S@Chula.ac.th ", role: "STAFF" } }));

    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ data: { email: "somchai.s@chula.ac.th", role: "STAFF", signInMethods: [] } });
    expect(await prisma.user.findUniqueOrThrow({ where: { email: "somchai.s@chula.ac.th" } })).toMatchObject({ emailVerified: true });
  });

  it("promotes a USER (200) and refuses an address that is already staff (409)", async () => {
    const { cookie } = await signedIn("ADMIN");
    await signedIn("USER");

    const promoted = await addRoute(apiRequest("POST", PATH, { cookie, body: { email: "user@example.com", role: "ADMIN" } }));
    expect(promoted.status).toBe(200);
    expect(await promoted.json()).toMatchObject({ data: { role: "ADMIN" } });

    const again = await addRoute(apiRequest("POST", PATH, { cookie, body: { email: "user@example.com", role: "STAFF" } }));
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ success: false, error: { code: "USER_EXISTS" } });
  });

  it("answers 422 to a bad email, the USER role and an unknown field, and 400 to a body that is not JSON", async () => {
    const { cookie } = await signedIn("ADMIN");
    const post = (body: unknown) => addRoute(apiRequest("POST", PATH, { cookie, body }));

    expect((await post({ email: "not-an-email", role: "STAFF" })).status).toBe(422);
    expect((await post({ email: "a@example.com", role: "USER" })).status).toBe(422);
    expect((await post({ email: "a@example.com", role: "STAFF", isActive: false })).status).toBe(422);
    expect((await addRoute(apiRequest("POST", PATH, { cookie, rawBody: "{nope" }))).status).toBe(400);
    expect(await prisma.user.count()).toBe(1);
  });
});

describe("PATCH /api/v1/admin/users/[id]", () => {
  it("changes a role", async () => {
    const { cookie } = await signedIn("ADMIN");
    const staff = await signedIn("STAFF");

    const res = await patch(staff.userId, cookie, { role: "ADMIN" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { id: staff.userId, role: "ADMIN", isActive: true } });
  });

  it("closes an account: the person is signed out at once and cannot sign in again", async () => {
    const { cookie } = await signedIn("ADMIN");
    const staff = await signedIn("STAFF");
    expect((await meRoute(apiRequest("GET", "/api/v1/admin/me", { cookie: staff.cookie }))).status).toBe(200);

    const res = await patch(staff.userId, cookie, { isActive: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { isActive: false } });
    expect((await meRoute(apiRequest("GET", "/api/v1/admin/me", { cookie: staff.cookie }))).status).toBe(401);
    expect(await prisma.session.count({ where: { userId: staff.userId } })).toBe(0);
  });

  it("refuses an ADMIN who would take away the last ADMIN: themselves", async () => {
    const { cookie, userId } = await signedIn("ADMIN");

    for (const body of [{ role: "STAFF" }, { isActive: false }]) {
      const res = await patch(userId, cookie, body);
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ success: false, error: { code: "LAST_ADMIN" } });
    }
    expect(await prisma.user.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({ role: "ADMIN", isActive: true });
  });

  it("lets an ADMIN lower their own role when another ADMIN remains", async () => {
    const { cookie, userId } = await signedIn("ADMIN");
    await prisma.user.create({ data: { email: "second@example.com", name: "Second", role: "ADMIN", emailVerified: true } });

    expect((await patch(userId, cookie, { role: "STAFF" })).status).toBe(200);
    expect((await listRoute(apiRequest("GET", PATH, { cookie }))).status).toBe(403);
  });

  it("answers 404 to an unknown id and to an id that is not a UUID, and 422 to an empty or unknown body", async () => {
    const { cookie, userId } = await signedIn("ADMIN");

    expect((await patch(randomUUID(), cookie, { isActive: false })).status).toBe(404);
    expect((await patch("not-a-uuid", cookie, { isActive: false })).status).toBe(404);
    expect((await patch(userId, cookie, {})).status).toBe(422);
    expect((await patch(userId, cookie, { email: "new@example.com" })).status).toBe(422);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

First make sure `npm run test:e2e` is not running. Then run: `npm run test:db`
Expected: FAIL. `@/app/api/v1/admin/users/route` does not exist.

- [ ] **Step 3: Write the two route files**

Create `src/app/api/v1/admin/users/route.ts`:

```ts
import { cleanQuery } from "@/features/articles/server";
import { addStaff, addStaffInput, ADMIN_ROLES, listUsers, requireRole, userListQuery } from "@/features/auth/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** The staff list for an ADMIN (spec §9). Filters: role (`staff`, the default, `user` or `all`) and q (part of an email or name). */
export async function GET(request: Request) {
  try {
    await requireRole(ADMIN_ROLES, request.headers);
    const query = userListQuery.parse(cleanQuery(new URL(request.url).searchParams));
    return ok(await listUsers(query));
  } catch (error) {
    return handleApiError(error);
  }
}

/** Add a staff member by email (spec §5 step 1): 201 for a new row, 200 when a USER was promoted. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const admin = await requireRole(ADMIN_ROLES, request.headers);
    const input = addStaffInput.parse(await readJson(request));
    const { user, created } = await addStaff(admin.id, input);
    return ok(user, { status: created ? 201 : 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
```

Create `src/app/api/v1/admin/users/[id]/route.ts`:

```ts
import { ADMIN_ROLES, requireRole, updateUser, updateUserInput } from "@/features/auth/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

/** Change a role, or close or reopen an account (spec §5 step 3). 409 LAST_ADMIN when it would leave no active ADMIN. */
export async function PATCH(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const admin = await requireRole(ADMIN_ROLES, request.headers);
    const { id } = await params;
    const input = updateUserInput.parse(await readJson(request));
    return ok(await updateUser(admin.id, id, input));
  } catch (error) {
    return handleApiError(error);
  }
}
```

- [ ] **Step 4: Run the db tests**

Run: `npm run test:db`
Expected: PASS, +13 tests in `tests/db/users-api.db.test.ts`.

- [ ] **Step 5: Run the unit tests, type-check and lint**

Run: `npm run check`
Expected: PASS. `tests/access-guards.test.ts` now also reads the two new route files and finds `requireRole(ADMIN_ROLES, request.headers)` after `assertSameOrigin` in each handler.

- [ ] **Step 6: Commit**

```bash
git add src/app/api/v1/admin/users tests/db/users-api.db.test.ts
git commit -m "feat(api): list, add and change users, for administrators only

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The `/admin/users` page and E2E

**Files:**
- Create: `src/features/auth/_internal/user-view.ts`, `src/features/auth/_internal/user-view.test.ts`
- Create: `src/features/auth/components/admin/user-manager.tsx`
- Modify: `src/features/auth/index.ts`
- Modify: `src/features/auth/_internal/admin-nav.ts`
- Create: `src/shared/lib/i18n/messages/users.ts`
- Modify: `src/shared/lib/i18n/messages.ts`, `src/shared/lib/i18n/messages/admin.ts`
- Create: `src/app/admin/(admin-only)/forbidden.tsx`
- Create: `src/app/admin/(admin-only)/users/page.tsx`
- Test: `e2e/users.spec.ts`

**Interfaces:**
- Consumes: `adminFetch`, `apiErrorCode` (`@/shared/lib/http/admin-fetch`); `AdminUser`, `AdminUserList`, `UserRoleFilter` (`user-types.ts`); `Role`; `requireAdminPage`, `listUsers`, `userListQuery` (`@/features/auth/server`); the API of Task 3; `signInAsAdmin`, `adminApi` (`e2e/staff.ts`).
- Produces:
  - `USERS_API = "/api/v1/admin/users"`, `userErrorKey(code: string): string`, `userListPath(filter: UserRoleFilter, q: string): string` in `user-view.ts`
  - `UserManager({ initial: AdminUserList; meId: string })`, exported from `@/features/auth`
  - Navigation entry `{ href: "/admin/users", key: "admin.nav.users", adminOnly: true }`
  - Message keys `users.*`, `admin.nav.users`, `admin.adminOnly.title`, `admin.adminOnly.body`, `admin.adminOnly.back`

- [ ] **Step 1: Write the failing E2E test**

Create `e2e/users.spec.ts`:

```ts
import { expect, test, type Page } from "@playwright/test";
import { adminApi, signInAsAdmin } from "./staff";

const USERS_API = "/api/v1/admin/users";

/**
 * Leaves the account as closed STAFF whatever the test reached, so a failed run never leaves an extra active ADMIN in
 * the E2E database (it keeps its rows between runs). Does nothing when the account was never made.
 */
async function retire(page: Page, email: string): Promise<void> {
  const response = await page.request.get(`${USERS_API}?role=all&q=${encodeURIComponent(email)}`);
  if (!response.ok()) return;
  const { data } = (await response.json()) as { data: { users: Array<{ id: string; email: string }> } };
  const user = data.users.find((candidate) => candidate.email === email);
  if (user) await adminApi(page, "patch", `${USERS_API}/${user.id}`, { role: "STAFF", isActive: false });
}

test("an admin adds a staff member, changes the role, and closes and reopens the account", async ({ page }) => {
  const email = `e2e-staff-${Date.now()}@example.com`;
  const row = page.getByTestId(`user-row-${email}`);
  const accept = () => page.once("dialog", (dialog) => void dialog.accept());

  await signInAsAdmin(page, "/admin/users");
  try {
    await expect(page.getByRole("heading", { level: 1, name: "ผู้ใช้" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "เมนูหลังบ้าน" }).getByRole("link", { name: "ผู้ใช้" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // A new address gets a row before the person has ever signed in.
    await page.getByLabel("อีเมล", { exact: true }).fill(email);
    await page.getByLabel("ชื่อที่แสดง (ไม่บังคับ)").fill("E2E Staff");
    await page.getByLabel("บทบาท", { exact: true }).selectOption("STAFF");
    await page.getByRole("button", { name: "เพิ่มเจ้าหน้าที่", exact: true }).click();
    await expect(page.getByTestId("users-notice")).toHaveText(`เพิ่ม ${email} แล้ว`);

    // Earlier runs left closed e2e rows behind, and the list shows 200 at most: search for the new one before reading it.
    await page.getByLabel("คำค้น").fill(email);
    await page.getByRole("button", { name: "ค้นหา", exact: true }).click();
    await expect(page.locator('[data-testid^="user-row-"]')).toHaveCount(1);
    await expect(row).toContainText("E2E Staff");
    await expect(row).toContainText("ยังไม่ได้เชื่อม Microsoft 365");
    await expect(row.getByText("ใช้งาน", { exact: true })).toBeVisible();

    // The same address again is refused.
    await page.getByLabel("อีเมล", { exact: true }).fill(email);
    await page.getByRole("button", { name: "เพิ่มเจ้าหน้าที่", exact: true }).click();
    await expect(page.getByTestId("users-problem")).toHaveText("อีเมลนี้เป็นเจ้าหน้าที่อยู่แล้ว");

    accept();
    await row.getByLabel(`บทบาทของ ${email}`).selectOption("ADMIN");
    await expect(row.getByLabel(`บทบาทของ ${email}`)).toHaveValue("ADMIN");

    accept();
    await row.getByRole("button", { name: `ปิดบัญชี ${email}` }).click();
    await expect(row.getByText("ปิดการใช้งาน", { exact: true })).toBeVisible();

    await row.getByRole("button", { name: `เปิดบัญชี ${email}` }).click();
    await expect(row.getByText("ใช้งาน", { exact: true })).toBeVisible();
  } finally {
    await retire(page, email);
  }
});
```

- [ ] **Step 2: Run it to see it fail**

First make sure `npm run test:db` is not running. Then run: `npm run test:e2e -- users.spec.ts`
Expected: FAIL. `/admin/users` answers 404, so the heading "ผู้ใช้" is never found.

- [ ] **Step 3: Write the failing unit test for the view helpers**

Create `src/features/auth/_internal/user-view.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { UI_MESSAGES } from "@/shared/lib/i18n/messages";
import { userErrorKey, userListPath } from "./user-view";

describe("userErrorKey", () => {
  it("maps the API's codes to messages that exist", () => {
    const codes = ["LAST_ADMIN", "USER_EXISTS", "VALIDATION_ERROR", "NOT_FOUND", "UNAUTHORIZED", "FORBIDDEN", "NETWORK", "SOMETHING_ELSE"];
    for (const code of codes) expect(UI_MESSAGES[userErrorKey(code)], code).toBeDefined();
    expect(userErrorKey("LAST_ADMIN")).toBe("users.error.lastAdmin");
    expect(userErrorKey("USER_EXISTS")).toBe("users.error.exists");
    expect(userErrorKey("SOMETHING_ELSE")).toBe("users.error.generic");
  });
});

describe("userListPath", () => {
  it("carries the role filter, and the search text only when there is one", () => {
    expect(userListPath("staff", "")).toBe("/api/v1/admin/users?role=staff");
    expect(userListPath("all", "  ")).toBe("/api/v1/admin/users?role=all");
    expect(userListPath("user", " somchai@chula ")).toBe("/api/v1/admin/users?role=user&q=somchai%40chula");
  });
});
```

- [ ] **Step 4: Run it to see it fail**

Run: `npx vitest run src/features/auth/_internal/user-view.test.ts`
Expected: FAIL. The module does not exist.

- [ ] **Step 5: Write the view helpers**

Create `src/features/auth/_internal/user-view.ts`:

```ts
import type { UserRoleFilter } from "./user-types";

export const USERS_API = "/api/v1/admin/users";

const ERROR_KEYS: Record<string, string> = {
  LAST_ADMIN: "users.error.lastAdmin",
  USER_EXISTS: "users.error.exists",
  VALIDATION_ERROR: "users.error.validation",
  NOT_FOUND: "users.error.notFound",
  UNAUTHORIZED: "users.error.forbidden",
  FORBIDDEN: "users.error.forbidden",
  NETWORK: "users.error.network",
};

/** The message key to show for a failed call to the users API. */
export function userErrorKey(code: string): string {
  return ERROR_KEYS[code] ?? "users.error.generic";
}

/** The list request for one filter and search text. */
export function userListPath(filter: UserRoleFilter, q: string): string {
  const params = new URLSearchParams({ role: filter });
  if (q.trim()) params.set("q", q.trim());
  return `${USERS_API}?${params.toString()}`;
}
```

- [ ] **Step 6: Add the messages**

Create `src/shared/lib/i18n/messages/users.ts`:

```ts
import type { Message } from "../messages";

/** /admin/users: the staff list (ADMIN only). Role names are the `account.role.*` keys. */
export const MESSAGES: Record<string, Message> = {
  "users.title": { th: "ผู้ใช้", en: "Users" },
  "users.sub": {
    th: "เพิ่มเจ้าหน้าที่ เปลี่ยนบทบาท และปิดบัญชี",
    en: "Add staff, change roles and close accounts.",
  },
  "users.add.title": { th: "เพิ่มเจ้าหน้าที่", en: "Add a staff member" },
  "users.add.hint": {
    th: "เจ้าหน้าที่เข้าสู่ระบบด้วย Microsoft 365 ของอีเมลนี้ ระบบจะผูกบัญชีให้เมื่อเข้าสู่ระบบครั้งแรก",
    en: "Staff sign in with the Microsoft 365 account of this email. The account is linked at the first sign-in.",
  },
  "users.add.submit": { th: "เพิ่มเจ้าหน้าที่", en: "Add staff member" },
  "users.added": { th: "เพิ่ม {email} แล้ว", en: "{email} was added." },
  "users.field.email": { th: "อีเมล", en: "Email" },
  "users.field.name": { th: "ชื่อที่แสดง (ไม่บังคับ)", en: "Display name (optional)" },
  "users.field.role": { th: "บทบาท", en: "Role" },
  "users.filter.label": { th: "กรองรายชื่อ", en: "Filter the list" },
  "users.filter.role": { th: "แสดง", en: "Show" },
  "users.filter.staff": { th: "เจ้าหน้าที่", en: "Staff" },
  "users.filter.user": { th: "ผู้ใช้ทั่วไป", en: "Users" },
  "users.filter.all": { th: "ทั้งหมด", en: "Everyone" },
  "users.filter.q": { th: "คำค้น", en: "Search text" },
  "users.filter.qPlaceholder": { th: "อีเมลหรือชื่อ", en: "Email or name" },
  "users.filter.apply": { th: "ค้นหา", en: "Search" },
  "users.col.user": { th: "ผู้ใช้", en: "User" },
  "users.col.role": { th: "บทบาท", en: "Role" },
  "users.col.status": { th: "สถานะ", en: "Status" },
  "users.col.signIn": { th: "การเข้าสู่ระบบ", en: "Sign-in" },
  "users.col.actions": { th: "การจัดการ", en: "Actions" },
  "users.you": { th: "(คุณ)", en: "(you)" },
  "users.roleOf": { th: "บทบาทของ {email}", en: "Role of {email}" },
  "users.status.active": { th: "ใช้งาน", en: "Active" },
  "users.status.closed": { th: "ปิดการใช้งาน", en: "Closed" },
  "users.signIn.microsoft": { th: "Microsoft 365", en: "Microsoft 365" },
  "users.signIn.password": { th: "รหัสผ่าน", en: "Password" },
  "users.signIn.notLinked": { th: "ยังไม่ได้เชื่อม Microsoft 365", en: "Microsoft 365 not linked yet" },
  "users.signIn.emailLink": { th: "ลิงก์ทางอีเมล", en: "Email link" },
  "users.action.close": { th: "ปิดบัญชี", en: "Close account" },
  "users.action.open": { th: "เปิดบัญชี", en: "Reopen account" },
  "users.action.of": { th: "{action} {email}", en: "{action}: {email}" },
  "users.empty": { th: "ไม่พบผู้ใช้", en: "No users found" },
  "users.more": {
    th: "แสดง {shown} จาก {total} รายการ กรุณาค้นหาเพื่อจำกัดผล",
    en: "Showing {shown} of {total}. Search to narrow the list.",
  },
  "users.confirm.role": { th: "เปลี่ยนบทบาทของ {email} เป็น “{role}” ใช่หรือไม่", en: "Change the role of {email} to “{role}”?" },
  "users.confirm.close": {
    th: "ปิดบัญชี {email} ใช่หรือไม่ ผู้ใช้จะถูกออกจากระบบทันที",
    en: "Close the account {email}? The person is signed out at once.",
  },
  "users.confirm.selfRole": {
    th: "คุณกำลังลดบทบาทของตัวเอง และจะเข้าหน้านี้ไม่ได้อีก ดำเนินการต่อหรือไม่",
    en: "You are lowering your own role and will lose this page. Continue?",
  },
  "users.confirm.selfClose": {
    th: "คุณกำลังปิดบัญชีของตัวเอง และจะถูกออกจากระบบทันที ดำเนินการต่อหรือไม่",
    en: "You are closing your own account and will be signed out at once. Continue?",
  },
  "users.error.lastAdmin": {
    th: "ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อยหนึ่งคน กรุณาเพิ่มผู้ดูแลระบบคนอื่นก่อน",
    en: "There must be at least one active administrator. Add another administrator first.",
  },
  "users.error.exists": { th: "อีเมลนี้เป็นเจ้าหน้าที่อยู่แล้ว", en: "This email is already a staff member." },
  "users.error.validation": { th: "ข้อมูลไม่ถูกต้อง กรุณาตรวจอีเมลและชื่อ", en: "Please check the email and the name." },
  "users.error.notFound": { th: "ไม่พบผู้ใช้นี้ กรุณาโหลดหน้าใหม่", en: "This user no longer exists. Please reload the page." },
  "users.error.forbidden": {
    th: "คุณไม่มีสิทธิ์ทำรายการนี้ กรุณาเข้าสู่ระบบใหม่",
    en: "You are not allowed to do this. Please sign in again.",
  },
  "users.error.network": { th: "เชื่อมต่อไม่ได้ กรุณาลองใหม่", en: "Could not connect. Please try again." },
  "users.error.generic": { th: "ทำรายการไม่สำเร็จ กรุณาลองใหม่", en: "That did not work. Please try again." },
};
```

In `src/shared/lib/i18n/messages.ts`, add the import below the `search` import:

```ts
import { MESSAGES as users } from "./messages/users";
```

and add `...users,` as the last entry of `UI_MESSAGES`, after `...search,`.

In `src/shared/lib/i18n/messages/admin.ts`, add after the `"admin.nav.articles"` line:

```ts
  "admin.nav.users": { th: "ผู้ใช้", en: "Users" },
```

and add before the closing `};`:

```ts
  "admin.adminOnly.title": { th: "หน้านี้สำหรับผู้ดูแลระบบเท่านั้น", en: "This page is for administrators only" },
  "admin.adminOnly.body": {
    th: "การจัดการผู้ใช้และค่าตั้งของระบบทำได้เฉพาะผู้ดูแลระบบ ถ้าคุณต้องใช้หน้านี้ กรุณาติดต่อผู้ดูแลระบบ",
    en: "Only administrators manage users and settings. If you need this page, ask an administrator.",
  },
  "admin.adminOnly.back": { th: "กลับหน้าแรกของหลังบ้าน", en: "Back to the admin home" },
```

- [ ] **Step 7: Run the unit tests**

Run: `npx vitest run src/features/auth/_internal/user-view.test.ts src/shared/lib/i18n/messages.test.ts`
Expected: PASS.

- [ ] **Step 8: Write the component**

Create `src/features/auth/components/admin/user-manager.tsx`:

```tsx
"use client";

import { useId, useState, type FormEvent } from "react";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import { adminFetch, apiErrorCode } from "@/shared/lib/http/admin-fetch";
import { useT } from "@/shared/lib/i18n/client";
import type { Role } from "../../_internal/policies";
import type { AdminUser, AdminUserList, UserRoleFilter } from "../../_internal/user-types";
import { USERS_API, userErrorKey, userListPath } from "../../_internal/user-view";

const ROLES: readonly Role[] = ["USER", "STAFF", "ADMIN"];
const FILTERS: readonly UserRoleFilter[] = ["staff", "user", "all"];

type View = { filter: UserRoleFilter; q: string };
type Change = { role?: Role; isActive?: boolean };

/** The whole /admin/users page below its heading: the form that adds a staff member, the filter and the table. */
export function UserManager({ initial, meId }: { initial: AdminUserList; meId: string }) {
  const t = useT();
  const emailId = useId();
  const nameId = useId();
  const roleId = useId();
  const filterId = useId();
  const qId = useId();

  const [list, setList] = useState(initial);
  const [filter, setFilter] = useState<UserRoleFilter>("staff");
  const [q, setQ] = useState("");
  /** the filter and search text of the rows on screen (the fields above may have been edited since) */
  const [shown, setShown] = useState<View>({ filter: "staff", q: "" });
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<"STAFF" | "ADMIN">("STAFF");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  /** Runs one call, then reads the list again. Returns whether it worked. */
  const run = async (action: () => Promise<unknown>, view: View = shown): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      await action();
      setList(await adminFetch<AdminUserList>("GET", userListPath(view.filter, view.q)));
      return true;
    } catch (error) {
      setProblem(userErrorKey(apiErrorCode(error)));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const added = email.trim();
    const typedName = name.trim();
    const worked = await run(() => adminFetch("POST", USERS_API, { email: added, role, ...(typedName ? { name: typedName } : {}) }));
    if (!worked) return;
    setNotice(t("users.added", { email: added.toLowerCase() }));
    setEmail("");
    setName("");
    setRole("STAFF");
  };

  const search = async (event: FormEvent) => {
    event.preventDefault();
    const view: View = { filter, q };
    if (await run(async () => undefined, view)) setShown(view);
  };

  const change = async (user: AdminUser, patch: Change, question: string | null) => {
    if (question && !window.confirm(question)) return;
    const path = `${USERS_API}/${user.id}`;
    const losesAdmin = user.id === meId && ((patch.role !== undefined && patch.role !== "ADMIN") || patch.isActive === false);
    if (!losesAdmin) {
      await run(() => adminFetch("PATCH", path, patch));
      return;
    }
    // The ADMIN took their own access away: the list would now answer 403, so leave the page instead of reading it.
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      await adminFetch("PATCH", path, patch);
      window.location.assign("/admin");
    } catch (error) {
      setProblem(userErrorKey(apiErrorCode(error)));
      setBusy(false);
    }
  };

  const roleQuestion = (user: AdminUser, next: Role) =>
    user.id === meId && next !== "ADMIN"
      ? t("users.confirm.selfRole")
      : t("users.confirm.role", { email: user.email, role: t(`account.role.${next}`) });

  const closeQuestion = (user: AdminUser) => (user.id === meId ? t("users.confirm.selfClose") : t("users.confirm.close", { email: user.email }));

  const signInLabel = (user: AdminUser) =>
    user.signInMethods.length > 0
      ? user.signInMethods.map((method) => t(`users.signIn.${method}`)).join(" · ")
      : t(user.role === "USER" ? "users.signIn.emailLink" : "users.signIn.notLinked");

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={(event) => void add(event)} className="flex flex-col gap-4 rounded-[16px] bg-surface px-6 py-6">
        <div>
          <h2 className="text-[18px] font-bold">{t("users.add.title")}</h2>
          <p className="text-[14px] text-ink-2">{t("users.add.hint")}</p>
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor={emailId}>{t("users.field.email")}</label>
            <input
              id={emailId}
              type="email"
              required
              maxLength={320}
              autoComplete="off"
              className="input"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={nameId}>{t("users.field.name")}</label>
            <input id={nameId} maxLength={100} autoComplete="off" className="input" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor={roleId}>{t("users.field.role")}</label>
            <select id={roleId} className="select" value={role} onChange={(event) => setRole(event.target.value as "STAFF" | "ADMIN")}>
              <option value="STAFF">{t("account.role.STAFF")}</option>
              <option value="ADMIN">{t("account.role.ADMIN")}</option>
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy} className={BTN_PRIMARY}>
            {t("users.add.submit")}
          </button>
          {notice ? (
            <span role="status" className="text-[14px] text-ink-2" data-testid="users-notice">
              {notice}
            </span>
          ) : null}
        </div>
      </form>

      {problem ? (
        <p role="alert" className="text-[14px] font-semibold text-[var(--tone-red-ink)]" data-testid="users-problem">
          {t(problem)}
        </p>
      ) : null}

      <form onSubmit={(event) => void search(event)} aria-label={t("users.filter.label")} className="dt-tools">
        <div className="field">
          <label htmlFor={filterId}>{t("users.filter.role")}</label>
          <select id={filterId} className="select" value={filter} onChange={(event) => setFilter(event.target.value as UserRoleFilter)}>
            {FILTERS.map((option) => (
              <option key={option} value={option}>
                {t(`users.filter.${option}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={qId}>{t("users.filter.q")}</label>
          <input
            id={qId}
            type="search"
            maxLength={100}
            className="input"
            placeholder={t("users.filter.qPlaceholder")}
            value={q}
            onChange={(event) => setQ(event.target.value)}
          />
        </div>
        <button type="submit" disabled={busy} className={`btn-sm self-end ${FOCUS_RING}`}>
          {t("users.filter.apply")}
        </button>
      </form>

      <div className="dt-wrap">
        <div className="scroll">
          <table className="dt">
            <thead>
              <tr>
                <th scope="col">{t("users.col.user")}</th>
                <th scope="col">{t("users.col.role")}</th>
                <th scope="col">{t("users.col.status")}</th>
                <th scope="col">{t("users.col.signIn")}</th>
                <th scope="col">{t("users.col.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {list.users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="muted">
                    {t("users.empty")}
                  </td>
                </tr>
              ) : null}
              {list.users.map((user) => (
                <tr key={user.id} data-testid={`user-row-${user.email}`}>
                  <td>
                    <span className="font-semibold">{user.name}</span>
                    {user.id === meId ? <span className="muted"> {t("users.you")}</span> : null}
                    <br />
                    <span className="muted break-all">{user.email}</span>
                  </td>
                  <td>
                    <select
                      className="select"
                      aria-label={t("users.roleOf", { email: user.email })}
                      value={user.role}
                      disabled={busy}
                      onChange={(event) => {
                        const next = event.target.value as Role;
                        void change(user, { role: next }, roleQuestion(user, next));
                      }}
                    >
                      {ROLES.map((option) => (
                        <option key={option} value={option}>
                          {t(`account.role.${option}`)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <span className={`st ${user.isActive ? "ok" : "off"}`}>{t(user.isActive ? "users.status.active" : "users.status.closed")}</span>
                  </td>
                  <td className="muted">{signInLabel(user)}</td>
                  <td className="acts nowrap">
                    {user.isActive ? (
                      <button
                        type="button"
                        className={`btn-sm btn-danger ${FOCUS_RING}`}
                        aria-label={t("users.action.of", { action: t("users.action.close"), email: user.email })}
                        disabled={busy}
                        onClick={() => void change(user, { isActive: false }, closeQuestion(user))}
                      >
                        {t("users.action.close")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={`btn-sm ${FOCUS_RING}`}
                        aria-label={t("users.action.of", { action: t("users.action.open"), email: user.email })}
                        disabled={busy}
                        onClick={() => void change(user, { isActive: true }, null)}
                      >
                        {t("users.action.open")}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {list.total > list.users.length ? (
        <p className="text-[14px] text-ink-2" data-testid="users-more">
          {t("users.more", { shown: list.users.length, total: list.total })}
        </p>
      ) : null}
    </div>
  );
}
```

In `src/features/auth/index.ts`, add at the end:

```ts
export { UserManager } from "./components/admin/user-manager";
export type { AdminUser, AdminUserList } from "./_internal/user-types";
```

- [ ] **Step 9: Write the page, the "administrators only" view and the navigation entry**

Read `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route-groups.md` and `forbidden.md` first: `(admin-only)` is a route group, so the page below is served at `/admin/users`, and the `forbidden.tsx` in the group is the one `requireAdminPage` shows.

Create `src/app/admin/(admin-only)/forbidden.tsx`:

```tsx
import Link from "next/link";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { translate } from "@/shared/lib/i18n/translate";

/** Rendered with HTTP 403 when requireAdminPage() meets a signed-in person who is not an ADMIN (spec §5). */
export default async function AdminOnlyForbidden() {
  const locale = await getCookieLocale();
  return (
    <section className="mx-auto flex max-w-xl flex-col gap-3 px-6 py-16" data-testid="admin-only-forbidden">
      <h1 className="text-[24px] font-bold">{translate(locale, "admin.adminOnly.title")}</h1>
      <p className="text-ink-2">{translate(locale, "admin.adminOnly.body")}</p>
      <Link href="/admin" className="self-start font-semibold text-brand-ink hover:underline">
        {translate(locale, "admin.adminOnly.back")}
      </Link>
    </section>
  );
}
```

Create `src/app/admin/(admin-only)/users/page.tsx`:

```tsx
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
```

In `src/features/auth/_internal/admin-nav.ts`, add to `ADMIN_NAV` after the categories entry:

```ts
  { href: "/admin/users", key: "admin.nav.users", adminOnly: true },
```

- [ ] **Step 10: Run the unit tests, type-check and lint**

Run: `npm run check`
Expected: PASS. `tests/access-guards.test.ts` finds `await requireAdminPage(` in the new page.

- [ ] **Step 11: Run the E2E test**

First make sure `npm run test:db` is not running. Then run: `npm run test:e2e`
Expected: PASS, the earlier tests + 1 in `users.spec.ts`.

- [ ] **Step 12: Build**

Run: `NEXT_DIST_DIR=.next-e2e npx next build`
Expected: the build succeeds, and `/admin/users` and `/api/v1/admin/users` are listed as dynamic (ƒ).

Then run: `rm -rf .next-e2e`
The E2E dev server uses the same folder, and a production build left in it makes E2E reload in a loop.

- [ ] **Step 13: Commit**

```bash
git add src/features/auth src/shared/lib/i18n "src/app/admin/(admin-only)" e2e/users.spec.ts
git commit -m "feat(admin): manage staff in /admin/users

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The settings feature and its API

**Files:**
- Create: `src/features/settings/_internal/settings.ts`, `src/features/settings/_internal/settings.test.ts`
- Create: `src/features/settings/_internal/validation.ts`
- Create: `src/features/settings/_internal/settings.service.ts`, `src/features/settings/_internal/settings.service.test.ts`
- Create: `src/features/settings/server.ts`, `src/features/settings/index.ts`
- Create: `src/app/api/v1/admin/settings/route.ts`
- Modify: `tests/db/content-helpers.ts` (`"PUT"` in `apiRequest`)
- Test: `tests/db/settings.db.test.ts`

**Interfaces:**
- Consumes: the `Setting` model (`key` unique, `value` JSONB); `sanitizeHtml` from `@/features/articles/draft`; `stripHtml` from `@/shared/lib/utils/text`; `translate`; `ADMIN_ROLES`, `requireRole`.
- Produces (from `@/features/settings/server` unless said otherwise):
  - `interface SiteSettings { siteName: Record<Locale, string>; contactEmail: string | null; privacyPolicy: Record<Locale, string> }` (also from `@/features/settings`)
  - `SETTING_KEYS = ["siteName", "contactEmail", "privacyPolicy"] as const`
  - `fromRows(rows: ReadonlyArray<{ key: string; value: unknown }>): SiteSettings`
  - `siteNameOf(settings: SiteSettings, locale: Locale): string`
  - `policyFor(settings: SiteSettings, locale: Locale): { html: string; contentLocale: Locale } | null`
  - `settingsInput` (zod; output `{ siteName: { th, en }; contactEmail: string; privacyPolicy: { th, en } }`, `contactEmail` is `""` or an email)
  - `readSettings(): Promise<SiteSettings>` (throws when the read fails)
  - `getSettings(): Promise<SiteSettings>` (never throws; one read per request)
  - `saveSettings(input: SettingsInput): Promise<SiteSettings>`: throws `AppError("POLICY_TH_REQUIRED", …, 422)`
  - `preparePolicy(settings: SiteSettings, locale: Locale): { html: string; contentLocale: Locale } | null` (the HTML sanitized again)
  - `GET /api/v1/admin/settings` → 200 `data: SiteSettings`; `PUT /api/v1/admin/settings` with the `settingsInput` body → 200 `data: SiteSettings`. ADMIN only.

- [ ] **Step 1: Write the failing unit test for the pure rules**

Create `src/features/settings/_internal/settings.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { policyFor, siteNameOf, type SiteSettings } from "./settings";
import { fromRows, settingsInput } from "./validation";

const EMPTY: SiteSettings = { siteName: { th: "", en: "" }, contactEmail: null, privacyPolicy: { th: "", en: "" } };

describe("fromRows", () => {
  it("answers the defaults for no rows", () => {
    expect(fromRows([])).toEqual(EMPTY);
  });

  it("reads the three keys", () => {
    const rows = [
      { key: "siteName", value: { th: "ศูนย์ช่วยเหลือ", en: "Help Center" } },
      { key: "contactEmail", value: "help@chula.ac.th" },
      { key: "privacyPolicy", value: { th: "<p>นโยบาย</p>", en: "" } },
      { key: "somethingElse", value: 1 },
    ];
    expect(fromRows(rows)).toEqual({
      siteName: { th: "ศูนย์ช่วยเหลือ", en: "Help Center" },
      contactEmail: "help@chula.ac.th",
      privacyPolicy: { th: "<p>นโยบาย</p>", en: "" },
    });
  });

  it("counts a value of the wrong shape as empty, key by key", () => {
    const rows = [
      { key: "siteName", value: "just a string" },
      { key: "contactEmail", value: "" },
      { key: "privacyPolicy", value: { th: "<p>นโยบาย</p>" } },
    ];
    expect(fromRows(rows)).toEqual(EMPTY);
    expect(fromRows([{ key: "contactEmail", value: "not an email" }]).contactEmail).toBeNull();
    expect(fromRows([{ key: "contactEmail", value: null }]).contactEmail).toBeNull();
  });
});

describe("siteNameOf", () => {
  it("uses the name an ADMIN set for the language", () => {
    const settings = { ...EMPTY, siteName: { th: "ศูนย์ช่วยเหลือนิสิต", en: "Student Help" } };
    expect(siteNameOf(settings, "th")).toBe("ศูนย์ช่วยเหลือนิสิต");
    expect(siteNameOf(settings, "en")).toBe("Student Help");
  });

  it("falls back to the built-in name of that language when the setting is empty or blank", () => {
    expect(siteNameOf(EMPTY, "th")).toBe("ศูนย์ช่วยเหลือ U-FAQ");
    expect(siteNameOf({ ...EMPTY, siteName: { th: "ศูนย์ช่วยเหลือนิสิต", en: "  " } }, "en")).toBe("U-FAQ Help Center");
  });
});

describe("policyFor", () => {
  it("answers the text of the language", () => {
    const settings = { ...EMPTY, privacyPolicy: { th: "<p>ไทย</p>", en: "<p>English</p>" } };
    expect(policyFor(settings, "th")).toEqual({ html: "<p>ไทย</p>", contentLocale: "th" });
    expect(policyFor(settings, "en")).toEqual({ html: "<p>English</p>", contentLocale: "en" });
  });

  it("answers the Thai text for English when there is no English, and nothing when there is no policy", () => {
    expect(policyFor({ ...EMPTY, privacyPolicy: { th: "<p>ไทย</p>", en: "" } }, "en")).toEqual({ html: "<p>ไทย</p>", contentLocale: "th" });
    expect(policyFor(EMPTY, "th")).toBeNull();
    expect(policyFor(EMPTY, "en")).toBeNull();
  });
});

describe("settingsInput", () => {
  const valid = { siteName: { th: " ศูนย์ ", en: "" }, contactEmail: " help@chula.ac.th ", privacyPolicy: { th: "<p>ก</p>", en: "" } };

  it("trims the names and the email, and accepts an empty email", () => {
    expect(settingsInput.parse(valid)).toEqual({
      siteName: { th: "ศูนย์", en: "" },
      contactEmail: "help@chula.ac.th",
      privacyPolicy: { th: "<p>ก</p>", en: "" },
    });
    expect(settingsInput.parse({ ...valid, contactEmail: "" }).contactEmail).toBe("");
  });

  it("refuses a bad email, a name over 100 characters, a missing key and an unknown key", () => {
    expect(settingsInput.safeParse({ ...valid, contactEmail: "nope" }).success).toBe(false);
    expect(settingsInput.safeParse({ ...valid, siteName: { th: "ก".repeat(101), en: "" } }).success).toBe(false);
    expect(settingsInput.safeParse({ siteName: valid.siteName, contactEmail: "" }).success).toBe(false);
    expect(settingsInput.safeParse({ ...valid, theme: "dark" }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/features/settings/_internal/settings.test.ts`
Expected: FAIL. The modules do not exist.

- [ ] **Step 3: Write the pure rules and the validation**

Create `src/features/settings/_internal/settings.ts`:

```ts
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";

/** The system settings of spec §4. All three are shown to the public; nothing secret is stored here. */
export interface SiteSettings {
  /** "" for a language: that language uses the built-in name (the `site.name` message) */
  siteName: Record<Locale, string>;
  /** null: no contact address is shown */
  contactEmail: string | null;
  /** sanitized HTML; "" for a language: no policy in that language */
  privacyPolicy: Record<Locale, string>;
}

/** The `key` values of the `settings` table this app reads and writes. */
export const SETTING_KEYS = ["siteName", "contactEmail", "privacyPolicy"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

/** The site name to show in one language. */
export function siteNameOf(settings: SiteSettings, locale: Locale): string {
  return settings.siteName[locale].trim() || translate(locale, "site.name");
}

/**
 * The policy text for a page in `locale`, as stored. English falls back to Thai (`contentLocale` then says "th", and
 * the page shows a notice), as articles do (spec §6). Null: no policy is published.
 */
export function policyFor(settings: SiteSettings, locale: Locale): { html: string; contentLocale: Locale } | null {
  if (settings.privacyPolicy[locale]) return { html: settings.privacyPolicy[locale], contentLocale: locale };
  if (settings.privacyPolicy.th) return { html: settings.privacyPolicy.th, contentLocale: "th" };
  return null;
}
```

Create `src/features/settings/_internal/validation.ts`:

```ts
import { z } from "zod";
import type { SiteSettings } from "./settings";

const siteName = z.strictObject({ th: z.string().trim().max(100), en: z.string().trim().max(100) });
const policy = z.strictObject({ th: z.string().max(200_000), en: z.string().max(200_000) });

/** The whole settings form, sent with PUT. `contactEmail` is "" (none) or an email address. */
export const settingsInput = z.strictObject({
  siteName,
  contactEmail: z.string().trim().pipe(z.union([z.literal(""), z.email().max(320)])),
  privacyPolicy: policy,
});

export type SettingsInput = z.infer<typeof settingsInput>;

const storedPair = z.object({ th: z.string(), en: z.string() });
const storedEmail = z.email();

/** The settings from the rows of the `settings` table. A missing row, or a value of the wrong shape, counts as empty. */
export function fromRows(rows: ReadonlyArray<{ key: string; value: unknown }>): SiteSettings {
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const name = storedPair.safeParse(byKey.get("siteName"));
  const email = storedEmail.safeParse(byKey.get("contactEmail"));
  const text = storedPair.safeParse(byKey.get("privacyPolicy"));
  return {
    siteName: name.success ? { th: name.data.th, en: name.data.en } : { th: "", en: "" },
    contactEmail: email.success ? email.data : null,
    privacyPolicy: text.success ? { th: text.data.th, en: text.data.en } : { th: "", en: "" },
  };
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run src/features/settings/_internal/settings.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing unit test for the tolerant read**

Create `src/features/settings/_internal/settings.service.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock is hoisted above the imports, so the mocks it uses must be created with vi.hoisted.
const { findMany, loggerError } = vi.hoisted(() => ({ findMany: vi.fn(), loggerError: vi.fn() }));
vi.mock("@/shared/lib/infra/prisma", () => ({ prisma: { setting: { findMany } } }));
vi.mock("@/shared/lib/infra/logger", () => ({ logger: { error: loggerError, info: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));

import { getSettings, preparePolicy, readSettings } from "./settings.service";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getSettings", () => {
  it("reads the rows", async () => {
    findMany.mockResolvedValue([{ key: "siteName", value: { th: "ศูนย์", en: "Center" } }]);
    expect((await getSettings()).siteName).toEqual({ th: "ศูนย์", en: "Center" });
  });

  it("answers the defaults and logs the error's name, never its message, when the read fails", async () => {
    findMany.mockRejectedValue(new Error("connect ECONNREFUSED db.internal:5432"));
    expect(await getSettings()).toEqual({ siteName: { th: "", en: "" }, contactEmail: null, privacyPolicy: { th: "", en: "" } });
    expect(loggerError).toHaveBeenCalledWith("settings could not be read: the defaults are used", { component: "settings", err: "Error" });
  });
});

describe("readSettings", () => {
  it("lets a failed read through, so the form never shows defaults in place of the saved values", async () => {
    findMany.mockRejectedValue(new Error("down"));
    await expect(readSettings()).rejects.toThrow("down");
  });
});

describe("preparePolicy", () => {
  const base = { siteName: { th: "", en: "" }, contactEmail: null };

  it("sanitizes the stored text again on the way out", () => {
    const settings = { ...base, privacyPolicy: { th: '<p>นโยบาย</p><img src=x onerror="alert(1)">', en: "" } };
    expect(preparePolicy(settings, "th")).toEqual({ html: "<p>นโยบาย</p>", contentLocale: "th" });
    expect(preparePolicy(settings, "en")).toEqual({ html: "<p>นโยบาย</p>", contentLocale: "th" });
  });

  it("answers null when no policy is published", () => {
    expect(preparePolicy({ ...base, privacyPolicy: { th: "", en: "" } }, "th")).toBeNull();
  });
});
```

- [ ] **Step 6: Run it to see it fail**

Run: `npx vitest run src/features/settings/_internal/settings.service.test.ts`
Expected: FAIL. `./settings.service` does not exist.

- [ ] **Step 7: Write the service and the feature's entry points**

Create `src/features/settings/_internal/settings.service.ts`:

```ts
import "server-only";
import { cache } from "react";
// The small public module of articles: the one HTML allow-list, without the Portal components server.ts carries.
// This file is reachable from the worker (the sign-in email shows the site name).
import { sanitizeHtml } from "@/features/articles/draft";
import type { Prisma } from "@/generated/prisma";
import type { Locale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { AppError } from "@/shared/lib/utils/errors";
import { stripHtml } from "@/shared/lib/utils/text";
import { policyFor, SETTING_KEYS, type SettingKey, type SiteSettings } from "./settings";
import { fromRows, type SettingsInput } from "./validation";

/** The saved settings. Throws when the database cannot be read: the settings form must never show defaults instead. */
export async function readSettings(): Promise<SiteSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { in: [...SETTING_KEYS] } }, select: { key: true, value: true } });
  return fromRows(rows);
}

/**
 * The settings for a page or an email. Never throws: when the read fails, the defaults are used and the failure is
 * logged, so a settings problem cannot take a Portal page down. React `cache` gives one read per request (the layout,
 * its metadata and the page share it); outside a server render (the worker, tests) it simply calls through.
 */
export const getSettings: () => Promise<SiteSettings> = cache(async () => {
  try {
    return await readSettings();
  } catch (err) {
    logger.error("settings could not be read: the defaults are used", { component: "settings", err: err instanceof Error ? err.name : typeof err });
    return fromRows([]);
  }
});

/** Spec §10: the policy passes the allow-list before it is saved. A text with no words (an empty paragraph) is no policy. */
function cleanPolicy(html: string): string {
  const clean = sanitizeHtml(html);
  return stripHtml(clean).trim() ? clean : "";
}

/** Save the whole settings form. Thai is the base language of the policy: English alone is refused (plan 1F decision 10). */
export async function saveSettings(input: SettingsInput): Promise<SiteSettings> {
  const next: SiteSettings = {
    siteName: { th: input.siteName.th, en: input.siteName.en },
    contactEmail: input.contactEmail || null,
    privacyPolicy: { th: cleanPolicy(input.privacyPolicy.th), en: cleanPolicy(input.privacyPolicy.en) },
  };
  if (next.privacyPolicy.en && !next.privacyPolicy.th) {
    throw new AppError("POLICY_TH_REQUIRED", "ต้องมีนโยบายฉบับภาษาไทยก่อนจึงบันทึกฉบับภาษาอังกฤษได้", 422);
  }

  const values: Record<SettingKey, Prisma.InputJsonValue> = {
    siteName: next.siteName,
    contactEmail: next.contactEmail ?? "",
    privacyPolicy: next.privacyPolicy,
  };
  await prisma.$transaction(
    SETTING_KEYS.map((key) => prisma.setting.upsert({ where: { key }, create: { key, value: values[key] }, update: { value: values[key] } })),
  );
  return next;
}

/** The policy for a page in `locale`, sanitized again before it is shown (spec §10). Null: no policy is published. */
export function preparePolicy(settings: SiteSettings, locale: Locale): { html: string; contentLocale: Locale } | null {
  const policy = policyFor(settings, locale);
  return policy ? { html: sanitizeHtml(policy.html), contentLocale: policy.contentLocale } : null;
}
```

Create `src/features/settings/server.ts`:

```ts
import "server-only";

/**
 * The server-only face of the settings feature. It carries no component and nothing from next/navigation or
 * next/link: the worker loads it for the sign-in email.
 */
export { policyFor, SETTING_KEYS, siteNameOf, type SettingKey, type SiteSettings } from "./_internal/settings";
export { fromRows, settingsInput, type SettingsInput } from "./_internal/validation";
export { getSettings, preparePolicy, readSettings, saveSettings } from "./_internal/settings.service";
```

Create `src/features/settings/index.ts`:

```ts
/** The client-safe face of the settings feature. */
export type { SiteSettings } from "./_internal/settings";
```

- [ ] **Step 8: Run the unit tests**

Run: `npx vitest run src/features/settings`
Expected: PASS.

- [ ] **Step 9: Write the failing db test**

In `tests/db/content-helpers.ts`, change the first parameter type of `apiRequest` from

```ts
  method: "GET" | "POST" | "PATCH" | "DELETE",
```

to

```ts
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
```

Create `tests/db/settings.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as getRoute, PUT as putRoute } from "@/app/api/v1/admin/settings/route";
import { getSettings, readSettings, saveSettings } from "@/features/settings/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, resetContent, signedIn } from "./content-helpers";

const PATH = "/api/v1/admin/settings";
const EMPTY = { siteName: { th: "", en: "" }, contactEmail: null, privacyPolicy: { th: "", en: "" } };
const FORM = {
  siteName: { th: "ศูนย์ช่วยเหลือนิสิต", en: "Student Help" },
  contactEmail: "help@chula.ac.th",
  privacyPolicy: { th: "<p>นโยบายภาษาไทย</p>", en: "<p>English policy</p>" },
};

beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
});

afterAll(async () => {
  // Other db files read the settings (the sign-in email): leave none behind.
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});

describe("the settings service", () => {
  it("reads the defaults from an empty table", async () => {
    expect(await readSettings()).toEqual(EMPTY);
    expect(await getSettings()).toEqual(EMPTY);
  });

  it("saves the three keys and reads them back; a second save updates the same rows", async () => {
    expect(await saveSettings({ ...FORM })).toEqual(FORM);
    expect(await readSettings()).toEqual(FORM);

    await saveSettings({ ...FORM, contactEmail: "", siteName: { th: "", en: "" } });
    expect(await readSettings()).toEqual({ ...FORM, contactEmail: null, siteName: { th: "", en: "" } });
    expect((await prisma.setting.findMany({ orderBy: { key: "asc" } })).map((row) => row.key)).toEqual([
      "contactEmail",
      "privacyPolicy",
      "siteName",
    ]);
  });

  it("sanitizes the policy before it is stored, and stores a text with no words as nothing", async () => {
    const saved = await saveSettings({
      ...FORM,
      privacyPolicy: { th: '<p onclick="x()">ข้อความ</p><script>alert(1)</script><h2>หัวข้อ</h2>', en: "<p></p>" },
    });
    expect(saved.privacyPolicy).toEqual({ th: "<p>ข้อความ</p><h2>หัวข้อ</h2>", en: "" });
    const row = await prisma.setting.findUniqueOrThrow({ where: { key: "privacyPolicy" } });
    expect(row.value).toEqual({ th: "<p>ข้อความ</p><h2>หัวข้อ</h2>", en: "" });
  });

  it("refuses an English policy without a Thai one, and stores nothing", async () => {
    await expect(saveSettings({ ...FORM, privacyPolicy: { th: "<p> </p>", en: "<p>English only</p>" } })).rejects.toMatchObject({
      code: "POLICY_TH_REQUIRED",
      statusCode: 422,
    });
    expect(await prisma.setting.count()).toBe(0);
  });

  it("counts a stored value of the wrong shape as empty", async () => {
    await prisma.setting.create({ data: { key: "siteName", value: 42 } });
    await prisma.setting.create({ data: { key: "contactEmail", value: "not an email" } });
    expect(await readSettings()).toEqual(EMPTY);
  });
});

describe("/api/v1/admin/settings", () => {
  it("answers 401 without a session and 403 to STAFF, on both handlers", async () => {
    expect((await getRoute(apiRequest("GET", PATH))).status).toBe(401);
    expect((await putRoute(apiRequest("PUT", PATH, { body: FORM }))).status).toBe(401);

    const { cookie } = await signedIn("STAFF");
    expect((await getRoute(apiRequest("GET", PATH, { cookie }))).status).toBe(403);
    expect((await putRoute(apiRequest("PUT", PATH, { cookie, body: FORM }))).status).toBe(403);
    expect(await prisma.setting.count()).toBe(0);
  });

  it("lets an ADMIN read the defaults, save, and read the saved values", async () => {
    const { cookie } = await signedIn("ADMIN");
    expect(await (await getRoute(apiRequest("GET", PATH, { cookie }))).json()).toEqual({ success: true, data: EMPTY });

    const saved = await putRoute(apiRequest("PUT", PATH, { cookie, body: { ...FORM, contactEmail: " help@chula.ac.th " } }));
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ success: true, data: FORM });
    expect(await (await getRoute(apiRequest("GET", PATH, { cookie }))).json()).toEqual({ success: true, data: FORM });
  });

  it("refuses another origin (403), a bad email and an unknown key (422), English without Thai (422) and a body that is not JSON (400)", async () => {
    const { cookie } = await signedIn("ADMIN");
    const put = (body: unknown) => putRoute(apiRequest("PUT", PATH, { cookie, body }));

    expect((await putRoute(apiRequest("PUT", PATH, { cookie, body: FORM, origin: "https://evil.example" }))).status).toBe(403);
    expect((await put({ ...FORM, contactEmail: "nope" })).status).toBe(422);
    expect((await put({ ...FORM, theme: "dark" })).status).toBe(422);
    const english = await put({ ...FORM, privacyPolicy: { th: "", en: "<p>English only</p>" } });
    expect(english.status).toBe(422);
    expect(await english.json()).toMatchObject({ success: false, error: { code: "POLICY_TH_REQUIRED" } });
    expect((await putRoute(apiRequest("PUT", PATH, { cookie, rawBody: "{nope" }))).status).toBe(400);
    expect(await prisma.setting.count()).toBe(0);
  });
});
```

- [ ] **Step 10: Run it to see it fail**

First make sure `npm run test:e2e` is not running. Then run: `npm run test:db`
Expected: FAIL. `@/app/api/v1/admin/settings/route` does not exist.

- [ ] **Step 11: Write the route**

Create `src/app/api/v1/admin/settings/route.ts`:

```ts
import { ADMIN_ROLES, requireRole } from "@/features/auth/server";
import { readSettings, saveSettings, settingsInput } from "@/features/settings/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { logger } from "@/shared/lib/infra/logger";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** The saved settings, for the form in /admin/settings (spec §9). */
export async function GET(request: Request) {
  try {
    await requireRole(ADMIN_ROLES, request.headers);
    return ok(await readSettings());
  } catch (error) {
    return handleApiError(error);
  }
}

/** Save the whole form: site name, contact email and privacy policy. The policy HTML is sanitized before it is stored. */
export async function PUT(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const admin = await requireRole(ADMIN_ROLES, request.headers);
    const input = settingsInput.parse(await readJson(request));
    const saved = await saveSettings(input);
    logger.info("settings saved", { component: "settings", actorId: admin.id });
    return ok(saved);
  } catch (error) {
    return handleApiError(error);
  }
}
```

- [ ] **Step 12: Run the db tests**

Run: `npm run test:db`
Expected: PASS, +8 tests in `tests/db/settings.db.test.ts`.

- [ ] **Step 13: Run the unit tests, type-check and lint**

Run: `npm run check`
Expected: PASS.

- [ ] **Step 14: Commit**

```bash
git add src/features/settings src/app/api/v1/admin/settings tests/db/settings.db.test.ts tests/db/content-helpers.ts
git commit -m "feat(settings): site name, contact email and privacy policy, with an admin API

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: The `/admin/settings` page, the policy page and E2E

**Files:**
- Create: `src/features/articles/editor.ts`
- Create: `src/features/settings/_internal/settings-view.ts`, `src/features/settings/_internal/settings-view.test.ts`
- Create: `src/features/settings/components/settings-form.tsx`
- Modify: `src/features/settings/index.ts`
- Create: `src/shared/lib/i18n/messages/settings.ts`
- Modify: `src/shared/lib/i18n/messages.ts`, `src/shared/lib/i18n/messages/admin.ts`, `src/shared/lib/i18n/messages/portal.ts`
- Modify: `src/features/auth/_internal/admin-nav.ts`
- Create: `src/app/admin/(admin-only)/settings/page.tsx`
- Create: `src/app/[locale]/privacy/page.tsx`
- Modify: `e2e/staff.ts` (`"put"` in `adminApi`)
- Test: `e2e/settings.spec.ts`

**Interfaces:**
- Consumes: `SiteSettings`; `readSettings`, `getSettings`, `preparePolicy`, `siteNameOf` (`@/features/settings/server`); `requireAdminPage`; `adminFetch`, `apiErrorCode`; `RichTextEditor({ value, onChange, label, placeholder })` (`src/features/articles/components/admin/rich-text-editor.tsx`; `value` is the initial HTML only); `PortalHeader`; the API of Task 5.
- Produces:
  - `@/features/articles/editor` exporting `RichTextEditor`
  - `SETTINGS_API = "/api/v1/admin/settings"`, `settingsErrorKey(code: string): string` in `settings-view.ts`
  - `SettingsForm({ initial: SiteSettings })`, exported from `@/features/settings`
  - Navigation entry `{ href: "/admin/settings", key: "admin.nav.settings", adminOnly: true }`
  - The page `/[locale]/privacy`, with `data-testid` values `policy-body`, `policy-notice`, `policy-empty`, `policy-contact`
  - `adminApi(page, "post" | "patch" | "put", path, data)` in `e2e/staff.ts`
  - Message keys `settings.*`, `admin.nav.settings`, `portal.privacy.title`, `portal.privacy.empty`, `portal.privacy.thaiOnly`, `portal.privacy.contact`

- [ ] **Step 1: Write the failing E2E test**

In `e2e/staff.ts`, change the signature of `adminApi` from

```ts
export async function adminApi<T>(page: Page, method: "post" | "patch", path: string, data: unknown): Promise<T> {
```

to

```ts
export async function adminApi<T>(page: Page, method: "post" | "patch" | "put", path: string, data: unknown): Promise<T> {
```

Create `e2e/settings.spec.ts`:

```ts
import { expect, test, type Page } from "@playwright/test";
import { adminApi, signInAsAdmin } from "./staff";

const SETTINGS_API = "/api/v1/admin/settings";
const NOTHING = { siteName: { th: "", en: "" }, contactEmail: "", privacyPolicy: { th: "", en: "" } };

/** The E2E database keeps its rows between runs, and other specs read the site name: start from, and leave, no settings. */
const clearSettings = (page: Page) => adminApi(page, "put", SETTINGS_API, NOTHING);

test("an admin writes the contact email and the privacy policy, and the Portal shows them in both languages", async ({ page }) => {
  const stamp = Date.now();

  await signInAsAdmin(page, "/admin/settings");
  await clearSettings(page);
  try {
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "ตั้งค่า" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "เมนูหลังบ้าน" }).getByRole("link", { name: "ตั้งค่า" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // With nothing saved, the policy page says so.
    const visitor = await page.context().newPage();
    await visitor.goto("/th/privacy");
    await expect(visitor.getByRole("heading", { level: 1, name: "นโยบายความเป็นส่วนตัว" })).toBeVisible();
    await expect(visitor.getByTestId("policy-empty")).toHaveText("ยังไม่มีนโยบายความเป็นส่วนตัวที่เผยแพร่");

    // English alone is refused.
    await page.getByRole("textbox", { name: "นโยบาย (ภาษาอังกฤษ)" }).click();
    await page.keyboard.type(`English policy ${stamp}`);
    await page.getByRole("button", { name: "บันทึก", exact: true }).click();
    await expect(page.getByTestId("settings-problem")).toHaveText("ต้องมีนโยบายฉบับภาษาไทยก่อนจึงบันทึกฉบับภาษาอังกฤษได้");

    // Thai, a contact email, and the English text typed above.
    await page.getByLabel("อีเมลติดต่อ").fill("help@example.com");
    await page.getByRole("textbox", { name: "นโยบาย (ภาษาไทย)" }).click();
    await page.keyboard.type(`นโยบายทดสอบ ${stamp}`);
    await page.getByRole("button", { name: "บันทึก", exact: true }).click();
    await expect(page.getByTestId("settings-saved")).toBeVisible();

    await visitor.goto("/th/privacy");
    await expect(visitor.getByTestId("policy-body")).toHaveText(`นโยบายทดสอบ ${stamp}`);
    await expect(visitor.getByTestId("policy-body")).toHaveAttribute("lang", "th");
    await expect(visitor.getByTestId("policy-notice")).toHaveCount(0);
    await expect(visitor.getByTestId("policy-contact").getByRole("link", { name: "help@example.com" })).toHaveAttribute(
      "href",
      "mailto:help@example.com",
    );

    await visitor.goto("/en/privacy");
    await expect(visitor.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
    await expect(visitor.getByTestId("policy-body")).toHaveText(`English policy ${stamp}`);

    // Without English, /en shows the Thai text and says so.
    await adminApi(page, "put", SETTINGS_API, {
      ...NOTHING,
      privacyPolicy: { th: `<p>นโยบายทดสอบ ${stamp}</p>`, en: "" },
    });
    await visitor.reload();
    await expect(visitor.getByTestId("policy-notice")).toBeVisible();
    await expect(visitor.getByTestId("policy-body")).toHaveText(`นโยบายทดสอบ ${stamp}`);
    await expect(visitor.getByTestId("policy-body")).toHaveAttribute("lang", "th");
  } finally {
    await clearSettings(page);
  }
});
```

- [ ] **Step 2: Run it to see it fail**

First make sure `npm run test:db` is not running. Then run: `npm run test:e2e -- settings.spec.ts`
Expected: FAIL. `/admin/settings` answers 404, so the heading "ตั้งค่า" is never found.

- [ ] **Step 3: Write the failing unit test for the error keys**

Create `src/features/settings/_internal/settings-view.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { UI_MESSAGES } from "@/shared/lib/i18n/messages";
import { settingsErrorKey } from "./settings-view";

describe("settingsErrorKey", () => {
  it("maps the API's codes to messages that exist", () => {
    for (const code of ["VALIDATION_ERROR", "POLICY_TH_REQUIRED", "UNAUTHORIZED", "FORBIDDEN", "NETWORK", "SOMETHING_ELSE"]) {
      expect(UI_MESSAGES[settingsErrorKey(code)], code).toBeDefined();
    }
    expect(settingsErrorKey("POLICY_TH_REQUIRED")).toBe("settings.error.policyThRequired");
    expect(settingsErrorKey("SOMETHING_ELSE")).toBe("settings.error.generic");
  });
});
```

- [ ] **Step 4: Run it to see it fail**

Run: `npx vitest run src/features/settings/_internal/settings-view.test.ts`
Expected: FAIL. The module does not exist.

- [ ] **Step 5: Write the view helper and the messages**

Create `src/features/settings/_internal/settings-view.ts`:

```ts
export const SETTINGS_API = "/api/v1/admin/settings";

const ERROR_KEYS: Record<string, string> = {
  VALIDATION_ERROR: "settings.error.validation",
  POLICY_TH_REQUIRED: "settings.error.policyThRequired",
  UNAUTHORIZED: "settings.error.forbidden",
  FORBIDDEN: "settings.error.forbidden",
  NETWORK: "settings.error.network",
};

/** The message key to show for a failed save. */
export function settingsErrorKey(code: string): string {
  return ERROR_KEYS[code] ?? "settings.error.generic";
}
```

Create `src/shared/lib/i18n/messages/settings.ts`:

```ts
import type { Message } from "../messages";

/** /admin/settings: site name, contact email and privacy policy (ADMIN only). */
export const MESSAGES: Record<string, Message> = {
  "settings.title": { th: "ตั้งค่า", en: "Settings" },
  "settings.sub": {
    th: "ชื่อเว็บไซต์ อีเมลติดต่อ และนโยบายความเป็นส่วนตัว",
    en: "Site name, contact email and privacy policy.",
  },
  "settings.site.title": { th: "เว็บไซต์", en: "Website" },
  "settings.field.siteTh": { th: "ชื่อเว็บไซต์ (ไทย)", en: "Site name (Thai)" },
  "settings.field.siteEn": { th: "ชื่อเว็บไซต์ (อังกฤษ)", en: "Site name (English)" },
  "settings.field.siteHint": { th: "เว้นว่างเพื่อใช้ชื่อตั้งต้นของระบบ", en: "Leave empty to use the built-in name." },
  "settings.field.contactEmail": { th: "อีเมลติดต่อ", en: "Contact email" },
  "settings.field.contactHint": {
    th: "แสดงที่ท้ายหน้า Portal และในหน้านโยบาย เว้นว่างได้",
    en: "Shown at the end of Portal pages and on the policy page. May be empty.",
  },
  "settings.policy.title": { th: "นโยบายความเป็นส่วนตัว", en: "Privacy policy" },
  "settings.policy.hint": {
    th: "แสดงที่หน้านโยบายของ Portal ฉบับภาษาอังกฤษเว้นว่างได้ ระบบจะแสดงฉบับภาษาไทยแทน",
    en: "Shown on the Portal's policy page. English may be empty: the Thai text is shown instead.",
  },
  "settings.policy.th": { th: "นโยบาย (ภาษาไทย)", en: "Policy (Thai)" },
  "settings.policy.en": { th: "นโยบาย (ภาษาอังกฤษ)", en: "Policy (English)" },
  "settings.policy.placeholder": { th: "พิมพ์นโยบายที่นี่", en: "Write the policy here" },
  "settings.policy.view": { th: "เปิดหน้านโยบาย", en: "Open the policy page" },
  "settings.save": { th: "บันทึก", en: "Save" },
  "settings.saving": { th: "กำลังบันทึก…", en: "Saving…" },
  "settings.saved": { th: "บันทึกแล้ว", en: "Saved" },
  "settings.error.validation": {
    th: "ข้อมูลไม่ถูกต้อง กรุณาตรวจอีเมลติดต่อ และชื่อเว็บไซต์ต้องไม่เกิน 100 ตัวอักษร",
    en: "Please check the contact email; a site name may have at most 100 characters.",
  },
  "settings.error.policyThRequired": {
    th: "ต้องมีนโยบายฉบับภาษาไทยก่อนจึงบันทึกฉบับภาษาอังกฤษได้",
    en: "The policy needs a Thai text before an English one can be saved.",
  },
  "settings.error.forbidden": {
    th: "คุณไม่มีสิทธิ์บันทึกค่าตั้ง กรุณาเข้าสู่ระบบใหม่",
    en: "You are not allowed to save settings. Please sign in again.",
  },
  "settings.error.network": { th: "เชื่อมต่อไม่ได้ กรุณาลองใหม่", en: "Could not connect. Please try again." },
  "settings.error.generic": { th: "บันทึกไม่สำเร็จ กรุณาลองใหม่", en: "Could not save. Please try again." },
};
```

In `src/shared/lib/i18n/messages.ts`, add the import below the `users` import:

```ts
import { MESSAGES as settings } from "./messages/settings";
```

and add `...settings,` as the last entry of `UI_MESSAGES`, after `...users,`.

In `src/shared/lib/i18n/messages/admin.ts`, add after the `"admin.nav.users"` line:

```ts
  "admin.nav.settings": { th: "ตั้งค่า", en: "Settings" },
```

In `src/shared/lib/i18n/messages/portal.ts`, add before the closing `};`:

```ts
  "portal.privacy.title": { th: "นโยบายความเป็นส่วนตัว", en: "Privacy policy" },
  "portal.privacy.empty": { th: "ยังไม่มีนโยบายความเป็นส่วนตัวที่เผยแพร่", en: "No privacy policy has been published yet." },
  "portal.privacy.thaiOnly": {
    th: "นโยบายนี้ยังไม่มีฉบับภาษาอังกฤษ จึงแสดงฉบับภาษาไทย",
    en: "This policy is not available in English yet. The Thai version is shown.",
  },
  "portal.privacy.contact": { th: "มีคำถามเกี่ยวกับนโยบายนี้ ติดต่อ", en: "Questions about this policy? Contact" },
```

- [ ] **Step 6: Run the unit tests**

Run: `npx vitest run src/features/settings src/shared/lib/i18n/messages.test.ts`
Expected: PASS.

- [ ] **Step 7: Write the editor's public module and the form**

Create `src/features/articles/editor.ts`:

```ts
/**
 * The rich-text editor alone, for other features (the privacy policy in /admin/settings). A small public module, not
 * part of index.ts: the editor is heavy, and every user loads it with next/dynamic so pages that import the barrel do
 * not ship it.
 */
export { RichTextEditor } from "./components/admin/rich-text-editor";
```

Create `src/features/settings/components/settings-form.tsx`:

```tsx
"use client";

import dynamic from "next/dynamic";
import { useId, useState, type FormEvent } from "react";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import { adminFetch, apiErrorCode } from "@/shared/lib/http/admin-fetch";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import type { SiteSettings } from "../_internal/settings";
import { SETTINGS_API, settingsErrorKey } from "../_internal/settings-view";

/** The editor is heavy and browser-only: it loads after the page, as in the article form. */
const RichTextEditor = dynamic(() => import("@/features/articles/editor").then((m) => m.RichTextEditor), {
  ssr: false,
  loading: () => <div className="min-h-[320px] rounded-[12px] bg-soft" aria-hidden />,
});

/** The whole /admin/settings page below its heading (spec §9): site name, contact email, privacy policy. */
export function SettingsForm({ initial }: { initial: SiteSettings }) {
  const t = useT();
  const locale = useLocale();
  const siteThId = useId();
  const siteEnId = useId();
  const emailId = useId();

  const [siteTh, setSiteTh] = useState(initial.siteName.th);
  const [siteEn, setSiteEn] = useState(initial.siteName.en);
  const [contactEmail, setContactEmail] = useState(initial.contactEmail ?? "");
  const [policyTh, setPolicyTh] = useState(initial.privacyPolicy.th);
  const [policyEn, setPolicyEn] = useState(initial.privacyPolicy.en);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [problem, setProblem] = useState<string | null>(null);

  /** Wraps a field's setter: an edit after a save takes the "saved" note away. */
  const edit =
    (set: (value: string) => void) =>
    (value: string): void => {
      set(value);
      setState((current) => (current === "saved" ? "idle" : current));
    };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setState("saving");
    setProblem(null);
    try {
      await adminFetch<SiteSettings>("PUT", SETTINGS_API, {
        siteName: { th: siteTh, en: siteEn },
        contactEmail,
        privacyPolicy: { th: policyTh, en: policyEn },
      });
      setState("saved");
    } catch (error) {
      setProblem(settingsErrorKey(apiErrorCode(error)));
      setState("idle");
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 rounded-[16px] bg-surface px-6 py-6">
        <h2 className="text-[18px] font-bold">{t("settings.site.title")}</h2>
        <div className="form-grid">
          <div className="field">
            <label htmlFor={siteThId}>{t("settings.field.siteTh")}</label>
            <input
              id={siteThId}
              className="input"
              lang="th"
              maxLength={100}
              value={siteTh}
              onChange={(event) => edit(setSiteTh)(event.target.value)}
              aria-describedby={`${siteThId}-hint`}
            />
            <span className="hint" id={`${siteThId}-hint`}>
              {t("settings.field.siteHint")}
            </span>
          </div>
          <div className="field">
            <label htmlFor={siteEnId}>{t("settings.field.siteEn")}</label>
            <input
              id={siteEnId}
              className="input"
              lang="en"
              maxLength={100}
              value={siteEn}
              onChange={(event) => edit(setSiteEn)(event.target.value)}
              aria-describedby={`${siteEnId}-hint`}
            />
            <span className="hint" id={`${siteEnId}-hint`}>
              {t("settings.field.siteHint")}
            </span>
          </div>
          <div className="field">
            <label htmlFor={emailId}>{t("settings.field.contactEmail")}</label>
            <input
              id={emailId}
              type="email"
              className="input"
              maxLength={320}
              autoComplete="off"
              value={contactEmail}
              onChange={(event) => edit(setContactEmail)(event.target.value)}
              aria-describedby={`${emailId}-hint`}
            />
            <span className="hint" id={`${emailId}-hint`}>
              {t("settings.field.contactHint")}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-[16px] bg-surface px-6 py-6">
        <div>
          <h2 className="text-[18px] font-bold">{t("settings.policy.title")}</h2>
          <p className="text-[14px] text-ink-2">{t("settings.policy.hint")}</p>
          <a
            href={`/${locale}/privacy`}
            target="_blank"
            rel="noopener noreferrer"
            className={`text-[14px] font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}
          >
            {t("settings.policy.view")}
          </a>
        </div>
        <div className="field" lang="th">
          <span className="text-[13.5px] font-semibold">{t("settings.policy.th")}</span>
          <RichTextEditor
            value={initial.privacyPolicy.th}
            onChange={edit(setPolicyTh)}
            label={t("settings.policy.th")}
            placeholder={t("settings.policy.placeholder")}
          />
        </div>
        <div className="field" lang="en">
          <span className="text-[13.5px] font-semibold">{t("settings.policy.en")}</span>
          <RichTextEditor
            value={initial.privacyPolicy.en}
            onChange={edit(setPolicyEn)}
            label={t("settings.policy.en")}
            placeholder={t("settings.policy.placeholder")}
          />
        </div>
      </div>

      {problem ? (
        <p role="alert" className="text-[14px] font-semibold text-[var(--tone-red-ink)]" data-testid="settings-problem">
          {t(problem)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={state === "saving"} className={BTN_PRIMARY}>
          {state === "saving" ? t("settings.saving") : t("settings.save")}
        </button>
        {state === "saved" ? (
          <span role="status" className="text-[14px] text-ink-2" data-testid="settings-saved">
            {t("settings.saved")}
          </span>
        ) : null}
      </div>
    </form>
  );
}
```

Replace the whole of `src/features/settings/index.ts` with:

```ts
/** The client-safe face of the settings feature. */
export type { SiteSettings } from "./_internal/settings";
export { SettingsForm } from "./components/settings-form";
```

- [ ] **Step 8: Write the admin page and the navigation entry**

Create `src/app/admin/(admin-only)/settings/page.tsx`:

```tsx
import { requireAdminPage } from "@/features/auth/server";
import { SettingsForm } from "@/features/settings";
import { readSettings } from "@/features/settings/server";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { translate } from "@/shared/lib/i18n/translate";

/** An ADMIN sets the site name, the contact email and the privacy policy (spec §9). */
export default async function AdminSettingsPage() {
  await requireAdminPage("/admin/settings");
  const locale = await getCookieLocale();
  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-[26px] font-bold">{translate(locale, "settings.title")}</h1>
        <p className="text-ink-2">{translate(locale, "settings.sub")}</p>
      </div>
      <SettingsForm initial={await readSettings()} />
    </section>
  );
}
```

In `src/features/auth/_internal/admin-nav.ts`, add to `ADMIN_NAV` after the users entry:

```ts
  { href: "/admin/settings", key: "admin.nav.settings", adminOnly: true },
```

- [ ] **Step 9: Write the policy page**

Create `src/app/[locale]/privacy/page.tsx`:

```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSettings, preparePolicy, siteNameOf } from "@/features/settings/server";
import { PortalHeader } from "@/shared/components/portal-header";
import { FOCUS_RING } from "@/shared/components/ui";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

// The page reads the settings: without this line Next prerenders /th/privacy and /en/privacy at build time.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title: `${translate(locale, "portal.privacy.title")} | ${siteNameOf(await getSettings(), locale)}`,
    alternates: {
      canonical: `/${locale}/privacy`,
      languages: { th: "/th/privacy", en: "/en/privacy", "x-default": "/th/privacy" },
    },
  };
}

/**
 * Spec §9: the privacy policy from the settings. Without an English text, /en shows the Thai one with a notice;
 * with no policy at all the page says so (it is linked from every Portal page, so it never answers 404).
 */
export default async function PrivacyPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = makeT(locale);
  const settings = await getSettings();
  const policy = preparePolicy(settings, locale);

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
            <h1>{t("portal.privacy.title")}</h1>
          </div>
        </div>

        {policy && policy.contentLocale !== locale ? (
          <p role="note" className="mt-6 rounded-[12px] bg-soft px-4 py-3 text-[14px] font-semibold text-ink-2" data-testid="policy-notice">
            {t("portal.privacy.thaiOnly")}
          </p>
        ) : null}

        {policy ? (
          // The HTML comes from preparePolicy: sanitized again on the way out (spec §10).
          <article
            className="ly-prose article-content mt-6 min-w-0"
            lang={policy.contentLocale}
            data-testid="policy-body"
            dangerouslySetInnerHTML={{ __html: policy.html }}
          />
        ) : (
          <p className="mt-8 text-ink-2" data-testid="policy-empty">
            {t("portal.privacy.empty")}
          </p>
        )}

        {settings.contactEmail ? (
          <p className="mt-8 text-[14.5px] text-ink-2" data-testid="policy-contact">
            {t("portal.privacy.contact")}{" "}
            <a href={`mailto:${settings.contactEmail}`} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
              {settings.contactEmail}
            </a>
          </p>
        ) : null}
      </main>
    </>
  );
}
```

- [ ] **Step 10: Run the unit tests, type-check and lint**

Run: `npm run check`
Expected: PASS. `tests/access-guards.test.ts` finds `await requireAdminPage(` in the settings page.

- [ ] **Step 11: Run the E2E tests**

First make sure `npm run test:db` is not running. Then run: `npm run test:e2e`
Expected: PASS, the earlier tests + 1 in `settings.spec.ts`.

- [ ] **Step 12: Build**

Run: `NEXT_DIST_DIR=.next-e2e npx next build`
Expected: the build succeeds; `/admin/settings`, `/api/v1/admin/settings` and `/[locale]/privacy` are listed as dynamic (ƒ).

Then run: `rm -rf .next-e2e`
The E2E dev server uses the same folder, and a production build left in it makes E2E reload in a loop.

- [ ] **Step 13: Commit**

```bash
git add src/features/settings src/features/articles/editor.ts src/features/auth/_internal/admin-nav.ts src/shared/lib/i18n "src/app/admin/(admin-only)/settings" "src/app/[locale]/privacy" e2e/staff.ts e2e/settings.spec.ts
git commit -m "feat(admin): settings page, and the privacy policy page on the Portal

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: The site name, the contact email and the closing strip across the Portal

**Files:**
- Modify: `src/shared/lib/i18n/translate.ts`, `src/shared/lib/i18n/translate.test.ts`
- Modify: `src/shared/lib/i18n/client.tsx`
- Modify: `src/shared/lib/i18n/messages/portal.ts`
- Create: `src/shared/components/portal-footer.tsx`
- Modify: `src/shared/components/auth-card.tsx`
- Modify: `src/app/[locale]/layout.tsx`, `src/app/[locale]/page.tsx`, `src/app/[locale]/c/[slug]/page.tsx`, `src/app/[locale]/a/[slug]/page.tsx`, `src/app/[locale]/search/page.tsx`, `src/app/[locale]/login/page.tsx`, `src/app/[locale]/account/page.tsx`, `src/app/[locale]/privacy/page.tsx`
- Modify: `src/app/admin/layout.tsx`
- Modify: `src/features/auth/_internal/magic-link-mail.ts`
- Create: `src/features/auth/_internal/magic-link-mail.test.ts`
- Modify: `e2e/settings.spec.ts`

**Interfaces:**
- Consumes: `getSettings(): Promise<SiteSettings>`, `siteNameOf(settings, locale): string` (`@/features/settings/server`); `TFunction`, `makeT` (`translate.ts`); `connection` from `next/server`.
- Produces:
  - `withOverrides(t: TFunction, overrides?: Readonly<Record<string, string>>): TFunction` in `translate.ts`
  - `I18nProvider({ locale, overrides?, children })`: `useT()` in every client component below it answers the override for a key that has one
  - `PortalFooter({ locale: Locale; contactEmail: string | null })` in `src/shared/components/portal-footer.tsx`, with `data-testid="portal-footer"`
  - Message keys `portal.footer.label`, `portal.contact`

- [ ] **Step 1: Extend the E2E test**

In `e2e/settings.spec.ts`, add this second test at the end of the file:

```ts
test("the site name an admin sets shows across the Portal, and the closing strip links the policy and the contact", async ({ page }) => {
  const name = `ศูนย์ทดสอบ ${Date.now()}`;

  await signInAsAdmin(page, "/admin/settings");
  await clearSettings(page);
  try {
    await page.reload();
    await page.getByLabel("ชื่อเว็บไซต์ (ไทย)").fill(name);
    await page.getByLabel("อีเมลติดต่อ").fill("help@example.com");
    await page.getByRole("button", { name: "บันทึก", exact: true }).click();
    await expect(page.getByTestId("settings-saved")).toBeVisible();

    const visitor = await page.context().newPage();
    await visitor.goto("/th");
    await expect(visitor.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(visitor).toHaveTitle(name);
    await expect(visitor.getByTestId("brand-mark")).toContainText(name);

    const strip = visitor.getByTestId("portal-footer");
    await expect(strip.getByRole("link", { name: "help@example.com" })).toHaveAttribute("href", "mailto:help@example.com");
    await strip.getByRole("link", { name: "นโยบายความเป็นส่วนตัว" }).click();
    await expect(visitor).toHaveURL(/\/th\/privacy$/);
    await expect(visitor).toHaveTitle(`นโยบายความเป็นส่วนตัว | ${name}`);

    // English has no name of its own: it keeps the built-in one.
    await visitor.goto("/en");
    await expect(visitor.getByRole("heading", { level: 1, name: "U-FAQ Help Center" })).toBeVisible();
    await expect(visitor.getByTestId("portal-footer").getByRole("link", { name: "Privacy policy" })).toHaveAttribute("href", "/en/privacy");

    // The login card links the policy too (a visitor without a session; this context is signed in, so use a new one).
    const anonymous = await page.context().browser()!.newContext({ baseURL: E2E_ENV.APP_URL });
    try {
      const login = await anonymous.newPage();
      await login.goto("/th/login");
      await expect(login.getByTestId("brand-mark")).toContainText(name);
      await expect(login.getByRole("link", { name: "นโยบายความเป็นส่วนตัว" })).toHaveAttribute("href", "/th/privacy");
    } finally {
      await anonymous.close();
    }
  } finally {
    await clearSettings(page);
  }
});
```

A context made by hand does not inherit the project's `baseURL`, which is why `anonymous` is given one. Add the import it needs at the top of the file:

```ts
import { E2E_ENV } from "../playwright.config";
```

- [ ] **Step 2: Run it to see it fail**

First make sure `npm run test:db` is not running. Then run: `npm run test:e2e -- settings.spec.ts`
Expected: the first test passes; the new one FAILS at the heading: the home page still shows "ศูนย์ช่วยเหลือ U-FAQ".

- [ ] **Step 3: Write the failing unit tests**

In `src/shared/lib/i18n/translate.test.ts`, change the import line to

```ts
import { makeT, translate, withOverrides } from "./translate";
```

and add at the end of the file:

```ts
describe("withOverrides", () => {
  it("answers the override for a key that has one, and the dictionary for every other key", () => {
    const t = withOverrides(makeT("th"), { "site.name": "ศูนย์ช่วยเหลือนิสิต" });
    expect(t("site.name")).toBe("ศูนย์ช่วยเหลือนิสิต");
    expect(t("lang.en")).toBe("English");
  });

  it("does not fill placeholders in an override: the text was typed by an admin, not written as a template", () => {
    const t = withOverrides(makeT("en"), { "site.name": "Help {name}" });
    expect(t("site.name", { name: "x" })).toBe("Help {name}");
  });

  it("answers the translator itself when there is nothing to override", () => {
    const t = makeT("en");
    expect(withOverrides(t)).toBe(t);
    expect(withOverrides(t, {})).toBe(t);
  });

  it("ignores a key that is only inherited (constructor, toString)", () => {
    const t = withOverrides(makeT("en"), { "site.name": "X" });
    expect(t("constructor")).toBe("constructor");
  });
});
```

Create `src/features/auth/_internal/magic-link-mail.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock is hoisted above the imports, so the mocks it uses must be created with vi.hoisted.
const { enqueueEmail, findMany } = vi.hoisted(() => ({ enqueueEmail: vi.fn(async () => undefined), findMany: vi.fn() }));
vi.mock("@/shared/lib/email/email.queue", () => ({ enqueueEmail }));
vi.mock("@/shared/lib/infra/prisma", () => ({ prisma: { setting: { findMany } } }));
vi.mock("@/shared/lib/infra/logger", () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));

import { deliverMagicLink } from "./magic-link-mail";

const url = (locale: string) => `http://localhost:3010/api/auth/magic-link/verify?token=abc&callbackURL=%2F${locale}%2Faccount`;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("deliverMagicLink", () => {
  it("names the site as an admin set it, in the language of the page that asked", async () => {
    findMany.mockResolvedValue([{ key: "siteName", value: { th: "ศูนย์ช่วยเหลือนิสิต", en: "" } }]);

    await deliverMagicLink({ email: "reader@example.com", url: url("th") });
    await deliverMagicLink({ email: "reader@example.com", url: url("en") });

    expect(enqueueEmail).toHaveBeenNthCalledWith(1, {
      to: "reader@example.com",
      locale: "th",
      template: "magic-link",
      vars: { siteName: "ศูนย์ช่วยเหลือนิสิต", url: url("th"), minutes: 15 },
    });
    expect(enqueueEmail.mock.calls[1][0]).toMatchObject({ locale: "en", vars: { siteName: "U-FAQ Help Center" } });
  });

  it("still sends, with the built-in name, when the settings cannot be read", async () => {
    findMany.mockRejectedValue(new Error("down"));
    await deliverMagicLink({ email: "reader@example.com", url: url("th") });
    expect(enqueueEmail.mock.calls[0][0]).toMatchObject({ vars: { siteName: "ศูนย์ช่วยเหลือ U-FAQ" } });
  });
});
```

- [ ] **Step 4: Run them to see them fail**

Run: `npx vitest run src/shared/lib/i18n/translate.test.ts src/features/auth/_internal/magic-link-mail.test.ts`
Expected: FAIL. `withOverrides` is not exported, and the mail carries "ศูนย์ช่วยเหลือ U-FAQ" where the test expects the admin's name.

- [ ] **Step 5: Write `withOverrides` and give `I18nProvider` its `overrides`**

In `src/shared/lib/i18n/translate.ts`, add at the end:

```ts
/**
 * A translator that answers `overrides[key]` for a key that has one: the site name an ADMIN set in /admin/settings
 * replaces the built-in `site.name`. An override is shown as it is, with no placeholder filling.
 */
export function withOverrides(t: TFunction, overrides?: Readonly<Record<string, string>>): TFunction {
  if (!overrides || Object.keys(overrides).length === 0) return t;
  return (key, params) => (Object.hasOwn(overrides, key) ? overrides[key] : t(key, params));
}
```

Replace the whole of `src/shared/lib/i18n/client.tsx` with:

```tsx
"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_LOCALE, type Locale } from "./config";
import { makeT, withOverrides, type TFunction } from "./translate";

type Overrides = Readonly<Record<string, string>>;

const I18nContext = createContext<{ locale: Locale; overrides?: Overrides }>({ locale: DEFAULT_LOCALE });

/**
 * Provides the active locale to client components. The portal's `[locale]` layout (a Server Component) reads the
 * locale from the URL segment and passes it down once; navigating to another locale's URL renders a new tree.
 * `overrides` replaces single messages for everything below: the layouts pass the site name from the settings.
 */
export function I18nProvider({ locale, overrides, children }: { locale: Locale; overrides?: Overrides; children: ReactNode }) {
  const value = useMemo(() => ({ locale, overrides }), [locale, overrides]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(I18nContext).locale;
}

/** Bound translator for client components: `const t = useT(); t("site.name")`. */
export function useT(): TFunction {
  const { locale, overrides } = useContext(I18nContext);
  return useMemo(() => withOverrides(makeT(locale), overrides), [locale, overrides]);
}
```

- [ ] **Step 6: Use the settings in the sign-in email**

Replace the whole of `src/features/auth/_internal/magic-link-mail.ts` with:

```ts
// settings/server carries no component and nothing from next/navigation: this file runs in the worker.
import { getSettings, siteNameOf } from "@/features/settings/server";
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { localeFromCallbackURL } from "./policies";

/** Spec §5: an email sign-in link works once and expires in 15 minutes. */
export const MAGIC_LINK_MINUTES = 15;

/** Queue the sign-in email, in the language of the page that asked for it. Throws QueueUnavailableError when Redis is down. */
export async function deliverMagicLink({ email, url }: { email: string; url: string }): Promise<void> {
  const locale = localeFromCallbackURL(url);
  await enqueueEmail({
    to: email,
    locale,
    template: "magic-link",
    vars: { siteName: siteNameOf(await getSettings(), locale), url, minutes: MAGIC_LINK_MINUTES },
  });
}
```

- [ ] **Step 7: Run the unit tests**

Run: `npx vitest run src/shared/lib/i18n src/features/auth`
Expected: PASS.

- [ ] **Step 8: Write the closing strip and the policy link of the login card**

In `src/shared/lib/i18n/messages/portal.ts`, add before the closing `};`:

```ts
  "portal.footer.label": { th: "ข้อมูลท้ายหน้า", en: "Page information" },
  "portal.contact": { th: "ติดต่อ", en: "Contact" },
```

Create `src/shared/components/portal-footer.tsx`:

```tsx
import Link from "next/link";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { FOCUS_RING } from "./ui";

/**
 * The closing strip of a Portal content page: the policy link and, when an ADMIN set one, the contact address.
 * A <div role="contentinfo">, not <footer>: Liyon styles every bare <footer> as its own site footer.
 */
export function PortalFooter({ locale, contactEmail }: { locale: Locale; contactEmail: string | null }) {
  const link = `font-semibold text-ink-2 hover:text-ink hover:underline ${FOCUS_RING}`;
  return (
    <div
      role="contentinfo"
      aria-label={translate(locale, "portal.footer.label")}
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line bg-surface px-6 py-4 text-[13.5px] text-ink-2"
      data-testid="portal-footer"
    >
      <Link href={`/${locale}/privacy`} className={link}>
        {translate(locale, "portal.privacy.title")}
      </Link>
      {contactEmail ? (
        <span>
          {translate(locale, "portal.contact")}{" "}
          <a href={`mailto:${contactEmail}`} className={link}>
            {contactEmail}
          </a>
        </span>
      ) : null}
    </div>
  );
}
```

In `src/shared/components/auth-card.tsx`, replace the last `<div className="text-[13.5px]">…</div>` block (the one that holds the `auth.backHome` link) with:

```tsx
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[13.5px]">
          <Link href={`/${locale}`} className="font-semibold text-brand-ink hover:underline">
            {t("auth.backHome")}
          </Link>
          <Link href={`/${locale}/privacy`} className="font-semibold text-ink-2 hover:text-ink hover:underline">
            {t("portal.privacy.title")}
          </Link>
        </div>
```

- [ ] **Step 9: Use the site name in the two root layouts**

Read `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/connection.md` first. The Portal layout now reads the database, so it must never be rendered at build time; `await connection()` says so in the layout itself, whatever its pages do.

In `src/app/[locale]/layout.tsx`:

1. Add these imports:

```ts
import { connection } from "next/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
```

2. In `generateMetadata`, replace `title: translate(locale, "site.name"),` with:

```ts
    title: siteNameOf(await getSettings(), locale),
```

3. Replace the body of `LocaleLayout` with:

```tsx
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  // The site name comes from the settings table: render at request time, never at build time.
  await connection();
  const siteName = siteNameOf(await getSettings(), locale);

  return (
    <html lang={locale} data-palette="chula-pink" suppressHydrationWarning>
      <body className={`${fontVariables} font-sans antialiased`}>
        <ThemeProvider>
          <I18nProvider locale={locale} overrides={{ "site.name": siteName }}>
            {children}
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
```

In `src/app/admin/layout.tsx`:

1. Add the import:

```ts
import { getSettings, siteNameOf } from "@/features/settings/server";
```

2. Replace the `return` line of `generateMetadata` with:

```ts
  return { title: `${translate(locale, "admin.title")} · ${siteNameOf(await getSettings(), locale)}`, robots: { index: false } };
```

3. In `AdminLayout`, add after the `const staff = …` line:

```ts
  const siteName = siteNameOf(await getSettings(), locale);
```

and change `<I18nProvider locale={locale}>` to `<I18nProvider locale={locale} overrides={{ "site.name": siteName }}>`.

- [ ] **Step 10: Use the site name and the closing strip in the Portal pages**

Every file below gets this import (the privacy page already has it):

```ts
import { getSettings, siteNameOf } from "@/features/settings/server";
```

and the five content pages (home, category, article, search, privacy) also get:

```ts
import { PortalFooter } from "@/shared/components/portal-footer";
```

`src/app/[locale]/page.tsx`:
- add `const settings = await getSettings();` after `const t = makeT(locale);`
- replace `<h1>{t("site.name")}</h1>` with `<h1>{siteNameOf(settings, locale)}</h1>`
- add `<PortalFooter locale={locale} contactEmail={settings.contactEmail} />` on a line of its own between `</main>` and `</>`

`src/app/[locale]/c/[slug]/page.tsx`:
- in `generateMetadata`, replace `translate(locale, "site.name")` with `siteNameOf(await getSettings(), locale)`
- in `CategoryPage`, add `const settings = await getSettings();` after `const t = makeT(locale);`
- add `<PortalFooter locale={locale} contactEmail={settings.contactEmail} />` between `</main>` and `</>`

`src/app/[locale]/a/[slug]/page.tsx`:
- in `generateMetadata`, replace `translate(locale, "site.name")` with `siteNameOf(await getSettings(), locale)`
- in `ArticlePage`, add `const settings = await getSettings();` after `const t = makeT(locale);`
- add `<PortalFooter locale={locale} contactEmail={settings.contactEmail} />` between `</main>` and `</>`

`src/app/[locale]/search/page.tsx`:
- in `generateMetadata`, replace `translate(locale, "site.name")` with `siteNameOf(await getSettings(), locale)`
- in `SearchPage`, add `const settings = await getSettings();` after `const t = makeT(locale);`
- add `<PortalFooter locale={locale} contactEmail={settings.contactEmail} />` between `</main>` and `</>`

`src/app/[locale]/privacy/page.tsx` (it already has `settings`):
- add `<PortalFooter locale={locale} contactEmail={settings.contactEmail} />` between `</main>` and `</>`

`src/app/[locale]/login/page.tsx` and `src/app/[locale]/account/page.tsx` (no closing strip: the card has its own policy link):
- in `generateMetadata`, replace `translate(locale, "site.name")` with `siteNameOf(await getSettings(), locale)`

After these edits `translate` is no longer called in the category page and the article page: change their import to `import { makeT } from "@/shared/lib/i18n/translate";`. The search, login and account pages and both layouts still call `translate` and keep their import.

- [ ] **Step 11: Run the unit tests, type-check and lint**

Run: `npm run check`
Expected: PASS, with no unused import.

- [ ] **Step 12: Build and read the route table**

Run: `NEXT_DIST_DIR=.next-e2e npx next build`
Expected: the build succeeds, and every route under `/[locale]` and `/admin` is listed as dynamic (ƒ). A route under `/[locale]` marked ○ or ● would carry the site name of the build machine: stop and report it instead of going on.

Then run: `rm -rf .next-e2e`
The E2E dev server uses the same folder, and a production build left in it makes E2E reload in a loop.

- [ ] **Step 13: Run the E2E tests**

First make sure `npm run test:db` is not running. Then run: `npm run test:e2e`
Expected: PASS, the earlier tests + 1 (the second test of `settings.spec.ts`).

- [ ] **Step 14: Run the db tests**

Run: `npm run test:db`
Expected: PASS, the same count as after Task 5. `tests/db/auth.db.test.ts` and `tests/db/email.db.test.ts` now read the (empty) `settings` table on the way to the sign-in email and still see the built-in name.

- [ ] **Step 15: Commit**

```bash
git add src/shared/lib/i18n src/shared/components/portal-footer.tsx src/shared/components/auth-card.tsx "src/app/[locale]" src/app/admin/layout.tsx src/features/auth/_internal/magic-link-mail.ts src/features/auth/_internal/magic-link-mail.test.ts e2e/settings.spec.ts
git commit -m "feat(portal): site name and contact from the settings, and a policy link on every page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Database sessions in UTC

**Files:**
- Modify: `src/shared/lib/infra/pg-adapter.mjs`, `src/shared/lib/infra/pg-adapter.d.mts`
- Create: `src/shared/lib/infra/pg-adapter.test.ts`
- Test: `tests/db/timezone.db.test.ts`
- Modify: `README.md`

**Interfaces:**
- Consumes: `pgAdapterConfig(url, env)`; the `Verification` model (table `verifications`, column `expires_at`, `timestamptz`).
- Produces: `pgAdapterConfig(url, env)` returns `{ connectionString: string; options: string; ssl?: { rejectUnauthorized: boolean } }`, with `options` always `"-c TimeZone=UTC"`. Every Prisma client of the app, the seeds and the scripts goes through it.

Background for the implementer: `@prisma/adapter-pg` sends a JS `Date` as UTC wall time with no zone marker, and PostgreSQL reads a zone-less value in the session's time zone. In a session whose zone is Asia/Bangkok, a `timestamptz` written by Prisma is therefore stored 7 hours before the real moment, while SQL `now()` is right. `options` is a libpq start-up parameter that node-postgres passes on; `-c TimeZone=UTC` sets the zone of the session before its first query.

- [ ] **Step 1: Write the failing unit test**

Create `src/shared/lib/infra/pg-adapter.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { pgAdapterConfig } from "./pg-adapter.mjs";

const DB_URL = "postgresql://ufaq:ufaq@localhost:5432/ufaq";

describe("pgAdapterConfig", () => {
  it("asks for a UTC session on every connection", () => {
    expect(pgAdapterConfig(DB_URL, {})).toEqual({ connectionString: DB_URL, options: "-c TimeZone=UTC" });
  });

  it("keeps the UTC session when certificate checks are off, and still drops sslmode from the URL", () => {
    expect(pgAdapterConfig(`${DB_URL}?sslmode=require&schema=public`, { DATABASE_SSL_NO_VERIFY: "true" })).toEqual({
      connectionString: `${DB_URL}?schema=public`,
      ssl: { rejectUnauthorized: false },
      options: "-c TimeZone=UTC",
    });
  });

  it("points at a closed port, not at the default database, when there is no URL", () => {
    const config = pgAdapterConfig(undefined, {});
    expect(config.connectionString).toContain("database_url_is_not_set");
    expect(config.options).toBe("-c TimeZone=UTC");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/shared/lib/infra/pg-adapter.test.ts`
Expected: FAIL. The config has no `options`.

- [ ] **Step 3: Write the failing db test**

Create `tests/db/timezone.db.test.ts`:

```ts
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/infra/prisma";

const IDENTIFIER = "timezone-db-test";

afterAll(async () => {
  await prisma.verification.deleteMany({ where: { identifier: IDENTIFIER } });
  await prisma.$disconnect();
});

describe("the time zone of database sessions", () => {
  it("is UTC, whatever the server's own setting", async () => {
    const [row] = await prisma.$queryRaw<{ zone: string }[]>`SELECT current_setting('TimeZone') AS zone`;
    expect(row.zone).toBe("UTC");
  });

  it("stores a time written by Prisma as the same moment the database's clock shows", async () => {
    const now = new Date();
    const written = await prisma.verification.create({ data: { identifier: IDENTIFIER, value: "x", expiresAt: now } });

    const [row] = await prisma.$queryRaw<{ seconds: number }[]>`
      SELECT abs(extract(epoch FROM (now() - expires_at)))::float8 AS seconds FROM verifications WHERE id = ${written.id}::uuid`;
    // 25 200 seconds (7 hours) in an Asia/Bangkok session without the fix.
    expect(row.seconds).toBeLessThan(60);

    const read = await prisma.verification.findUniqueOrThrow({ where: { id: written.id } });
    expect(read.expiresAt.getTime()).toBe(now.getTime());
  });

  it("reads the database's clock as the same moment the process shows", async () => {
    const [row] = await prisma.$queryRaw<{ at: Date }[]>`SELECT now() AS at`;
    expect(Math.abs(row.at.getTime() - Date.now())).toBeLessThan(60_000);
  });
});
```

- [ ] **Step 4: Run it to see it fail**

First make sure `npm run test:e2e` is not running. Then run: `npm run test:db`
Expected on this machine (PostgreSQL's zone is Asia/Bangkok): all three tests of `tests/db/timezone.db.test.ts` FAIL. The zone is "Asia/Bangkok"; the written time is 25 200 seconds from `now()`; and `now()` reads 7 hours ahead, because adapter-pg drops the `+07` offset PostgreSQL sends and reads the wall time as UTC. On a machine whose PostgreSQL already runs in UTC all three pass before the change; go on to Step 5 in both cases.

- [ ] **Step 5: Set the session zone in the adapter config**

In `src/shared/lib/infra/pg-adapter.mjs`, add above `pgAdapterConfig` (below the `UNSET_URL` block):

```js
/**
 * Every session runs in UTC. adapter-pg sends a JS Date as UTC wall time with no zone, and PostgreSQL reads a zone-less
 * value in the session's zone: on a server set to Asia/Bangkok a time written by Prisma would be stored 7 hours early,
 * and would disagree with SQL now(). `options` is a start-up parameter; node-postgres takes it from this object as long
 * as DATABASE_URL carries no `options=` parameter of its own (a URL parameter would win: do not add one).
 */
const UTC_SESSION = "-c TimeZone=UTC";
```

and replace the body of `pgAdapterConfig` with:

```js
  const raw = url?.trim() || UNSET_URL;
  if (env.DATABASE_SSL_NO_VERIFY !== "true") return { connectionString: raw, options: UTC_SESSION };
  return {
    connectionString: raw.replace(/([?&])sslmode=[^&]*(&|$)/, "$1").replace(/[?&]$/, ""),
    ssl: { rejectUnauthorized: false },
    options: UTC_SESSION,
  };
```

In `src/shared/lib/infra/pg-adapter.d.mts`, replace the declaration of `pgAdapterConfig` with:

```ts
export declare function pgAdapterConfig(
  url: string | undefined,
  env?: Record<string, string | undefined>,
): { connectionString: string; options: string; ssl?: { rejectUnauthorized: boolean } };
```

- [ ] **Step 6: Run the unit test and the db tests**

Run: `npx vitest run src/shared/lib/infra/pg-adapter.test.ts`
Expected: PASS.

Run: `npm run test:db`
Expected: PASS, +3 tests in `tests/db/timezone.db.test.ts`, and every earlier db test still passes (they compare times written and read through the same client, so the change does not move them).

- [ ] **Step 7: Note it in the README**

In `README.md`, add at the end of the section "Changing the schema":

```markdown
The app, the seeds and the scripts open every database session in UTC (`src/shared/lib/infra/pg-adapter.mjs`), so times
are stored correctly whatever the server's own `TimeZone` is. Do not add an `options=` parameter to `DATABASE_URL`: it
would replace that setting. A development database that was used before this was added, on a server set to another
zone, holds every time written back then a few hours early (in Bangkok: 7). That is every kind of row: `updatedAt`,
`publishedAt` and `createdAt` of articles and categories show 7 hours early, sign-in sessions end that much sooner and
pending email links are void. Nothing is rewritten: sign in again, and save an article to give it a correct time.
```

- [ ] **Step 8: Run the unit tests, type-check and lint**

Run: `npm run check`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add src/shared/lib/infra/pg-adapter.mjs src/shared/lib/infra/pg-adapter.d.mts src/shared/lib/infra/pg-adapter.test.ts tests/db/timezone.db.test.ts README.md
git commit -m "fix(db): run every database session in UTC

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Boot checks and small fixes for auth, the worker, mail and the language cookie

**Files:**
- Modify: `src/features/auth/_internal/auth-env.ts`, `src/features/auth/_internal/auth-env.test.ts`
- Create: `src/features/auth/worker.ts`
- Modify: `src/features/auth/server.ts`, `worker.ts`
- Create: `tests/worker-imports.test.ts`
- Modify: `src/shared/lib/email/email.queue.ts`, `src/shared/lib/email/email.queue.test.ts`
- Modify: `src/shared/lib/i18n/switch-locale.ts`, `src/shared/lib/i18n/switch-locale.test.ts`
- Modify: `src/shared/components/language-switcher.tsx`, `src/app/api/v1/account/route.ts`, `tests/db/account-api.db.test.ts`
- Create: `scripts/admin-create-args.ts`, `scripts/admin-create-args.test.ts`
- Modify: `scripts/admin-create.ts`

**Interfaces:**
- Consumes: `readAuthEnv`, `validateAuthEnv` (`auth-env.ts`); `startMagicLinkWorker` (`_internal/magic-link-queue.ts`); `defineQueue`; `LOCALE_COOKIE`; `createAdmin({ email, password, name? })`.
- Produces:
  - `isPublishedSecret(secret: string): boolean` in `auth-env.ts`; `validateAuthEnv(env)` throws when `env.NODE_ENV === "production"` and the secret is one of the two values in this repository
  - `@/features/auth/worker` exporting `startMagicLinkWorker` (no longer exported from `@/features/auth/server`)
  - `EMAIL_JOB_OPTIONS` exported from `email.queue.ts`
  - `localeCookie(locale: Locale, secure?: boolean): string` and `localeCookieOptions(appUrl: string): { path: "/"; maxAge: number; sameSite: "lax"; secure: boolean }` in `switch-locale.ts`
  - `parseAdminCreateArgs(argv: readonly string[]): { email: string; name?: string; password?: string }` in `scripts/admin-create-args.ts`; it throws an `Error` whose message never contains a value from the command line

- [ ] **Step 1: Write the failing tests**

In `src/features/auth/_internal/auth-env.test.ts`, change the import lines at the top to

```ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isPublishedSecret, readAuthEnv, validateAuthEnv } from "./auth-env";
```

and add at the end of the file:

```ts
describe("validateAuthEnv", () => {
  const example = "dev-only-secret-change-me-0123456789abcdef";
  const placeholder = "build-only-placeholder-not-used-at-runtime";

  it("refuses, in production, a secret that is published in this repository", () => {
    for (const secret of [example, placeholder]) {
      expect(() => validateAuthEnv({ ...base, BETTER_AUTH_SECRET: secret, NODE_ENV: "production" })).toThrow(
        /BETTER_AUTH_SECRET is a value published in this repository/,
      );
    }
  });

  it("never repeats the secret in the error", () => {
    try {
      validateAuthEnv({ ...base, BETTER_AUTH_SECRET: example, NODE_ENV: "production" });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain(example);
    }
  });

  it("accepts the example secret in development and test, and any other secret in production", () => {
    expect(() => validateAuthEnv({ ...base, BETTER_AUTH_SECRET: example, NODE_ENV: "development" })).not.toThrow();
    expect(() => validateAuthEnv({ ...base, BETTER_AUTH_SECRET: example })).not.toThrow();
    expect(() => validateAuthEnv({ ...base, NODE_ENV: "production" })).not.toThrow();
  });

  it("still reports the ordinary problems", () => {
    expect(() => validateAuthEnv({ BETTER_AUTH_SECRET: "short", APP_URL: "nope", NODE_ENV: "production" })).toThrow(/BETTER_AUTH_SECRET.*APP_URL/);
  });

  it("knows the values that .env.example and the Dockerfile really carry", () => {
    const valueIn = (file: string) => /^(?:ENV )?BETTER_AUTH_SECRET=(.+)$/m.exec(readFileSync(file, "utf8"))?.[1].trim();
    expect(valueIn(".env.example")).toBe(example);
    expect(valueIn("Dockerfile")).toBe(placeholder);
    expect(isPublishedSecret(example)).toBe(true);
    expect(isPublishedSecret(placeholder)).toBe(true);
    expect(isPublishedSecret("x".repeat(32))).toBe(false);
  });
});
```

Create `tests/worker-imports.test.ts`:

```ts
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The worker process runs outside Next. A module it loads must not import next/navigation or next/link (they need a
 * request) or a component. This test follows the imports from worker.ts through `@/` and relative paths and reports
 * the first offender with the chain that reaches it. `import type` lines are skipped: they are erased.
 */
const ROOT = process.cwd();
const IMPORT =
  /(?:^|\n)\s*(?:import|export)\s+(?!type\s)[^"'`;]*?from\s+["']([^"']+)["']|(?:^|\n)\s*import\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
const FORBIDDEN = /^next\/(?:navigation|link)$/;

function specifiers(source: string): string[] {
  return [...source.matchAll(IMPORT)].map((match) => match[1] ?? match[2] ?? match[3]);
}

function resolveFile(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? path.join(ROOT, "src", specifier.slice(2))
    : specifier.startsWith(".")
      ? path.resolve(path.dirname(from), specifier)
      : null;
  if (!base) return null;
  const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}.mjs`, path.join(base, "index.ts"), path.join(base, "index.tsx")];
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile()) ?? null;
}

/** Problems in everything reachable from `entry`, each with the chain of files that leads to it. */
export function workerProblems(entry: string): string[] {
  const seen = new Set<string>();
  const queue: Array<{ file: string; trail: string[] }> = [{ file: path.join(ROOT, entry), trail: [entry] }];
  const problems: string[] = [];
  for (let next = queue.shift(); next; next = queue.shift()) {
    const { file, trail } = next;
    if (seen.has(file)) continue;
    seen.add(file);
    const name = path.relative(ROOT, file);
    if (file.endsWith(".tsx")) problems.push(`${name} is a component (${trail.join(" > ")})`);
    for (const specifier of specifiers(readFileSync(file, "utf8"))) {
      if (FORBIDDEN.test(specifier)) problems.push(`${name} imports ${specifier} (${trail.join(" > ")})`);
      const target = resolveFile(file, specifier);
      if (target) queue.push({ file: target, trail: [...trail, path.relative(ROOT, target)] });
    }
  }
  return problems;
}

describe("what the worker process loads", () => {
  it("reads import, export-from, side-effect and dynamic imports, and skips import type", () => {
    const source = [
      'import { a } from "@/a";',
      'import type { B } from "@/b";',
      'export { c } from "./c";',
      'import "server-only";',
      'const { d } = await import("@/d");',
    ].join("\n");
    expect(specifiers(source)).toEqual(["@/a", "./c", "server-only", "@/d"]);
  });

  it("finds a known offender: the auth feature's server.ts reaches next/navigation", () => {
    expect(workerProblems("src/features/auth/server.ts").join("\n")).toMatch(/page-guard\.ts imports next\/navigation/);
  });

  it("loads nothing that needs a request, and no component", () => {
    expect(workerProblems("worker.ts")).toEqual([]);
  });

  it("starts from small public modules: worker.ts imports no feature's server.ts", () => {
    const imports = specifiers(readFileSync(path.join(ROOT, "worker.ts"), "utf8")).filter((specifier) => specifier.startsWith("@/features/"));
    expect(imports.length).toBeGreaterThan(0);
    for (const specifier of imports) expect(specifier, specifier).toMatch(/^@\/features\/[a-z-]+\/(?:worker|env)$/);
  });
});
```

In `src/shared/lib/email/email.queue.test.ts`, change the import of the module under test to

```ts
import { EMAIL_JOB_OPTIONS, enqueueEmail, processEmailJob } from "./email.queue";
```

and add at the end of the file:

```ts
describe("EMAIL_JOB_OPTIONS", () => {
  it("keeps no finished job, and a failed one for an hour at most: a job holds an address and may hold a sign-in link", () => {
    expect(EMAIL_JOB_OPTIONS.removeOnComplete).toBe(true);
    expect(EMAIL_JOB_OPTIONS.removeOnFail).toEqual({ age: 3600, count: 100 });
    expect(EMAIL_JOB_OPTIONS.attempts).toBe(3);
  });
});
```

In `src/shared/lib/i18n/switch-locale.test.ts`, change the import line to

```ts
import { localeCookie, localeCookieOptions, switchLocalePath, switchLocaleSearch } from "./switch-locale";
```

and replace the whole `describe("localeCookie", …)` block with:

```ts
describe("localeCookie", () => {
  it("builds a one-year, site-wide, Lax cookie", () => {
    expect(localeCookie("en")).toBe("NEXT_LOCALE=en; Path=/; Max-Age=31536000; SameSite=Lax");
  });

  it("adds Secure on an https page", () => {
    expect(localeCookie("th", true)).toBe("NEXT_LOCALE=th; Path=/; Max-Age=31536000; SameSite=Lax; Secure");
    expect(localeCookie("th", false)).toBe("NEXT_LOCALE=th; Path=/; Max-Age=31536000; SameSite=Lax");
  });
});

describe("localeCookieOptions", () => {
  it("is Secure exactly when the app's own address is https", () => {
    expect(localeCookieOptions("https://faq.chula.ac.th")).toEqual({ path: "/", maxAge: 31536000, sameSite: "lax", secure: true });
    expect(localeCookieOptions("http://localhost:3010")).toEqual({ path: "/", maxAge: 31536000, sameSite: "lax", secure: false });
    expect(localeCookieOptions("").secure).toBe(false);
  });
});
```

Create `scripts/admin-create-args.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { parseAdminCreateArgs } from "./admin-create-args";

describe("parseAdminCreateArgs", () => {
  it("reads --email, --name and --password in any order", () => {
    expect(parseAdminCreateArgs(["--email", "admin@chula.ac.th"])).toEqual({ email: "admin@chula.ac.th" });
    expect(parseAdminCreateArgs(["--name", "Backup Admin", "--password", "s3cret-value", "--email", "a@chula.ac.th"])).toEqual({
      email: "a@chula.ac.th",
      name: "Backup Admin",
      password: "s3cret-value",
    });
  });

  it("refuses a missing --email", () => {
    expect(() => parseAdminCreateArgs([])).toThrow("--email is required");
    expect(() => parseAdminCreateArgs(["--name", "X"])).toThrow("--email is required");
  });

  it("refuses an option without a value, also when the next word is another option", () => {
    expect(() => parseAdminCreateArgs(["--email"])).toThrow("--email needs a value");
    expect(() => parseAdminCreateArgs(["--email", "--name", "X"])).toThrow("--email needs a value");
    expect(() => parseAdminCreateArgs(["--email", ""])).toThrow("--email needs a value");
  });

  it("refuses an option given twice and an unknown option", () => {
    expect(() => parseAdminCreateArgs(["--email", "a@x.com", "--email", "b@x.com"])).toThrow("--email was given twice");
    expect(() => parseAdminCreateArgs(["--email", "a@x.com", "--role", "ADMIN"])).toThrow("unknown option --role");
  });

  it("refuses the --option=value form and a word that belongs to no option, without repeating the value", () => {
    const cases: string[][] = [
      ["--email", "a@x.com", "--password=hunter2-secret"],
      ["--email", "a@x.com", "--pasword=hunter2-secret"],
      ["--email", "a@x.com", "hunter2-secret"],
      ["--email", "a@x.com", "--pasword", "hunter2-secret"],
    ];
    for (const argv of cases) {
      let message = "";
      try {
        parseAdminCreateArgs(argv);
      } catch (error) {
        message = String(error);
      }
      expect(message, argv.join(" ")).not.toBe("");
      expect(message, argv.join(" ")).not.toContain("hunter2");
      expect(message, argv.join(" ")).not.toContain("a@x.com");
    }
    expect(() => parseAdminCreateArgs(cases[0])).toThrow("write --password <value>, not --password=<value>");
    expect(() => parseAdminCreateArgs(cases[2])).toThrow("unexpected word at position 3");
  });
});
```

In `tests/db/account-api.db.test.ts`, in the test "changes the name and language and sets the locale cookie", add below the `toMatch(/NEXT_LOCALE=en/)` line:

```ts
    // APP_URL of the db tests is http: the cookie must not be Secure, or a browser on http would drop it.
    expect(res.headers.get("set-cookie")).not.toMatch(/secure/i);
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/features/auth/_internal/auth-env.test.ts tests/worker-imports.test.ts src/shared/lib/email/email.queue.test.ts src/shared/lib/i18n/switch-locale.test.ts scripts/admin-create-args.test.ts`
Expected: FAIL in all five files: `isPublishedSecret`, `EMAIL_JOB_OPTIONS`, `localeCookieOptions` and `./admin-create-args` do not exist, and `worker.ts` reaches `next/navigation` through `src/features/auth/server.ts`.

- [ ] **Step 3: Refuse a published secret in production**

In `src/features/auth/_internal/auth-env.ts`, replace the last block (the `validateAuthEnv` function and its comment) with:

```ts
/**
 * The two BETTER_AUTH_SECRET values that are in this repository: the one in .env.example and the placeholder the
 * Dockerfile sets for `next build`. Anyone can read them, so sessions signed with them can be forged.
 * (auth-env.test.ts reads both files and fails when one of them changes.)
 */
const PUBLISHED_SECRETS: ReadonlySet<string> = new Set([
  "dev-only-secret-change-me-0123456789abcdef",
  "build-only-placeholder-not-used-at-runtime",
]);

export function isPublishedSecret(secret: string): boolean {
  return PUBLISHED_SECRETS.has(secret);
}

/**
 * Boot-time check (instrumentation.ts and worker.ts): fail fast instead of at the first sign-in. In production it also
 * refuses a secret that is published in this repository.
 */
export function validateAuthEnv(env: Record<string, string | undefined> = process.env): void {
  const { secret } = readAuthEnv(env);
  if (env.NODE_ENV === "production" && isPublishedSecret(secret)) {
    throw new Error(
      "Invalid auth environment: BETTER_AUTH_SECRET is a value published in this repository (.env.example or the Dockerfile). " +
        "Generate a new one: openssl rand -base64 32",
    );
  }
}
```

- [ ] **Step 4: Give the worker its own entry into auth**

Create `src/features/auth/worker.ts`:

```ts
import "server-only";

/**
 * What worker.ts starts for auth: a small public module of its own, so the worker process never loads server.ts, whose
 * page guards reach next/navigation.
 */
export { startMagicLinkWorker } from "./_internal/magic-link-queue";
```

In `src/features/auth/server.ts`, delete this line:

```ts
export { startMagicLinkWorker } from "./_internal/magic-link-queue";
```

In `worker.ts`:

1. add after the `validateEnv();` line:

```ts
  const { validateAuthEnv } = await import("@/features/auth/env");
  validateAuthEnv();
```

2. replace `await import("@/features/auth/server")` with `await import("@/features/auth/worker")` (the line that takes `startMagicLinkWorker`).

- [ ] **Step 5: Remove finished email jobs**

In `src/shared/lib/email/email.queue.ts`, add to the imports:

```ts
import type { DefaultJobOptions } from "bullmq";
```

and replace the `const emailQueue = defineQueue<SendEmailJob>({ … });` block with:

```ts
/**
 * A job holds the recipient's address, and for a sign-in email the link itself. A finished job is removed at once; a
 * failed one is kept for debugging for an hour at most. BullMQ removes aged jobs when a later job fails (it has no
 * timer), so failed jobs are also capped at 100.
 */
export const EMAIL_JOB_OPTIONS: DefaultJobOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5_000 },
  removeOnComplete: true,
  removeOnFail: { age: 3600, count: 100 },
};

const emailQueue = defineQueue<SendEmailJob>({ name: "send-email", defaultJobOptions: EMAIL_JOB_OPTIONS });
```

- [ ] **Step 6: Mark the language cookie Secure on https**

In `src/shared/lib/i18n/switch-locale.ts`, replace the `localeCookie` function and its comment with:

```ts
const ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * document.cookie value that remembers the language for `/` and /admin (spec §6). `secure`: the page is on https.
 * The cookie holds no secret; Secure keeps a network attacker on plain http from planting a value for the https site.
 */
export function localeCookie(locale: Locale, secure = false): string {
  return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** The same cookie as options for a route handler's `cookies.set`. Secure exactly when the app's own address is https. */
export function localeCookieOptions(appUrl: string): { path: "/"; maxAge: number; sameSite: "lax"; secure: boolean } {
  return { path: "/", maxAge: ONE_YEAR, sameSite: "lax", secure: appUrl.startsWith("https://") };
}
```

In `src/shared/components/language-switcher.tsx`, replace `document.cookie = localeCookie(target);` with:

```ts
    document.cookie = localeCookie(target, window.location.protocol === "https:");
```

In `src/app/api/v1/account/route.ts`:

1. replace the import of `LOCALE_COOKIE` with these two lines:

```ts
import { LOCALE_COOKIE } from "@/shared/lib/i18n/config";
import { localeCookieOptions } from "@/shared/lib/i18n/switch-locale";
```

2. delete the line `const ONE_YEAR = 60 * 60 * 24 * 365;`

3. replace the `res.cookies.set(…)` line with:

```ts
      res.cookies.set(LOCALE_COOKIE, input.locale, localeCookieOptions(process.env.APP_URL ?? ""));
```

- [ ] **Step 7: Parse the arguments of `admin:create` strictly**

Create `scripts/admin-create-args.ts`:

```ts
export interface AdminCreateArgs {
  email: string;
  name?: string;
  password?: string;
}

const OPTIONS = ["email", "name", "password"] as const;
type Option = (typeof OPTIONS)[number];

const isOption = (name: string): name is Option => (OPTIONS as readonly string[]).includes(name);

/**
 * The arguments of `npm run admin:create`, as `--option value` pairs. Throws on anything else. An error message names
 * the option, or the position of a stray word, and never a value: a value may be a password that was typed in the
 * wrong place, and the message goes to the terminal and to logs.
 */
export function parseAdminCreateArgs(argv: readonly string[]): AdminCreateArgs {
  const found: Partial<Record<Option, string>> = {};
  for (let at = 0; at < argv.length; at += 2) {
    const word = argv[at];
    if (!word.startsWith("--")) throw new Error(`unexpected word at position ${at + 1}`);
    const equals = word.indexOf("=");
    const name = word.slice(2, equals === -1 ? undefined : equals);
    if (!isOption(name)) throw new Error(`unknown option --${/^[a-z-]{1,20}$/.test(name) ? name : "…"}`);
    if (equals !== -1) throw new Error(`write --${name} <value>, not --${name}=<value>`);
    if (found[name] !== undefined) throw new Error(`--${name} was given twice`);
    const value = argv[at + 1];
    if (value === undefined || value === "" || value.startsWith("--")) throw new Error(`--${name} needs a value`);
    found[name] = value;
  }
  if (found.email === undefined) throw new Error("--email is required");
  return {
    email: found.email,
    ...(found.name !== undefined ? { name: found.name } : {}),
    ...(found.password !== undefined ? { password: found.password } : {}),
  };
}
```

Replace the whole of `scripts/admin-create.ts` with:

```ts
/**
 * `npm run admin:create -- --email admin@chula.ac.th [--name "Name"] [--password ...]`
 * Creates the first or the backup ADMIN, or resets an admin's password (spec §5). Prefer ADMIN_PASSWORD over --password:
 * a password on the command line stays in the shell history.
 */
import { loadEnvConfig } from "@next/env";
import { parseAdminCreateArgs, type AdminCreateArgs } from "./admin-create-args";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

const USAGE = 'usage: ADMIN_PASSWORD=... npm run admin:create -- --email <email> [--name "<name>"]';

function readArgs(): AdminCreateArgs & { password: string } {
  let args: AdminCreateArgs;
  try {
    args = parseAdminCreateArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`admin:create: ${err instanceof Error ? err.message : "bad arguments"}`);
    console.error(USAGE);
    process.exit(2);
  }
  const password = args.password ?? process.env.ADMIN_PASSWORD;
  if (!password) {
    console.error("admin:create: set ADMIN_PASSWORD (or pass --password)");
    console.error(USAGE);
    process.exit(2);
  }
  return { ...args, password };
}

async function main() {
  const { email, name, password } = readArgs();
  const { createAdmin } = await import("@/features/auth/server");
  const { created } = await createAdmin({ email, password, name });
  console.log(created ? "created a new ADMIN account" : "updated the account: it is now an active ADMIN with the new password");
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error("admin:create failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
```

- [ ] **Step 8: Run the unit tests, type-check and lint**

Run: `npm run check`
Expected: PASS. In `tests/worker-imports.test.ts` the test about `src/features/auth/server.ts` still finds `page-guard.ts` (that file is not for the worker), and the test about `worker.ts` now finds nothing.

- [ ] **Step 9: Start the worker once by hand**

Run: `npm run services:local`, then `npm run worker`
Expected: the log shows "email worker started", "magic link worker started" and "worker ready", and no error about `next/navigation`. Stop it with Ctrl-C; it logs "worker stopped".

Run: `NODE_ENV=production AI_PROVIDER=gemini GEMINI_API_KEY=x BETTER_AUTH_SECRET=dev-only-secret-change-me-0123456789abcdef npm run worker`
(`validateEnv` runs first and refuses `AI_PROVIDER=fake` in production, so the command gives it a provider; the key is never used, the process stops before any call.)
Expected: it exits at once with "worker failed to start: Invalid auth environment: BETTER_AUTH_SECRET is a value published in this repository …".

Run: `npm run admin:create -- --email a@example.com --role ADMIN`
Expected: "admin:create: unknown option --role", the usage line, exit code 2, and no account is made.

- [ ] **Step 10: Run the db and E2E tests**

Run: `npm run test:db`
Expected: PASS, the same count as after Task 8 (one assertion was added to an existing test).

Then, when it has finished: `npm run test:e2e`
Expected: PASS, the same count as after Task 7. The E2E run starts the app with `next dev`, so the production-only secret check does not apply to it.

- [ ] **Step 11: Commit**

```bash
git add src/features/auth src/shared/lib/email src/shared/lib/i18n/switch-locale.ts src/shared/lib/i18n/switch-locale.test.ts src/shared/components/language-switcher.tsx src/app/api/v1/account/route.ts worker.ts scripts/admin-create.ts scripts/admin-create-args.ts scripts/admin-create-args.test.ts tests/worker-imports.test.ts tests/db/account-api.db.test.ts
git commit -m "fix(hardening): refuse published secrets, a worker entry for auth, shorter job retention, Secure language cookie, strict admin:create

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Compose ports, the `effect` override and the documentation

**Files:**
- Modify: `docker-compose.yml`
- Create: `tests/compose.test.ts`
- Modify: `package.json`, `package-lock.json`
- Modify: `README.md`, `.env.example`

**Interfaces:**
- Consumes: everything built in Tasks 1–9 (the README describes it).
- Produces:
  - `docker-compose.yml`: every published port is bound to `${BIND_ADDRESS:-127.0.0.1}`; `BETTER_AUTH_SECRET` and `AI_PROVIDER` are passed as `${…:-}` with no `:?` left in the file (the app's own boot checks report a missing or published value)
  - `package.json`: `"overrides": { "effect": "^3.22.6" }`
  - README sections "Users and settings" and "Production checklist"

- [ ] **Step 1: Write the failing test for the compose file**

Create `tests/compose.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const compose = readFileSync("docker-compose.yml", "utf8");

/** The `- "host:container"` lines of every `ports:` list. */
function publishedPorts(text: string): string[] {
  const ports: string[] = [];
  let inPorts = false;
  for (const line of text.split("\n")) {
    if (/^\s*ports:\s*$/.test(line)) inPorts = true;
    else if (inPorts && /^\s*-\s/.test(line)) ports.push(line.trim());
    else inPorts = false;
  }
  return ports;
}

describe("docker-compose.yml", () => {
  it("publishes every port on BIND_ADDRESS, which is 127.0.0.1 unless the operator says otherwise", () => {
    const ports = publishedPorts(compose);
    expect(ports).toHaveLength(5);
    for (const port of ports) expect(port, port).toMatch(/^- "\$\{BIND_ADDRESS:-127\.0\.0\.1\}:\$\{[A-Z_]+:-\d+\}:\d+"$/);
  });

  it("does not stop every compose command when a variable is unset: the app checks them at boot", () => {
    expect(compose).toContain("BETTER_AUTH_SECRET: ${BETTER_AUTH_SECRET:-}");
    expect(compose).toContain("AI_PROVIDER: ${AI_PROVIDER:-}");
    // No required-variable syntax anywhere in the file, comments included.
    expect(compose).not.toContain(":?");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run tests/compose.test.ts`
Expected: FAIL. The ports have no address, and `BETTER_AUTH_SECRET` and `AI_PROVIDER` use `:?`.

- [ ] **Step 3: Change the compose file**

In `docker-compose.yml`, replace the five port lines:

| Service | Old line | New line |
|---|---|---|
| db | `- "${DB_PORT:-5433}:5432"` | `- "${BIND_ADDRESS:-127.0.0.1}:${DB_PORT:-5433}:5432"` |
| redis | `- "${REDIS_PORT:-6380}:6379"` | `- "${BIND_ADDRESS:-127.0.0.1}:${REDIS_PORT:-6380}:6379"` |
| mailpit | `- "${MAILPIT_SMTP_PORT:-1026}:1025"` | `- "${BIND_ADDRESS:-127.0.0.1}:${MAILPIT_SMTP_PORT:-1026}:1025"` |
| mailpit | `- "${MAILPIT_UI_PORT:-8026}:8025"` | `- "${BIND_ADDRESS:-127.0.0.1}:${MAILPIT_UI_PORT:-8026}:8025"` |
| web | `- "${WEB_PORT:-3000}:3000"` | `- "${BIND_ADDRESS:-127.0.0.1}:${WEB_PORT:-3000}:3000"` |

Add this comment as the first lines of the file, above `name: u-faq`:

```yaml
# Every published port is bound to BIND_ADDRESS (default 127.0.0.1): nothing here is reachable from another machine
# unless the operator sets it. In production the web port stays on 127.0.0.1 behind a reverse proxy on the same host
# (README "Production: client IP and rate limits").
```

Replace the line

```yaml
      BETTER_AUTH_SECRET: ${BETTER_AUTH_SECRET:?set BETTER_AUTH_SECRET (32+ characters) in .env}
```

with

```yaml
      # Not a required-variable check: that would stop every compose command, also `docker compose up -d` for the
      # database alone. The app refuses to run without a real value (validateAuthEnv).
      BETTER_AUTH_SECRET: ${BETTER_AUTH_SECRET:-}
```

Replace the line

```yaml
      AI_PROVIDER: ${AI_PROVIDER:?set AI_PROVIDER (gemini) in .env}
```

with

```yaml
      # As above. In production the app refuses an empty AI_PROVIDER at boot (validateEnv).
      AI_PROVIDER: ${AI_PROVIDER:-}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest run tests/compose.test.ts`
Expected: PASS.

If Docker is installed, also run: `docker compose config --quiet`
Expected: no output and exit code 0 (the file is valid). Skip this when Docker is not installed. Do not start or stop any container.

- [ ] **Step 5: Lift `effect` to a fixed version**

`npm audit` reports advisories in `effect` 3.20.0, which `prisma` → `@prisma/config` pins. It is used by the Prisma CLI only. In `package.json`, add this top-level key after `"devDependencies"` (there is no `overrides` key yet):

```json
  "overrides": {
    "effect": "^3.22.6"
  }
```

Then run:

```bash
npm install
npm ls effect
npx prisma generate
npm audit --omit=dev
```

Expected: `npm ls effect` shows one `effect@3.22.6` or later under `@prisma/config`, marked `overridden`; `prisma generate` succeeds; `npm audit` no longer lists `effect`.

If `npm install` cannot reach the registry, or `prisma generate`, `npm run db:migrate` or `npm run test:db` fails after the change, go back with `git checkout -- package.json package-lock.json && npm install`, leave the override out of this task, and say so in the task report: the item then stays in the backlog. Never run `npm audit fix --force`.

- [ ] **Step 6: Write the documentation**

In `README.md`, add this section after "Signing in":

```markdown
## Users and settings

Only an admin sees these two pages; staff get "for administrators only" (HTTP 403).

- `/admin/users`: add a staff member by email and role before the person's first Microsoft 365 sign-in, change a role,
  close or reopen an account. Closing an account signs the person out at once and voids their pending email links;
  their articles stay. The last active admin cannot be closed or lowered: the app refuses it (409 `LAST_ADMIN`) and so
  does the database (trigger `ufaq_keep_one_admin`), also for changes made with psql.
- `/admin/settings`: the site name in Thai and English (empty: the built-in name), the contact email, and the privacy
  policy shown at `/th/privacy` and `/en/privacy`. English may be empty; the Thai text is then shown with a notice.
  The values are three rows of the `settings` table and take effect at once, with no restart.
```

In the section "Running in containers", replace the paragraph that starts with "The containers run in production mode" with:

```markdown
The containers run in production mode, so `.env` must set:

- `AI_PROVIDER=gemini` and `GEMINI_API_KEY` (see "AI provider");
- a `BETTER_AUTH_SECRET` of your own (`openssl rand -base64 32`).

Compose itself no longer checks these two, so `docker compose up -d` for the database alone works without them. The app
checks them at boot: with `AI_PROVIDER` missing, or a `BETTER_AUTH_SECRET` that is missing, shorter than 32 characters
or the value from `.env.example`, the web container refuses to serve or sign in and the worker exits; the reason is in
`docker compose logs web worker`.

Every port is published on `127.0.0.1` only. To reach a service from another machine, set `BIND_ADDRESS` (for example
`BIND_ADDRESS=0.0.0.0`) for that command; do this for the web port only when no reverse proxy runs on the same host,
and never for the database or Redis.
```

Add this section before "Ports in development":

```markdown
## Production checklist

1. `BETTER_AUTH_SECRET`: a value made for this deployment (`openssl rand -base64 32`), never the one from `.env.example`.
2. `APP_URL`: the public `https://` address. The language cookie is marked `Secure` when it starts with `https://`.
3. A reverse proxy in front of the web port, which stays on `127.0.0.1`; set `CLIENT_IP_HEADER` or `TRUSTED_PROXIES`
   ("Production: client IP and rate limits").
4. `ENTRA_TENANT_ID` (the tenant GUID), `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, and the redirect URI registered in Entra ID.
5. `AI_PROVIDER=gemini` and `GEMINI_API_KEY`; real `SMTP_*` values and `MAIL_FROM`.
6. `npm run admin:create` for the backup admin, then sign in and add the real admins in `/admin/users`.
7. In `/admin/settings`: the site name, the contact email and the privacy policy. Until a policy is saved,
   `/th/privacy` says that none is published.
8. Run the worker (`npm run worker`, or the `worker` container): email links, the search index and translation drafts
   need it.
```

In `.env.example`, replace the comment line above `BETTER_AUTH_SECRET` with these two lines (the value line stays as it is):

```
# Session signing key, 32+ characters. Generate a real one: openssl rand -base64 32
# The value below is public: in production (next start, the containers, the worker) the app refuses to run with it.
```

- [ ] **Step 7: Run everything**

Run, one after the other:

```bash
npm run check
npm run test:db
npm run test:e2e
NEXT_DIST_DIR=.next-e2e npx next build
rm -rf .next-e2e
```

Expected: all four pass. `src/features/auth/_internal/auth-env.test.ts` still reads the same secret value from `.env.example`. The route table of the build lists `/admin/users`, `/admin/settings`, `/[locale]/privacy`, `/api/v1/admin/users`, `/api/v1/admin/users/[id]` and `/api/v1/admin/settings`, all dynamic (ƒ).

- [ ] **Step 8: Commit**

```bash
git add docker-compose.yml tests/compose.test.ts package.json package-lock.json README.md .env.example
git commit -m "chore(deploy): bind compose ports to 127.0.0.1, lift effect, document users, settings and production

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Spec coverage

| Spec | Where |
|---|---|
| §3 `app/[locale]/privacy`, `app/admin/users`, `app/admin/settings`, `features/settings` | Tasks 4, 5, 6 |
| §4 `isActive`: a closed account cannot sign in and its sessions are cancelled | 1B (sign-in refused); Task 2 (sessions and pending email links deleted), decision 6 |
| §4 `Setting`: `siteName` (th/en), `contactEmail`, `privacyPolicy` (HTML th/en) | Task 5, decision 8 |
| §5 staff step 1: an ADMIN adds an email and a role in `/admin/users`; the row is made in advance | Tasks 2–4, decision 4 |
| §5 staff step 2: the Microsoft account links to that row by email | 1B (linking); Task 2 makes the row with `emailVerified = true` so the link is allowed |
| §5 staff step 3: an ADMIN changes a role or closes an account; never the last active ADMIN | Tasks 2–4, decision 5 (lock, trigger, the delete hook under the lock, `UF001` and deadlocks answered as 409) |
| §5 email links for `USER` only | 1B; Task 2 deletes the sessions and the pending email links of an address that becomes staff (`addStaff` for a new and for a promoted row, `updateUser`, `admin:create`) |
| §5 permissions: users and settings are for ADMIN only | Task 1 (guards and the test that enforces them), Tasks 3, 5 (APIs), Tasks 4, 6 (pages) |
| §5 `npm run admin:create` | 1B; Task 9 (strict arguments) |
| §6 UI text in Thai and English | every new key has both (Tasks 4, 6, 7; `messages.test.ts` checks it) |
| §9 `/[locale]/privacy`: the policy from the settings | Task 6, decision 10 |
| §9 `/admin/users`: staff list, add an email, change a role, close an account (ADMIN only) | Task 4 |
| §9 `/admin/settings`: site name, contact email, privacy policy (ADMIN only) | Tasks 6, 7 |
| §10 the policy HTML passes DOMPurify before it is saved and again before it is shown | Task 5 (`saveSettings`, `preparePolicy`), Task 6 (the page) |
| §10 zod, one response shape, `Origin` check | Tasks 3, 5 |
| §10 only the necessary cookies (session and language) | unchanged; Task 9 marks the language cookie `Secure` on https |
| §10 deleting an account keeps a staff member's articles | 1B; closing an account also keeps them (decision 6) |
| §11 unit: the last-ADMIN rule, `requireRole`, the UI translator | Tasks 1, 2, 7 |
| §11 integration with real PostgreSQL: services and API routes | Tasks 2, 3, 5, 8 |
| §11 E2E | paths 1 and 2 are from 1B–1E; Tasks 4, 6, 7 add the users and settings paths |
| §12 users and settings pages: written new | decision 2 |
| §13 step 6 | this plan |
| §14 environment variables | no new required variable; `BIND_ADDRESS` is compose-only (Task 10) |
| §15 Chula IT facts (guest accounts, the email claim) | still open: open question 2, decision 15 |

## After this plan

- Spec 1 (foundation and content) is complete. Update `docs/superpowers/HANDOFF.md`:
  - "Where things stand": 1F merged, with the new test counts; all six steps of spec §13 are done.
  - Move the hardening items of decision 13 from "deferred" to done, each with its task.
  - Keep in the backlog the items of decision 15, with their reasons: guest accounts and an email-domain check; email links and mailbox link scanners; `updateArticle` reading the language rule outside its transaction; the content-editing polish; the search backlog of 1D and the backlog of 1E.
  - Add what this plan leaves for later:
    - `/admin/users` has no paging (200 rows and a search);
    - nobody but the person can delete an account; an admin can only close it;
    - settings are read on every request with no shared cache: revisit only if the Portal's database load shows it;
    - a development database used before Task 8 on a non-UTC server holds old times of every kind a few hours early.
  - Record the three open questions of this plan and the answers when they arrive.
  - "Starting in a new session": brainstorm spec 2 (questions, attachments) with the user.
- Still needed from the user:
  - the privacy policy text, to paste into `/admin/settings`;
  - the `ENTRA_*` values, then one real Microsoft sign-in of a pre-created staff row (the linking path has only been run against better-auth's own handlers in tests);
  - `GEMINI_API_KEY` and the text model, as after 1E.
