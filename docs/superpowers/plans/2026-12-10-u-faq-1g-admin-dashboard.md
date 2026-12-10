# U-FAQ 1G: Admin Dashboard and Admin Frame Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff who open `/admin` see an overview of the content, the search index, AI usage and (ADMIN only) users, with the things that need action first; and every `/admin` page sits in a new frame: a floating top bar and a side menu that becomes a dialog on small screens.

**Architecture:**
- A new feature, `src/features/dashboard`, is a read-only read model: one server-only function, `getDashboard()`, runs eight aggregate queries in parallel over the existing tables and returns plain data. Pure helpers (Bangkok days, number and date texts, chart geometry, list rules) are separate, unit-tested files. Server components draw the cards; two small client components hold the only state (the group filter of the needs card, the retry button).
- The frame lives in the auth feature, where the admin header already lived: a nav model (`admin-nav.ts`, groups, ADMIN-only entries, a badge), a client component `AdminFrame` (top bar, sidebar, `<dialog>` menu) and `AdminNavList`. The `/admin` root layout feeds it; access stays in every page's own guard.
- Two small additions to the articles feature: `requestReindexFailed()` behind `POST /api/v1/admin/articles/reindex-failed`, and a `needs` filter of the admin article list, so "see all" on the home has a real target.
- No schema change, no migration, no new package, no new environment variable.

**Tech Stack:** Next.js 16.4.6, React 19.2.8, Prisma 7.10 (`$queryRaw`), PostgreSQL 17 (local) / 16 (compose), Tailwind v4, Liyon theme with the `chula-pink` palette, next-themes, lucide-react, zod 4, Vitest 4, Playwright (installed Chrome). The chart is plain SVG written by hand: **no chart package is added**.

**Spec:** the dashboard is **not in the spec**. It is an addition the user approved after spec 1 was complete (design approved on 2026-12-10). The design is `docs/superpowers/design/1g-admin-dashboard/README.md` with `desktop.png`, `mobile.png` and `mobile-menu-open.png`; executors read it with this plan. The plan stays consistent with these sections of `docs/superpowers/specs/2026-12-09-u-faq-1-foundation-design.md`:
- §5: the permissions table (content, re-indexing and AI drafts: STAFF and ADMIN; users and settings: ADMIN only), which decides what a STAFF member sees
- §9: the admin pages and their paths; `/admin` is the admin home
- §10: zod, one response shape, the `Origin` check, no secrets or personal data in logs
- §11: unit tests for rules, db tests for queries, E2E for the main paths
- §14: environment (nothing new is needed)

Hand-off notes: `docs/superpowers/HANDOFF.md`.

**Plan series:** 1A skeleton (done) → 1B auth and theme (done) → 1C categories and articles (done) → 1D index and search (done) → 1E AI translation drafts (done) → 1F users and settings (done; spec 1 complete) → **1G admin dashboard and admin frame (this plan; an addition to spec 1)**. `SRC` means `/Users/jira/SoftwareDev/U-Course-Builder` (read-only; the look of the frame comes from its `src/components/layout/studio-shell.tsx` and `admin-side-nav.tsx`, no code is copied).

**How this plan was checked:** every file and every change below was written into a working copy and run before the plan was written: `npm run check` (392 unit tests), `npm run test:db` (183 tests) and `npm run test:e2e` (23 tests) passed with all ten tasks applied (run again after the review of 2026-12-10). The working copy was then put back, so executors start from a clean branch. Counts in the tasks are relative ("+N").

**Before Task 1:** the controller commits this plan and the design folder on the branch `feat/1G-admin-dashboard`, as one commit: `docs: plan 1G (admin dashboard) and its design` (`docs/superpowers/plans/2026-12-10-u-faq-1g-admin-dashboard.md` and `docs/superpowers/design/1g-admin-dashboard/`). Executors therefore start Task 1 with a clean `git status` and never commit these two paths themselves.

## Decisions this plan makes

1. **A new feature, `features/dashboard`, reads other features' tables.** The home page needs articles, translations, categories, `ai_usage` and users in one answer. Putting it in `features/articles` would make that feature depend on users and AI usage. `features/search` already reads the article tables through `prisma` for the same reason (a read model over data it does not own). The dashboard never writes: the one write of this plan (`requestReindexFailed`) is in `features/articles`, which owns the rows.

2. **Every number comes from a real table; nothing is stored or cached.** `getDashboard()` runs on each load of `/admin`. Eight queries run in parallel; each is one aggregate statement (`count(*) FILTER`, `GROUP BY`) or a short `LIMIT` list. No per-article query, no loop of queries.

3. **Definitions (the same words mean the same thing in the cards, the menu badge and the article list filter).**
   - **Article counts:** an article is *published* when its Thai translation is `PUBLISHED` (the rule of the Portal); otherwise it is a *draft*.
   - **Published translations:** rows of `article_translations` with `status = 'PUBLISHED'`, per language. The index card counts these by `index_status`.
   - **AI drafts:** translations with `ai_drafted = true` (plan 1E: an AI draft no person has saved yet).
   - **Needs action** has three groups, and **every group counts articles, not translations**:
     - `noEnglish`: the Thai text is published and the article has **no English row at all**. An English draft a person is writing is in no group: someone is already on it (decided by the user, 2026-12-10).
     - `aiDraft`: the article has an AI draft that waits for a person's save.
     - `indexFailed`: the article has a published translation whose index `FAILED`. An article whose Thai and English both failed is **one** item (its row says "both"), so the pill, the list and `/admin/articles?needs=indexFailed` agree.
   - **The headline number, the card's count and the "ทั้งหมด" pill are the deduplicated total:** the number of articles in at least one group, each counted once. It is exactly what `/admin/articles?needs=any` lists. An article can be in two groups (Thai only *and* its index failed), so the three pills can add up to more than the total. `DashboardData.needs.total` carries it; a db test seeds such an article and checks the total against the list.
   - The index card is the one place that counts **translations**: it shows published translations by index state, and the retry button's number is the failed translations it will queue.
   - The card lists the newest 6 articles of each group (so each pill has rows) and says "showing N of M" when a group has more. The pills are in the design's order: ไม่มีฉบับ English, ร่างคำแปล AI, ดัชนีล้มเหลว (`NEED_KINDS`).
   - **Average per category** (the line under the "หมวดหมู่" figure) is all articles ÷ **active** categories, with at most one decimal. With no active category the line says there is none (no division by zero).
   - Titles and category names are shown in Thai in both UI languages, as the admin article list already does.

4. **"Today" and the 30-day window are Bangkok days, on purpose.** Database sessions run in UTC since plan 1F, and staff work in Thailand. A call at 01:00 Bangkok time belongs to that Bangkok day, not to the UTC day before. The service computes the window in TypeScript (Bangkok is UTC+7 all year, no daylight saving) and the query groups by `(created_at AT TIME ZONE 'Asia/Bangkok')::date`. A db test puts calls on both sides of Bangkok midnight.

5. **AI usage counts calls first, tokens second.** Embedding calls record 0 tokens (the provider reports none), so a chart of tokens would show translation only. The chart stacks **calls** per day by feature (`EMBED_DOCUMENT`, `EMBED_QUERY`, `TRANSLATE`). Token totals show beside the call total and in the legend where they are above zero, with a line that says embedding tokens are not reported.

6. **"See all" needs a target, so the admin article list gets a `needs` filter.** `/admin/articles?needs=any|noEnglish|aiDraft|indexFailed` and the same query parameter on `GET /api/v1/admin/articles`. A db test checks that the filter and the home's counts agree.

7. **"ทำดัชนีที่ล้มเหลวใหม่" is a new admin API for STAFF and ADMIN.** `POST /api/v1/admin/articles/reindex-failed`, no body (so no zod), `assertSameOrigin` then `requireRole(STAFF_ROLES, request.headers)` inside `handleApiError`. It sets every published `FAILED` translation to `PENDING` (at most 500 per call, oldest first, `FOR UPDATE SKIP LOCKED`), queues the index jobs and answers `{ queued }`. Spec §5 gives re-indexing to staff; the existing per-article re-index has the same rule.

8. **The users card is for an ADMIN only and holds counts only.** Active accounts per role (`ADMIN`, `STAFF`, `USER`) and the number of closed accounts. No name, no email. For STAFF the service does not run the query at all (`users: null`). The roles are the three real ones.

9. **Names on the home.** "Recently edited" shows the display name of the person who saved last (`updated_by_id`), never an email. An AI draft shows "AI ร่างคำแปล". A deleted account shows "ไม่ทราบผู้แก้ไข". STAFF see these names too (decided by the user, 2026-12-10): staff already see each other's work in the article list.

10. **"Most viewed" is all-time.** `articles.view_count` is a running total with no history, so the card says so and no "views over time" chart is drawn. Articles nobody has opened are left out.

11. **The frame.**
    - **Top bar:** brand mark, theme button, language button, the person (avatar with initials, name, role badge; a link to their account page), sign-out. No page links. Sticky. Below 1024px the person and sign-out move into the menu and a menu button appears.
    - **Sidebar (from 1024px):** groups "ภาพรวม", "เนื้อหา" (บทความ with the AI-draft badge, หมวดหมู่), "ผู้ดูแลระบบ" (ผู้ใช้, ตั้งค่า; ADMIN only, the group label disappears with them), "ทั่วไป" (ดูหน้าเว็บไซต์). The current section has `aria-current="page"`, found from the pathname: `/admin` only on the home, a section on itself and below.
    - **Small screens:** the same menu in a native `<dialog>` opened with `showModal()`. The browser then gives the focus trap, Escape, an inert page behind and the return of focus to the button. The button has `aria-haspopup="dialog"` and `aria-expanded`. Choosing a link closes it; so does a press on the dimmed page; so does growing the window to 1024px.
    - **The theme button is built.** A dark palette exists and is tested (`chula-pink.css`, `chula-pink.test.ts`) and `next-themes` is already wired, so the button is real, not decoration. The choice is stored by next-themes in the browser and therefore applies to the Portal too: one shared choice (decided by the user, 2026-12-10).
    - **The language button shows a short code** (decided by the user, 2026-12-10): the code of the language it switches **to**, "EN" on Thai pages and "TH" on English pages. The admin frame, the Portal header and the login card share one component (`src/shared/components/language-switcher.tsx`), so all three change. The accessible name stays the full language name (`aria-label` "English" / "ไทย", the visible code is `aria-hidden`), so a screen reader does not read "E N" and the existing tests that find the button by its name keep working.
    - **The AI-draft badge** is counted in the layout. A layout is not rendered again on client navigation, so the badge is as fresh as the last full load or `router.refresh()` (the article form calls it after every save). The count is tolerant: if it fails, the badge shows nothing and the page still renders.
    - **People who are not staff** get `forbidden.tsx` without the frame, as before; anonymous visitors are redirected to the login page, as before. The layout decides nothing about access.

12. **No `loading.tsx` and no `<Suspense>` on `/admin`.** Either makes Next.js start the response (status 200) before the page's guard has run, which would turn the 403 of `forbidden()` and the login redirect into a 200 with a late client-side switch. The page awaits one `getDashboard()` call; with eight small queries in parallel that is fast enough. If the read fails, the page shows a "cannot load" card inside the frame (the error is logged without personal data) instead of a broken page.

13. **Styling.** Tailwind utilities with the theme's tokens (`--isl-*`, `--tone-*`, `text-ink`, `bg-surface`, `border-line`, `bg-brand-deep`, …). No Liyon component class is reused for new shapes, because their names are generic (`.nav`, `.side`, `.kpi`, `.menu`) and belong to the theme's own layouts; the existing `dt` table class is used for the data table. Three chart colours are added to `chula-pink.css` for light and dark, each tested at 3:1 against the card surface. The design's lighter pink (#E883A9) fails 3:1 on white, so the search series uses `--brand` (#DA5F8E).

14. **Accessibility.** One `<header>` (top bar), one `<main id="admin-main">` with a skip link, `<nav aria-label>` in the sidebar and in the dialog (only one is visible at a time), one `<h1>` per page (the greeting on the home), every card a `<section>` named by its `<h2>`. The chart is `aria-hidden`; a sentence under it and a data table (in `<details>`) carry the same information. Figures are description lists. Relative times are `<time datetime>`. No `<footer>`.

15. **The portal link opens in the same tab** (decided by the user, 2026-12-10; a plain `<a>`: the Portal has another root layout, so it is a full load).

16. **Decided departures from the approved design, each with its reason.**
    - **Sign-out button:** the design draws it with the accent gradient (`--brand` #DA5F8E at its light end). White text on that end is below 4.5:1. The button uses the theme's darker gradient `--isl-ink-panel`, on which white text passes 4.5:1 at both ends in light and dark (pinned by a test in Task 6).
    - **Retry button ("ทำดัชนีที่ล้มเหลวใหม่"):** built in the red tone tokens (`--tone-red-bg`, `--tone-red-ink`, `--tone-red-solid`), not as an accent button. It acts on failures, the tone ties it to the FAILED row above it, the tokens have tested dark values, and the page keeps one primary accent action ("เขียนบทความใหม่").
    - **Chart, search series:** `--brand` #DA5F8E instead of the design's #E883A9, which is below 3:1 on white (accepted by the user, 2026-12-10).
    - **Language button:** "EN" / "TH" instead of the design's "EN" / "ไทย" (the user's answer above).
    - **Views over time:** not drawn (decision 10).

17. **Answers of the user to this plan's questions (2026-12-10).** (1) Language button: short codes "TH" / "EN" in the admin frame and the Portal, full names for screen readers (decision 11). (2) STAFF see editors' display names (decision 9). (3) A person-written, unpublished English draft does not count as needing action (decision 3). (4) One theme choice for the admin area and the Portal (decision 11). (5) Estimating embedding tokens is left to a later plan (backlog; decision 5 stands). (6) #DA5F8E for the search series is accepted (decision 16). (7) "ดูหน้าเว็บไซต์" opens in the same tab (decision 15).

**Open questions for the user:** none. The seven questions of the first draft were answered on 2026-12-10 and are recorded in decision 17.

## Global Constraints

- **Node and packages:** Node `^22.13.0 || >=24.0.0`. This plan adds no package and never runs `npm install`. The chart is plain SVG; do not add a chart, icon, dialog or date library (`lucide-react` and `next-themes` are already installed).
- **Next.js:** this is Next.js 16.4.6 and differs from older versions (`AGENTS.md`). Before writing or changing a page, a layout or a route handler, read the matching guide in `node_modules/next/dist/docs/01-app/` (`03-api-reference/03-file-conventions/layout.md`, `page.md`, `forbidden.md`, `loading.md`, `route.md`, and `01-getting-started/15-route-handlers.md`) and follow the existing files in `src/app/admin/` and `src/app/api/v1/admin/`. `next dev` rewrites a block in `AGENTS.md`; if it shows up as changed, commit it with your work.
- **Read-only folders:** never modify `/Users/jira/Liyon-Theme` or `/Users/jira/SoftwareDev/U-Course-Builder`. Never edit `src/shared/styles/liyon/*`.
- **Ports:**
  - PostgreSQL `5432` (Homebrew, no Docker), Redis `127.0.0.1:6380`, Mailpit `1026` (SMTP) and `8026` (UI).
  - Port 3000 belongs to another project: never use or stop it.
  - The dev server runs on `3010` and E2E on `3011`.
  - `next build` runs only with `NEXT_DIST_DIR=.next-e2e`. This plan needs no build.
- **Services:** start them with `npm run services:local`. No Docker.
- **Forbidden commands:**
  - `prisma migrate reset`
  - `prisma migrate dev` without `--create-only` (this plan has no migration at all)
  - `docker compose down -v`
  - `npm audit fix --force`
  - any command that deletes a database or volume
- **Test databases:** `npm run test:db` and `npm run test:e2e` share `ufaq_test`, so never run them at the same time. `npm run test:db -- <file>` still runs every db file. Rows persist between E2E runs, so E2E tests name their data with a timestamp and never assert an exact total.
- **E2E runs:**
  - Before **every** `npm run test:e2e`, run `rm -rf .next-e2e` (that one folder only).
  - Run long suites under `caffeinate -dims`.
  - Write the log **outside** the worktree, for example `LOG="${TMPDIR:-/tmp}/ufaq-1g-e2e.log"`; a log inside it makes the dev server reload.
  - Never download a browser. Playwright uses `channel: "chrome"`.
  - The command, in full: `rm -rf .next-e2e && caffeinate -dims npm run test:e2e > "${TMPDIR:-/tmp}/ufaq-1g-e2e.log" 2>&1; tail -40 "${TMPDIR:-/tmp}/ufaq-1g-e2e.log"`
- **Test types:**
  - Unit tests (`npm test`) touch no database, Redis, network or SMTP.
  - Tests that need a database are `*.db.test.ts`.
  - Tests import `describe`, `it`, `expect`, `vi` and the hooks from `vitest`.
- **better-auth mock:** a db test file that imports `tests/db/content-helpers.ts` starts with the `vi.mock("better-auth/next-js", …)` block used by `tests/db/articles.db.test.ts`. The db test files of this plan already contain it.
- **Feature boundaries:**
  - `src/shared` never imports from `src/features`.
  - Code outside a feature imports it only through `index.ts` (client-safe), `server.ts` (server-only) or a named small public module. This plan adds `@/features/dashboard/server`.
  - Inside a feature, files import each other directly.
  - Nothing reachable from `worker.ts` imports `next/navigation`, `next/link` or React components. `features/articles/server.ts` and `features/search/server.ts` are reachable from the worker, so this plan adds only plain functions to them. `features/dashboard` is imported by `src/app/admin/` only.
  - Tests may reach a feature's `_internal` files.
- **Admin access:**
  - Every `/admin` page starts with `await requireStaffPage(...)`; a page under `src/app/admin/(admin-only)/` starts with `await requireAdminPage(...)`. The layout and the frame decide nothing about access.
  - Every `/api/v1/admin` handler calls `requireRole(STAFF_ROLES, request.headers)` (ADMIN-only folders: `requireRole(ADMIN_ROLES, request.headers)`).
  - Every mutating handler calls `assertSameOrigin(request, process.env.APP_URL ?? "")` first, then `requireRole`, then, when it has a body, `readJson` and zod; all inside `try { … } catch (error) { return handleApiError(error); }`.
  - Answers go through `ok` / `okEmpty` / `okList` / `fail` / `handleApiError`.
  - `tests/access-guards.test.ts` enforces these checks; handlers are written as `export async function GET|POST|PATCH|PUT|DELETE(...)`.
- **Privacy:** never log an email, a name, a password, a token or a sign-in link URL. Never print `.env`. The dashboard shows display names only, never an email.
- **UI text:**
  - Every UI string is a key in `src/shared/lib/i18n/messages/*.ts` with Thai and English text. Keys of this plan: `dash.*`, `admin.*`, `theme.*`, `lang.short.*`, `art.needs.*`.
  - No `<footer>` element anywhere.
  - Dates shown to people use the Thai Buddhist calendar in Thai (`th-TH-u-ca-buddhist`) and `en-GB` in English, in the `Asia/Bangkok` time zone.
- **Styling:** Tailwind utilities with the theme's tokens. Do not reuse Liyon's layout class names (`.adm`, `.kpi`, `.side`, `.nav`, `.menu`, `.chip`, `.brand`) for new elements. No `setState` inside an effect (the React hooks lint rule fails the build).
- **How to read the code blocks:** a block headed "the whole file" replaces or creates the file with exactly that content. A `diff` block is the exact change to an existing file: remove the lines that start with `-`, add the lines that start with `+`, and use the other lines to find the place. Do not change anything else in the file.
- **Commits:** commit after every task with the message given in its last step, ending with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never commit `.superpowers/`, `.claude/`, `.env`, `.local-services/`, `.next-e2e/`, `test-results/` or `playwright-report/`. The plan file and `docs/superpowers/design/1g-admin-dashboard/` are committed by the controller before Task 1 ("Before Task 1" above).

## File map

**Created**

| File | Responsibility | Task |
|---|---|---|
| `src/shared/lib/utils/initials.ts` (+ `.test.ts`) | `initialsOf(name)`: one or two letters for an avatar, Thai aware | 1 |
| `src/features/dashboard/_internal/types.ts` | `DashboardData` and its parts | 1 |
| `src/features/dashboard/_internal/time.ts` (+ test) | Bangkok days and the 30-day window | 1 |
| `src/features/dashboard/_internal/format.ts` (+ test) | dates, numbers and relative times as text | 1 |
| `src/features/dashboard/_internal/usage-chart.ts` (+ test) | usage rows → days, totals, bar geometry, axis labels | 1 |
| `src/features/dashboard/_internal/view.ts` (+ test) | rules of the needs list, the "see all" link, the retry error text | 1 |
| `src/shared/lib/i18n/messages/dashboard.ts` | every `dash.*` text | 1 |
| `src/features/dashboard/_internal/dashboard.service.ts` | `getDashboard`, `countAiDrafts` | 2 |
| `src/features/dashboard/server.ts` | the feature's server-only face | 2, 9 |
| `tests/db/dashboard.db.test.ts` | the queries against real rows | 2 |
| `src/app/api/v1/admin/articles/reindex-failed/route.ts` | `POST`: queue the failed translations again | 3 |
| `tests/db/article-needs.db.test.ts` | the `needs` filter and its agreement with the home | 4 |
| `src/shared/components/theme-toggle.tsx` | the light/dark button | 5 |
| `src/shared/components/initials-avatar.tsx` | the avatar circle | 5 |
| `src/features/auth/components/admin/admin-nav-list.tsx` | the menu (sidebar and dialog) | 6 |
| `src/features/auth/components/admin/admin-frame.tsx` | top bar, sidebar, dialog menu, `<main>` | 6 |
| `e2e/admin-frame.spec.ts` | the frame in a browser | 6 |
| `src/features/dashboard/components/card.tsx` | the card shell and shared classes | 7 |
| `src/features/dashboard/components/kpi-cards.tsx`, `top-viewed-card.tsx`, `recent-card.tsx`, `users-card.tsx`, `usage-card.tsx` | the read-only cards | 7 |
| `src/features/dashboard/_internal/need-rows.ts` (+ test) | needs items → rows with their texts | 8 |
| `src/features/dashboard/components/needs-card.tsx`, `index-card.tsx`, `retry-failed.tsx` | the cards with interaction | 8 |
| `src/features/dashboard/components/dashboard-view.tsx` | the page's composition and the "cannot load" view | 9 |
| `e2e/dashboard.spec.ts` | the home for ADMIN and STAFF | 9 |

**Modified**

| File | Change | Task |
|---|---|---|
| `src/shared/lib/i18n/messages.ts` | register `dashboard` | 1 |
| `src/features/articles/_internal/article.service.ts` | `requestReindexFailed` (3); the `needs` filter (4) | 3, 4 |
| `src/features/articles/server.ts` | export the additions | 3, 4 |
| `tests/db/index-wiring.db.test.ts` | tests of the new route | 3 |
| `src/features/articles/_internal/validation.ts` (+ test) | `ARTICLE_NEEDS`, `needs` in `articleListQuery` | 4 |
| `src/app/admin/articles/page.tsx`, `src/app/api/v1/admin/articles/route.ts` | the filter in the page; the comment of the API | 4 |
| `src/shared/lib/i18n/messages/content.ts` | `art.filter.needs`, `art.needs.*` | 4 |
| `src/features/auth/_internal/admin-nav.ts` (+ test) | groups, icons, the badge | 5 |
| `src/shared/lib/i18n/messages/admin.ts`, `core.ts` | frame texts; `theme.*`, `lang.short.*` | 5, 6, 9 |
| `src/shared/components/language-switcher.tsx` | short code "EN" / "TH", full name as the accessible name (admin, Portal, login card) | 5 |
| `src/features/auth/index.ts`, `src/app/admin/layout.tsx` | `AdminFrame` in place of `AdminHeader` | 6 |
| `src/shared/styles/chula-pink.test.ts` | sign-out gradient contrast (6); chart colours (7) | 6, 7 |
| `src/shared/styles/chula-pink.css` | `--chart-index`, `--chart-search`, `--chart-translate` | 7 |
| `e2e/staff.ts`, `e2e/global-setup.ts`, `e2e/auth.spec.ts` | a STAFF account for E2E; warm-up of more routes; the 403 page has no frame; the language button's short code | 6 |
| `src/app/admin/page.tsx` | the dashboard | 9 |
| `README.md`, `docs/superpowers/HANDOFF.md` | documentation | 10 |

**Deleted:** `src/features/auth/components/admin-header.tsx` (Task 6).

---

### Task 1: Pure helpers, types and texts of the dashboard

Everything in this task is pure: no database, no React. Later tasks build on these names.

**Files:**
- Create: `src/shared/lib/utils/initials.ts`, `src/shared/lib/utils/initials.test.ts`
- Create: `src/features/dashboard/_internal/types.ts`
- Create: `src/features/dashboard/_internal/time.ts`, `time.test.ts`
- Create: `src/features/dashboard/_internal/format.ts`, `format.test.ts`
- Create: `src/features/dashboard/_internal/usage-chart.ts`, `usage-chart.test.ts`
- Create: `src/features/dashboard/_internal/view.ts`, `view.test.ts`
- Create: `src/shared/lib/i18n/messages/dashboard.ts`
- Modify: `src/shared/lib/i18n/messages.ts`

**Interfaces:**
- Consumes: `Locale` from `@/shared/lib/i18n/config`; `translate` from `@/shared/lib/i18n/translate`; `AiFeatureName` (`"EMBED_DOCUMENT" | "EMBED_QUERY" | "TRANSLATE"`) from `@/shared/lib/ai/metered`.
- Produces:
  - `initialsOf(name: string): string`
  - types `IndexState`, `UserRole`, `NeedKind`, `NeedItem` (`locale: Locale | "both" | null`), `TopArticle`, `RecentEdit`, `UsageDay`, `UsageTotals`, `UserCounts`, `DashboardData` (see `types.ts` below; `needs` is `{ total, counts, items }`: `total` counts an article once, `counts` are articles per group)
  - `USAGE_DAYS = 30`, `bangkokDay(at: Date): string`, `bangkokDayStart(day: string): Date`, `bangkokDaysBetween(earlier: Date, later: Date): number`, `usageWindow(now: Date, days?: number): { days: string[]; start: Date; end: Date }`
  - `longDate(locale, at: Date)`, `shortDay(locale, day: string, withYear?)`, `dayRange(locale, first, last)`, `wholeNumber(locale, n)`, `compactNumber(locale, n)`, `averagePerCategory(locale, articles, categories): string | null`, `relativeTime(locale, iso: string, now: Date)`: all return text
  - `USAGE_FEATURES`, `UsageRow`, `fillUsageDays(days, rows): UsageDay[]`, `dayCalls(day)`, `usageTotals(days): UsageTotals`, `busiestDay(days): UsageDay | null`, `usageBars(days, { width, height, gap }): { max; bars: UsageBar[] }`, `axisLabelIndexes(count): number[]`
  - `NeedFilter = "all" | NeedKind`, `NEED_KINDS = ["noEnglish", "aiDraft", "indexFailed"]` (the design's pill order), `NEEDS_SHOWN = 6`, `visibleNeeds(items, filter, limit?)`, `needsHref(filter): string`, `latestPerArticle(rows, limit)`, `retryErrorKey(code: string): string`
  - every `dash.*` message key

- [ ] **Step 1: Write the failing tests**

`src/shared/lib/utils/initials.test.ts` (the whole file):

```ts
import { describe, expect, it } from "vitest";
import { initialsOf } from "./initials";

describe("initialsOf", () => {
  it("gives the first two consonants of a Thai first name", () => {
    expect(initialsOf("สมชาย ใจดี")).toBe("สม");
    expect(initialsOf("วรรณา ศรีสุข")).toBe("วร");
    expect(initialsOf("ปกรณ์ วงศ์ไทย")).toBe("ปก");
  });

  it("never leaves a Thai vowel or tone mark standing alone", () => {
    expect(initialsOf("เอกชัย")).toBe("อก");
    expect(initialsOf("น้ำ")).toBe("น");
  });

  it("gives the first letter of the first two words of another name, in capitals", () => {
    expect(initialsOf("E2E Admin")).toBe("EA");
    expect(initialsOf("dev admin extra")).toBe("DA");
  });

  it("gives the first two letters of a single word", () => {
    expect(initialsOf("admin")).toBe("AD");
    expect(initialsOf("é")).toBe("É");
  });

  it("skips words without a letter and answers ? for a name without any", () => {
    expect(initialsOf("-- x")).toBe("X");
    expect(initialsOf("   ")).toBe("?");
    expect(initialsOf("")).toBe("?");
  });
});
```

`src/features/dashboard/_internal/time.test.ts` (the whole file):

```ts
import { describe, expect, it } from "vitest";
import { bangkokDay, bangkokDayStart, bangkokDaysBetween, usageWindow, USAGE_DAYS } from "./time";

describe("bangkokDay", () => {
  it("changes day at 17:00 UTC, which is midnight in Bangkok", () => {
    expect(bangkokDay(new Date("2026-12-09T16:59:59.999Z"))).toBe("2026-12-09");
    expect(bangkokDay(new Date("2026-12-09T17:00:00.000Z"))).toBe("2026-12-10");
  });

  it("starts a day seven hours before the same UTC date", () => {
    expect(bangkokDayStart("2026-12-10").toISOString()).toBe("2026-12-09T17:00:00.000Z");
  });
});

describe("bangkokDaysBetween", () => {
  const now = new Date("2026-12-10T03:00:00.000Z"); // 10:00 on 10 December in Bangkok

  it("counts calendar days in Bangkok, not 24-hour spans", () => {
    expect(bangkokDaysBetween(new Date("2026-12-09T18:00:00.000Z"), now)).toBe(0); // 01:00 the same day
    expect(bangkokDaysBetween(new Date("2026-12-09T16:00:00.000Z"), now)).toBe(1); // 23:00 the day before
    expect(bangkokDaysBetween(new Date("2026-12-03T10:00:00.000Z"), now)).toBe(7);
  });
});

describe("usageWindow", () => {
  it("lists 30 Bangkok days ending today, with the instants that bound them", () => {
    const window = usageWindow(new Date("2026-12-10T03:00:00.000Z"));
    expect(window.days).toHaveLength(USAGE_DAYS);
    expect(window.days[0]).toBe("2026-11-11");
    expect(window.days[29]).toBe("2026-12-10");
    expect(window.start.toISOString()).toBe("2026-11-10T17:00:00.000Z");
    expect(window.end.toISOString()).toBe("2026-12-10T17:00:00.000Z");
  });

  it("takes today from Bangkok when UTC is still on the day before", () => {
    const window = usageWindow(new Date("2026-12-10T18:30:00.000Z"), 2); // 01:30 on 11 December in Bangkok
    expect(window.days).toEqual(["2026-12-10", "2026-12-11"]);
  });
});
```

`src/features/dashboard/_internal/format.test.ts` (the whole file):

```ts
import { describe, expect, it } from "vitest";
import { averagePerCategory, compactNumber, dayRange, longDate, relativeTime, shortDay, wholeNumber } from "./format";

const now = new Date("2026-12-10T03:00:00.000Z"); // 10:00 on Thursday 10 December 2026 in Bangkok

describe("dates", () => {
  it("writes the Thai date with the Buddhist year and the English date with the Gregorian year", () => {
    expect(longDate("th", now)).toBe("วันพฤหัสบดีที่ 10 ธันวาคม 2569");
    expect(longDate("en", now)).toBe("Thursday, 10 December 2026");
  });

  it("reads the day in Bangkok, not in UTC", () => {
    expect(longDate("th", new Date("2026-12-10T17:30:00.000Z"))).toBe("วันศุกร์ที่ 11 ธันวาคม 2569");
  });

  it("writes a short day and a range of days", () => {
    expect(shortDay("th", "2026-11-11")).toBe("11 พ.ย.");
    expect(shortDay("en", "2026-11-11")).toBe("11 Nov");
    expect(dayRange("th", "2026-11-11", "2026-12-10")).toBe("11 พ.ย. – 10 ธ.ค. 2569");
    expect(dayRange("en", "2026-11-11", "2026-12-10")).toBe("11 Nov – 10 Dec 2026");
  });
});

describe("numbers", () => {
  it("groups thousands and shortens millions", () => {
    expect(wholeNumber("th", 12486)).toBe("12,486");
    expect(compactNumber("th", 999_999)).toBe("999,999");
    expect(compactNumber("th", 2_360_000)).toBe("2.36 ล้าน");
    expect(compactNumber("en", 2_360_000)).toBe("2.36M");
  });

  it("averages articles per category with at most one decimal, and has no answer without a category", () => {
    expect(averagePerCategory("th", 48, 6)).toBe("8");
    expect(averagePerCategory("th", 22, 3)).toBe("7.3");
    expect(averagePerCategory("th", 5, 0)).toBeNull();
  });
});

describe("relativeTime", () => {
  const at = (iso: string) => relativeTime("th", iso, now);

  it("counts minutes within the hour and hours within the same Bangkok day", () => {
    expect(at("2026-12-10T02:59:30.000Z")).toBe("เมื่อสักครู่");
    expect(at("2026-12-10T02:48:00.000Z")).toBe("เมื่อ 12 นาทีที่แล้ว");
    expect(at("2026-12-09T22:00:00.000Z")).toBe("เมื่อ 5 ชั่วโมงที่แล้ว");
  });

  it("names yesterday with its time in Bangkok, also when fewer than 24 hours passed", () => {
    expect(at("2026-12-09T09:42:00.000Z")).toBe("เมื่อวานนี้ 16:42");
    expect(at("2026-12-09T16:50:00.000Z")).toBe("เมื่อวานนี้ 23:50");
  });

  it("counts days up to six, then writes the date", () => {
    expect(at("2026-12-07T09:42:00.000Z")).toBe("เมื่อ 3 วันที่แล้ว");
    expect(at("2026-12-03T18:00:00.000Z")).toBe("เมื่อ 6 วันที่แล้ว");
    expect(at("2026-12-03T10:00:00.000Z")).toBe("3 ธ.ค. 2569");
  });

  it("treats a time in the future as now, and speaks English", () => {
    expect(at("2026-12-10T05:00:00.000Z")).toBe("เมื่อสักครู่");
    expect(relativeTime("en", "2026-12-09T22:00:00.000Z", now)).toBe("5 hr ago");
    expect(relativeTime("en", "2026-12-09T09:42:00.000Z", now)).toBe("yesterday 16:42");
  });
});
```

`src/features/dashboard/_internal/usage-chart.test.ts` (the whole file):

```ts
import { describe, expect, it } from "vitest";
import type { UsageDay } from "./types";
import { axisLabelIndexes, busiestDay, dayCalls, fillUsageDays, usageBars, usageTotals } from "./usage-chart";

const day = (name: string, index: number, search: number, translate: number, tokens = 0): UsageDay => ({
  day: name,
  calls: { EMBED_DOCUMENT: index, EMBED_QUERY: search, TRANSLATE: translate },
  tokens: { EMBED_DOCUMENT: 0, EMBED_QUERY: 0, TRANSLATE: tokens },
});

describe("fillUsageDays", () => {
  it("gives every day an entry, in order, and zeros for a day without rows", () => {
    const days = fillUsageDays(
      ["2026-12-08", "2026-12-09", "2026-12-10"],
      [
        { day: "2026-12-10", feature: "TRANSLATE", calls: 2, tokens: 1514 },
        { day: "2026-12-08", feature: "EMBED_QUERY", calls: 3, tokens: 0 },
        { day: "2026-12-10", feature: "EMBED_DOCUMENT", calls: 18, tokens: 0 },
      ],
    );
    expect(days).toEqual([day("2026-12-08", 0, 3, 0), day("2026-12-09", 0, 0, 0), day("2026-12-10", 18, 0, 2, 1514)]);
  });

  it("drops rows of a day outside the list and of an unknown feature", () => {
    const days = fillUsageDays(
      ["2026-12-10"],
      [
        { day: "2026-12-01", feature: "TRANSLATE", calls: 9, tokens: 9 },
        { day: "2026-12-10", feature: "SOMETHING_NEW", calls: 9, tokens: 9 },
      ],
    );
    expect(days).toEqual([day("2026-12-10", 0, 0, 0)]);
  });
});

describe("totals", () => {
  const days = [day("a", 1, 2, 3, 100), day("b", 10, 0, 1, 50), day("c", 0, 0, 0)];

  it("adds calls and tokens per feature and overall", () => {
    expect(dayCalls(days[0])).toBe(6);
    expect(usageTotals(days)).toEqual({
      calls: { EMBED_DOCUMENT: 11, EMBED_QUERY: 2, TRANSLATE: 4 },
      tokens: { EMBED_DOCUMENT: 0, EMBED_QUERY: 0, TRANSLATE: 150 },
      allCalls: 17,
      allTokens: 150,
    });
  });

  it("finds the busiest day, the earliest of equals, and none when nothing was called", () => {
    expect(busiestDay(days)?.day).toBe("b");
    expect(busiestDay([day("a", 1, 0, 0), day("b", 0, 1, 0)])?.day).toBe("a");
    expect(busiestDay([day("c", 0, 0, 0)])).toBeNull();
  });
});

describe("usageBars", () => {
  it("stacks indexing at the bottom, then search, then translation, and lets the tallest day fill the height", () => {
    const { max, bars } = usageBars([day("a", 2, 1, 1), day("b", 1, 0, 0)], { width: 100, height: 80, gap: 4 });
    expect(max).toBe(4);
    expect(bars.map((bar) => [bar.x, bar.width, bar.total])).toEqual([
      [0, 48, 4],
      [52, 48, 1],
    ]);
    expect(bars[0].segments).toEqual([
      { feature: "EMBED_DOCUMENT", calls: 2, y: 40, height: 40 },
      { feature: "EMBED_QUERY", calls: 1, y: 20, height: 20 },
      { feature: "TRANSLATE", calls: 1, y: 0, height: 20 },
    ]);
    expect(bars[1].segments).toEqual([{ feature: "EMBED_DOCUMENT", calls: 1, y: 60, height: 20 }]);
  });

  it("draws no segment when nothing was called", () => {
    const { max, bars } = usageBars([day("a", 0, 0, 0)], { width: 100, height: 80, gap: 4 });
    expect(max).toBe(0);
    expect(bars[0].segments).toEqual([]);
    expect(usageBars([], { width: 100, height: 80, gap: 4 })).toEqual({ max: 0, bars: [] });
  });
});

describe("axisLabelIndexes", () => {
  it("labels every seventh bar and the last one", () => {
    expect(axisLabelIndexes(30)).toEqual([0, 7, 14, 21, 29]);
    expect(axisLabelIndexes(1)).toEqual([0]);
    expect(axisLabelIndexes(0)).toEqual([]);
  });
});
```

`src/features/dashboard/_internal/view.test.ts` (the whole file):

```ts
import { describe, expect, it } from "vitest";
import { latestPerArticle, NEED_KINDS, needsHref, retryErrorKey, visibleNeeds } from "./view";

const items = [
  { kind: "aiDraft" as const, id: 1 },
  { kind: "noEnglish" as const, id: 2 },
  { kind: "indexFailed" as const, id: 3 },
  { kind: "noEnglish" as const, id: 4 },
];

describe("the needs-action card", () => {
  it("orders the groups as the design's pills: no English, AI draft, index failed", () => {
    expect(NEED_KINDS).toEqual(["noEnglish", "aiDraft", "indexFailed"]);
  });

  it("shows every kind under 'all' and one kind under its pill, in the order given, up to the limit", () => {
    expect(visibleNeeds(items, "all").map((item) => item.id)).toEqual([1, 2, 3, 4]);
    expect(visibleNeeds(items, "noEnglish").map((item) => item.id)).toEqual([2, 4]);
    expect(visibleNeeds(items, "all", 2).map((item) => item.id)).toEqual([1, 2]);
    expect(visibleNeeds(items, "indexFailed", 0)).toEqual([]);
  });

  it("links to the article list with the same filter", () => {
    expect(needsHref("all")).toBe("/admin/articles?needs=any");
    expect(needsHref("aiDraft")).toBe("/admin/articles?needs=aiDraft");
  });
});

describe("latestPerArticle", () => {
  it("keeps the first row of each article and stops at the limit", () => {
    const rows = [
      { articleId: "a", n: 1 },
      { articleId: "a", n: 2 },
      { articleId: "b", n: 3 },
      { articleId: "c", n: 4 },
    ];
    expect(latestPerArticle(rows, 2)).toEqual([
      { articleId: "a", n: 1 },
      { articleId: "b", n: 3 },
    ]);
    expect(latestPerArticle(rows, 5).map((row) => row.n)).toEqual([1, 3, 4]);
  });
});

describe("retryErrorKey", () => {
  it("names a lost session, a lost connection and anything else", () => {
    expect(retryErrorKey("UNAUTHORIZED")).toBe("dash.error.forbidden");
    expect(retryErrorKey("FORBIDDEN")).toBe("dash.error.forbidden");
    expect(retryErrorKey("NETWORK")).toBe("dash.error.network");
    expect(retryErrorKey("INTERNAL_ERROR")).toBe("dash.error.generic");
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/shared/lib/utils/initials.test.ts src/features/dashboard`
Expected: FAIL, five files, each with "Failed to resolve import" (the modules do not exist yet).

- [ ] **Step 3: Write the types**

`src/features/dashboard/_internal/types.ts` (the whole file):

```ts
import type { AiFeatureName } from "@/shared/lib/ai/metered";
import type { Locale } from "@/shared/lib/i18n/config";

/** The same four states as the articles feature's IndexStatus (the `IndexStatus` enum of prisma/schema.prisma). */
export type IndexState = "READY" | "PENDING" | "FAILED" | "NONE";
export type UserRole = "USER" | "STAFF" | "ADMIN";

/** Why an article is in the "needs action" list (plan 1G decision 3). Every group is counted per article. */
export type NeedKind = "noEnglish" | "aiDraft" | "indexFailed";

export interface NeedItem {
  kind: NeedKind;
  articleId: string;
  /** the Thai title */
  title: string;
  /** the Thai name of the category; null: the article has none */
  categoryName: string | null;
  /** indexFailed: the language that failed, "both" when Thai and English did; aiDraft: "en"; noEnglish: null */
  locale: Locale | "both" | null;
  /** ISO time. noEnglish: when Thai was published; aiDraft: when the draft was written; indexFailed: the last edit of a failed text */
  at: string;
}

export interface TopArticle {
  articleId: string;
  title: string;
  categoryName: string | null;
  views: number;
}

export interface RecentEdit {
  articleId: string;
  title: string;
  categoryName: string | null;
  /** the languages the article has, Thai first */
  locales: Locale[];
  /** the display name of the person who saved last; null: the account is gone, or the last write was an AI draft */
  editorName: string | null;
  /** true: the last write was an AI translation draft, not a person's save */
  byAi: boolean;
  /** ISO time of the last write */
  updatedAt: string;
}

/** One Bangkok calendar day of AI calls. */
export interface UsageDay {
  /** YYYY-MM-DD, a day in Asia/Bangkok */
  day: string;
  calls: Record<AiFeatureName, number>;
  tokens: Record<AiFeatureName, number>;
}

export interface UsageTotals {
  calls: Record<AiFeatureName, number>;
  tokens: Record<AiFeatureName, number>;
  allCalls: number;
  allTokens: number;
}

export interface UserCounts {
  /** active accounts per role */
  active: Record<UserRole, number>;
  /** accounts with isActive = false, any role */
  closed: number;
}

/** Everything the /admin home shows. Every number is read from the database when the page is rendered. */
export interface DashboardData {
  /** ISO time the numbers were read; relative times on the page are measured from it */
  generatedAt: string;
  articles: {
    total: number;
    /** articles whose Thai text is PUBLISHED */
    published: number;
    /** articles whose Thai text is a DRAFT */
    draft: number;
    /** the sum of view_count */
    views: number;
  };
  translations: { publishedTh: number; publishedEn: number; aiDrafts: number };
  categories: { total: number; active: number };
  /** PUBLISHED translations by index state */
  index: Record<IndexState, number>;
  needs: {
    /** articles in at least one group, each counted once: what `/admin/articles?needs=any` lists */
    total: number;
    /** articles per group, the real totals; an article in two groups is in both, so the sum can exceed `total` */
    counts: Record<NeedKind, number>;
    /** the newest articles of each kind (at most NEEDS_SHOWN per kind), newest first */
    items: NeedItem[];
  };
  topViewed: TopArticle[];
  recent: RecentEdit[];
  usage: { days: UsageDay[]; totals: UsageTotals };
  /** null unless the reader is an ADMIN */
  users: UserCounts | null;
}
```

- [ ] **Step 4: Write the texts and register them**

`src/shared/lib/i18n/messages/dashboard.ts` (the whole file):

```ts
import type { Message } from "../messages";

/** The /admin home (plan 1G). */
export const MESSAGES: Record<string, Message> = {
  "dash.greeting": { th: "สวัสดี {name}", en: "Hello, {name}" },
  "dash.summary.both": {
    th: "วันนี้มี {needs} รายการที่ต้องดำเนินการ และ AI ร่างคำแปลไว้ {drafts} บทความรอคุณตรวจ",
    en: "{needs} items need action today, and {drafts} AI translation drafts are waiting for your review.",
  },
  "dash.summary.needs": { th: "วันนี้มี {needs} รายการที่ต้องดำเนินการ", en: "{needs} items need action today." },
  "dash.summary.none": { th: "วันนี้ไม่มีรายการที่ต้องดำเนินการ", en: "Nothing needs action today." },
  "dash.action.newCategory": { th: "เพิ่มหมวดหมู่", en: "Add a category" },
  "dash.action.newArticle": { th: "เขียนบทความใหม่", en: "Write a new article" },

  "dash.kpi.label": { th: "ตัวเลขสรุป", en: "Summary figures" },
  "dash.kpi.articles": { th: "บทความทั้งหมด", en: "All articles" },
  "dash.kpi.articles.sub": { th: "เผยแพร่ {published} · ร่าง {draft}", en: "{published} published · {draft} drafts" },
  "dash.kpi.published": { th: "เผยแพร่แล้ว", en: "Published" },
  "dash.kpi.published.sub": { th: "ไทย {th} · English {en}", en: "Thai {th} · English {en}" },
  "dash.kpi.drafts": { th: "ฉบับร่าง", en: "Drafts" },
  "dash.kpi.drafts.sub": { th: "ยังไม่เผยแพร่", en: "Not published yet" },
  "dash.kpi.aiDrafts": { th: "ร่างคำแปล AI รอตรวจ", en: "AI drafts to review" },
  "dash.kpi.aiDrafts.sub": { th: "ต้องบันทึกก่อนเผยแพร่", en: "Save before publishing" },
  "dash.kpi.categories": { th: "หมวดหมู่", en: "Categories" },
  "dash.kpi.categories.sub": { th: "เฉลี่ย {n} บทความต่อหมวด", en: "{n} articles per category on average" },
  "dash.kpi.categories.none": { th: "ยังไม่มีหมวดหมู่", en: "No categories yet" },
  "dash.kpi.views": { th: "ยอดเข้าชมรวม", en: "Total views" },
  "dash.kpi.views.sub": { th: "รวมทุกบทความ", en: "All articles together" },

  "dash.needs.title": { th: "ต้องดำเนินการ", en: "Needs action" },
  "dash.needs.all": { th: "ดูทั้งหมด", en: "See all" },
  "dash.needs.filter.label": { th: "กรองรายการที่ต้องดำเนินการ", en: "Filter the items" },
  "dash.needs.filter.all": { th: "ทั้งหมด", en: "All" },
  "dash.needs.kind.noEnglish": { th: "ยังไม่มี English", en: "No English yet" },
  "dash.needs.kind.aiDraft": { th: "ร่าง AI รอตรวจ", en: "AI draft to review" },
  "dash.needs.kind.indexFailed": { th: "ดัชนีล้มเหลว", en: "Index failed" },
  "dash.needs.detail.noEnglish": { th: "มีเฉพาะภาษาไทย", en: "Thai only" },
  "dash.needs.detail.aiDraft": { th: "AI ร่างฉบับ English {when}", en: "AI drafted the English text {when}" },
  "dash.needs.detail.indexFailed.th": { th: "ฉบับภาษาไทยทำดัชนีไม่สำเร็จ", en: "The Thai text failed to index" },
  "dash.needs.detail.indexFailed.en": { th: "ฉบับ English ทำดัชนีไม่สำเร็จ", en: "The English text failed to index" },
  "dash.needs.detail.indexFailed.both": {
    th: "ฉบับภาษาไทยและ English ทำดัชนีไม่สำเร็จ",
    en: "The Thai and English texts failed to index",
  },
  "dash.needs.go.noEnglish": { th: "เพิ่มคำแปล", en: "Add a translation" },
  "dash.needs.go.aiDraft": { th: "ตรวจและบันทึก", en: "Review and save" },
  "dash.needs.go.indexFailed": { th: "ดูรายละเอียด", en: "See details" },
  "dash.needs.empty": { th: "ไม่มีรายการที่ต้องดำเนินการ", en: "Nothing needs action." },
  "dash.needs.emptyKind": { th: "ไม่มีรายการในกลุ่มนี้", en: "Nothing in this group." },
  "dash.needs.more": { th: "แสดง {shown} จาก {total} รายการ", en: "Showing {shown} of {total}" },

  "dash.index.title": { th: "ดัชนีค้นหา", en: "Search index" },
  "dash.index.sub": {
    th: "คำแปลที่เผยแพร่แล้ว {total} ฉบับ (ไทย {th} · English {en})",
    en: "{total} published translations (Thai {th} · English {en})",
  },
  "dash.index.READY": { th: "พร้อมใช้", en: "Ready" },
  "dash.index.PENDING": { th: "รอทำดัชนี", en: "Waiting" },
  "dash.index.FAILED": { th: "ล้มเหลว", en: "Failed" },
  "dash.index.NONE": { th: "ยังไม่ทำ", en: "Not indexed" },
  "dash.index.bar": {
    th: "สถานะดัชนี: พร้อมใช้ {ready} รอทำดัชนี {pending} ล้มเหลว {failed} ยังไม่ทำ {none}",
    en: "Index states: {ready} ready, {pending} waiting, {failed} failed, {none} not indexed",
  },
  "dash.index.empty": { th: "ยังไม่มีคำแปลที่เผยแพร่", en: "No published translations yet." },
  "dash.index.retry": { th: "ทำดัชนีที่ล้มเหลวใหม่ ({n})", en: "Re-index the failed ones ({n})" },
  "dash.index.retry.done": { th: "ส่งเข้าคิวทำดัชนีแล้ว {n} ฉบับ", en: "{n} translations queued for indexing." },
  "dash.index.retry.none": { th: "ไม่มีฉบับที่ล้มเหลวเหลืออยู่", en: "Nothing is failed any more." },
  "dash.error.forbidden": { th: "คุณไม่มีสิทธิ์ทำรายการนี้ กรุณาเข้าสู่ระบบใหม่", en: "You cannot do this. Please sign in again." },
  "dash.error.network": { th: "เชื่อมต่อไม่ได้ กรุณาลองใหม่", en: "No connection. Please try again." },
  "dash.error.generic": { th: "ทำรายการไม่สำเร็จ กรุณาลองใหม่", en: "That did not work. Please try again." },

  "dash.users.title": { th: "ผู้ใช้", en: "Users" },
  "dash.users.adminOnly": { th: "เฉพาะ ADMIN", en: "ADMIN only" },
  "dash.users.active": { th: "บัญชีที่ใช้งานอยู่ แยกตามบทบาท", en: "Active accounts by role" },
  "dash.users.closed": { th: "บัญชีที่ปิดแล้ว {n}", en: "Closed accounts: {n}" },
  "dash.users.manage": { th: "จัดการผู้ใช้", en: "Manage users" },

  "dash.top.title": { th: "บทความยอดนิยม", en: "Most viewed" },
  "dash.top.sub": { th: "ยอดเข้าชมสะสม", en: "All-time views" },
  "dash.top.views": { th: "เข้าชม {n} ครั้ง", en: "{n} views" },
  "dash.top.empty": { th: "ยังไม่มียอดเข้าชม", en: "No views yet." },

  "dash.recent.title": { th: "แก้ไขล่าสุด", en: "Recently edited" },
  "dash.recent.all": { th: "บทความทั้งหมด", en: "All articles" },
  "dash.recent.empty": { th: "ยังไม่มีบทความ เริ่มจากเขียนบทความแรก", en: "No articles yet. Start by writing the first one." },
  "dash.recent.ai": { th: "AI ร่างคำแปล", en: "AI draft" },
  "dash.recent.unknown": { th: "ไม่ทราบผู้แก้ไข", en: "Unknown editor" },
  "dash.lang.th": { th: "ไทย", en: "Thai" },
  "dash.lang.en": { th: "English", en: "English" },

  "dash.usage.title": { th: "การใช้ AI 30 วันล่าสุด", en: "AI usage, last 30 days" },
  "dash.usage.calls": { th: "ครั้งที่เรียกใช้", en: "Calls" },
  "dash.usage.tokens": { th: "โทเค็นรวม", en: "Total tokens" },
  "dash.usage.feature.EMBED_DOCUMENT": { th: "ทำดัชนีเอกสาร", en: "Indexing" },
  "dash.usage.feature.EMBED_QUERY": { th: "ค้นหา", en: "Search" },
  "dash.usage.feature.TRANSLATE": { th: "ร่างคำแปล", en: "Translation drafts" },
  "dash.usage.legend": { th: "{label} {calls} ครั้ง", en: "{label}: {calls} calls" },
  "dash.usage.legendTokens": { th: "{label} {calls} ครั้ง · {tokens} โทเค็น", en: "{label}: {calls} calls · {tokens} tokens" },
  "dash.usage.summary": {
    th: "ใน 30 วันล่าสุดเรียกใช้ AI {calls} ครั้ง รวม {tokens} โทเค็น วันที่ใช้มากที่สุดคือ {day} ({max} ครั้ง)",
    en: "In the last 30 days: {calls} AI calls and {tokens} tokens. The busiest day was {day} ({max} calls).",
  },
  "dash.usage.empty": { th: "ยังไม่มีการเรียกใช้ AI ในช่วง 30 วันนี้", en: "No AI calls in these 30 days." },
  "dash.usage.bar": { th: "{day}: {label} {calls} ครั้ง", en: "{day}: {label}, {calls} calls" },
  "dash.usage.table": { th: "แสดงเป็นตาราง", en: "Show as a table" },
  "dash.usage.col.day": { th: "วันที่", en: "Date" },
  "dash.usage.col.total": { th: "รวม", en: "Total" },
  "dash.usage.tokensNote": {
    th: "การทำดัชนีและการค้นหาใช้ embedding ซึ่งไม่รายงานจำนวนโทเค็น จึงนับได้เฉพาะจำนวนครั้ง",
    en: "Indexing and search use embeddings, which report no token count, so only their calls are counted.",
  },

  "dash.number.million": { th: "{n} ล้าน", en: "{n}M" },
  "dash.time.now": { th: "เมื่อสักครู่", en: "just now" },
  "dash.time.minutes": { th: "เมื่อ {n} นาทีที่แล้ว", en: "{n} min ago" },
  "dash.time.hours": { th: "เมื่อ {n} ชั่วโมงที่แล้ว", en: "{n} hr ago" },
  "dash.time.yesterday": { th: "เมื่อวานนี้ {time}", en: "yesterday {time}" },
  "dash.time.days": { th: "เมื่อ {n} วันที่แล้ว", en: "{n} days ago" },

  "dash.unavailable.title": { th: "โหลดข้อมูลภาพรวมไม่สำเร็จ", en: "The overview could not be loaded" },
  "dash.unavailable.body": {
    th: "กรุณาลองใหม่อีกครั้ง หน้าอื่นของหลังบ้านยังใช้งานได้",
    en: "Please try again. The other admin pages still work.",
  },
  "dash.unavailable.retry": { th: "ลองใหม่", en: "Try again" },
};
```

`src/shared/lib/i18n/messages.ts`:

```diff
--- a/src/shared/lib/i18n/messages.ts
+++ b/src/shared/lib/i18n/messages.ts
@@ -9,6 +9,7 @@ import { MESSAGES as portal } from "./messages/portal";
 import { MESSAGES as search } from "./messages/search";
 import { MESSAGES as users } from "./messages/users";
 import { MESSAGES as settings } from "./messages/settings";
+import { MESSAGES as dashboard } from "./messages/dashboard";
 
 /**
  * UI message dictionary (Thai / English): the one source of system UI strings. Not for content (articles, categories),
@@ -30,4 +31,5 @@ export const UI_MESSAGES: Record<string, Message> = {
   ...search,
   ...users,
   ...settings,
+  ...dashboard,
 };
```

- [ ] **Step 5: Write the helpers**

`src/shared/lib/utils/initials.ts` (the whole file):

```ts
const THAI_CONSONANT = /[ก-ฮ]/g;
const LETTER = /[\p{L}\p{N}]/u;

/**
 * Up to two characters for an avatar circle. A Thai name gives the first two consonants of its first word ("สมชาย ใจดี":
 * "สม"), so no vowel or tone mark stands alone; any other name gives the first letter of its first two words
 * ("E2E Admin": "EA"), or the first two letters of a single word. "?" when the name has no letter.
 */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => LETTER.test(word));
  if (words.length === 0) return "?";
  const thai = words[0].match(THAI_CONSONANT);
  if (thai) return thai.slice(0, 2).join("");
  const letters = (word: string) => [...word].filter((ch) => LETTER.test(ch));
  const picked = words.length === 1 ? letters(words[0]).slice(0, 2) : [letters(words[0])[0], letters(words[1])[0]];
  return picked.join("").toUpperCase();
}
```

`src/features/dashboard/_internal/time.ts` (the whole file):

```ts
/** Asia/Bangkok is UTC+7 all year (no daylight saving), so a calendar day there is the UTC clock moved by seven hours. */
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** How many days the AI usage chart covers, today included. */
export const USAGE_DAYS = 30;

/** The calendar day in Bangkok at this instant, as YYYY-MM-DD. */
export function bangkokDay(at: Date): string {
  return new Date(at.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

/** The instant a Bangkok calendar day (YYYY-MM-DD) starts. */
export function bangkokDayStart(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) - BANGKOK_OFFSET_MS);
}

/** Whole Bangkok calendar days from `earlier` to `later`: 0 on the same day, 1 for yesterday. */
export function bangkokDaysBetween(earlier: Date, later: Date): number {
  return Math.round((bangkokDayStart(bangkokDay(later)).getTime() - bangkokDayStart(bangkokDay(earlier)).getTime()) / DAY_MS);
}

/**
 * The last `days` Bangkok calendar days, oldest first and ending today, with the instants that bound them:
 * `start` is included, `end` (the start of tomorrow) is not.
 */
export function usageWindow(now: Date, days: number = USAGE_DAYS): { days: string[]; start: Date; end: Date } {
  const todayStart = bangkokDayStart(bangkokDay(now)).getTime();
  const list = Array.from({ length: days }, (_, i) => bangkokDay(new Date(todayStart - (days - 1 - i) * DAY_MS)));
  return { days: list, start: new Date(todayStart - (days - 1) * DAY_MS), end: new Date(todayStart + DAY_MS) };
}
```

`src/features/dashboard/_internal/format.ts` (the whole file). `Intl`'s compact notation gives "2.36M" for Thai, so millions are written with the message `dash.number.million`:

```ts
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { bangkokDaysBetween } from "./time";

/** Thai dates use the Buddhist calendar (2569); English dates use the Gregorian one (2026). */
const TAG: Record<Locale, string> = { th: "th-TH-u-ca-buddhist", en: "en-GB" };
const ZONE = "Asia/Bangkok";

/** "วันพฤหัสบดีที่ 10 ธันวาคม 2569" / "Thursday, 10 December 2026": the day in Bangkok at this instant. */
export function longDate(locale: Locale, at: Date): string {
  return new Intl.DateTimeFormat(TAG[locale], { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: ZONE }).format(at);
}

/** A calendar day (YYYY-MM-DD) as "11 พ.ย." / "11 Nov", or with the year when `withYear`. */
export function shortDay(locale: Locale, day: string, withYear = false): string {
  return new Intl.DateTimeFormat(TAG[locale], { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00.000Z`),
  );
}

/** "11 พ.ย. – 10 ธ.ค. 2569" */
export function dayRange(locale: Locale, first: string, last: string): string {
  return `${shortDay(locale, first)} – ${shortDay(locale, last, true)}`;
}

/** 12486 as "12,486". */
export function wholeNumber(locale: Locale, value: number): string {
  return new Intl.NumberFormat(TAG[locale], { maximumFractionDigits: 0 }).format(value);
}

/** A large count in a short form: from one million up "2.36 ล้าน" / "2.36M"; below that the whole number. */
export function compactNumber(locale: Locale, value: number): string {
  if (value < 1_000_000) return wholeNumber(locale, value);
  const millions = new Intl.NumberFormat(TAG[locale], { maximumFractionDigits: 2 }).format(value / 1_000_000);
  return translate(locale, "dash.number.million", { n: millions });
}

/** Articles per category with at most one decimal ("8", "7.3"); null when there is no category to divide by. */
export function averagePerCategory(locale: Locale, articles: number, categories: number): string | null {
  if (categories <= 0) return null;
  return new Intl.NumberFormat(TAG[locale], { maximumFractionDigits: 1 }).format(articles / categories);
}

/**
 * How long ago, read in Bangkok: "เมื่อสักครู่", "เมื่อ 12 นาทีที่แล้ว", "เมื่อ 5 ชั่วโมงที่แล้ว" (the same day),
 * "เมื่อวานนี้ 16:42", "เมื่อ 3 วันที่แล้ว" (up to 6), then the date "3 ธ.ค. 2569". A time in the future reads as "just now".
 */
export function relativeTime(locale: Locale, iso: string, now: Date): string {
  const then = new Date(iso);
  const elapsed = now.getTime() - then.getTime();
  if (elapsed < 60_000) return translate(locale, "dash.time.now");
  if (elapsed < 3_600_000) return translate(locale, "dash.time.minutes", { n: Math.floor(elapsed / 60_000) });
  const days = bangkokDaysBetween(then, now);
  if (days <= 0) return translate(locale, "dash.time.hours", { n: Math.floor(elapsed / 3_600_000) });
  if (days === 1) {
    const time = new Intl.DateTimeFormat(TAG[locale], { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: ZONE }).format(then);
    return translate(locale, "dash.time.yesterday", { time });
  }
  if (days < 7) return translate(locale, "dash.time.days", { n: days });
  return new Intl.DateTimeFormat(TAG[locale], { day: "numeric", month: "short", year: "numeric", timeZone: ZONE }).format(then);
}
```

`src/features/dashboard/_internal/usage-chart.ts` (the whole file):

```ts
import type { AiFeatureName } from "@/shared/lib/ai/metered";
import type { UsageDay, UsageTotals } from "./types";

/** The features in stacking order (the first is at the bottom of a bar), which is also the order of the legend. */
export const USAGE_FEATURES: readonly AiFeatureName[] = ["EMBED_DOCUMENT", "EMBED_QUERY", "TRANSLATE"];

/** One row of the usage query: a Bangkok day, a feature, its calls and tokens. */
export interface UsageRow {
  day: string;
  feature: string;
  calls: number;
  tokens: number;
}

const zero = (): Record<AiFeatureName, number> => ({ EMBED_DOCUMENT: 0, EMBED_QUERY: 0, TRANSLATE: 0 });
const isFeature = (value: string): value is AiFeatureName => (USAGE_FEATURES as readonly string[]).includes(value);

/** One entry per day of `days`, in that order; a day without rows is all zeros. Rows of other days or features are dropped. */
export function fillUsageDays(days: readonly string[], rows: readonly UsageRow[]): UsageDay[] {
  const byDay = new Map<string, UsageDay>(days.map((day) => [day, { day, calls: zero(), tokens: zero() }]));
  for (const row of rows) {
    const slot = byDay.get(row.day);
    if (!slot || !isFeature(row.feature)) continue;
    slot.calls[row.feature] += row.calls;
    slot.tokens[row.feature] += row.tokens;
  }
  return [...byDay.values()];
}

/** The calls of one day, every feature together. */
export function dayCalls(day: UsageDay): number {
  return USAGE_FEATURES.reduce((sum, feature) => sum + day.calls[feature], 0);
}

export function usageTotals(days: readonly UsageDay[]): UsageTotals {
  const calls = zero();
  const tokens = zero();
  for (const day of days) {
    for (const feature of USAGE_FEATURES) {
      calls[feature] += day.calls[feature];
      tokens[feature] += day.tokens[feature];
    }
  }
  const all = (values: Record<AiFeatureName, number>) => USAGE_FEATURES.reduce((sum, feature) => sum + values[feature], 0);
  return { calls, tokens, allCalls: all(calls), allTokens: all(tokens) };
}

/** The day with the most calls (the earliest of equals); null when no day has a call. */
export function busiestDay(days: readonly UsageDay[]): UsageDay | null {
  let best: UsageDay | null = null;
  for (const day of days) if (dayCalls(day) > (best ? dayCalls(best) : 0)) best = day;
  return best;
}

export interface UsageSegment {
  feature: AiFeatureName;
  calls: number;
  y: number;
  height: number;
}

export interface UsageBar {
  day: string;
  total: number;
  x: number;
  width: number;
  /** bottom first; a feature without calls that day has no segment */
  segments: UsageSegment[];
}

/**
 * The stacked bars of the chart inside a box of `width` by `height` units, `gap` units between bars. The tallest day
 * fills the height; y grows downwards as in SVG, so a segment's `y` is its top edge.
 */
export function usageBars(days: readonly UsageDay[], box: { width: number; height: number; gap: number }): { max: number; bars: UsageBar[] } {
  const max = Math.max(0, ...days.map(dayCalls));
  const width = days.length > 0 ? (box.width - box.gap * (days.length - 1)) / days.length : 0;
  const bars = days.map((day, index): UsageBar => {
    let top = box.height;
    const segments: UsageSegment[] = [];
    for (const feature of USAGE_FEATURES) {
      const calls = day.calls[feature];
      if (calls === 0) continue;
      const height = (calls / max) * box.height;
      top -= height;
      segments.push({ feature, calls, y: top, height });
    }
    return { day: day.day, total: dayCalls(day), x: index * (width + box.gap), width, segments };
  });
  return { max, bars };
}

/** Which bars get a date under them: every seventh from the first, and the last (30 days: 0, 7, 14, 21, 29). */
export function axisLabelIndexes(count: number): number[] {
  if (count <= 0) return [];
  const indexes: number[] = [];
  for (let index = 0; index < count - 4; index += 7) indexes.push(index);
  if (indexes[indexes.length - 1] !== count - 1) indexes.push(count - 1);
  return indexes;
}
```

`src/features/dashboard/_internal/view.ts` (the whole file):

```ts
import type { NeedKind } from "./types";

/** The filter pills of the "needs action" card. */
export type NeedFilter = "all" | NeedKind;

/** The groups in the order of their pills (the approved design). */
export const NEED_KINDS: readonly NeedKind[] = ["noEnglish", "aiDraft", "indexFailed"];

/** Rows the "needs action" card shows at once, and rows the service reads per kind. */
export const NEEDS_SHOWN = 6;

/** The rows to show under a filter pill: the first `limit` of that kind, in the order given. */
export function visibleNeeds<T extends { kind: NeedKind }>(items: readonly T[], filter: NeedFilter, limit: number = NEEDS_SHOWN): T[] {
  return items.filter((item) => filter === "all" || item.kind === filter).slice(0, limit);
}

/** The article list with the same filter: where "see all" leads. */
export function needsHref(filter: NeedFilter): string {
  return `/admin/articles?needs=${filter === "all" ? "any" : filter}`;
}

/** The first row of each article, in the order given, at most `limit` articles. */
export function latestPerArticle<T extends { articleId: string }>(rows: readonly T[], limit: number): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of rows) {
    if (seen.has(row.articleId)) continue;
    seen.add(row.articleId);
    out.push(row);
    if (out.length === limit) break;
  }
  return out;
}

/** The message to show when "re-index the failed ones" was refused or did not arrive. `code` is the API's error code. */
export function retryErrorKey(code: string): string {
  if (code === "UNAUTHORIZED" || code === "FORBIDDEN") return "dash.error.forbidden";
  if (code === "NETWORK") return "dash.error.network";
  return "dash.error.generic";
}
```

- [ ] **Step 6: Run the tests and the checks**

Run: `npx vitest run src/shared/lib/utils/initials.test.ts src/features/dashboard src/shared/lib/i18n`
Expected: PASS (the five new files and the message tests, which check that every key has Thai and English text).

Run: `npm run type-check && npm run lint`
Expected: no error.

- [ ] **Step 7: Commit**

```bash
git add src/shared/lib/utils/initials.ts src/shared/lib/utils/initials.test.ts src/features/dashboard/_internal src/shared/lib/i18n/messages/dashboard.ts src/shared/lib/i18n/messages.ts
git commit -m "feat(1G): dashboard helpers, types and texts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The dashboard service

**Files:**
- Create: `src/features/dashboard/_internal/dashboard.service.ts`
- Create: `src/features/dashboard/server.ts`
- Test: `tests/db/dashboard.db.test.ts`

**Interfaces:**
- Consumes (Task 1): `usageWindow`, `fillUsageDays`, `usageTotals`, `UsageRow`, `latestPerArticle`, `NEEDS_SHOWN`, the types of `types.ts`. Existing: `prisma` from `@/shared/lib/infra/prisma`, `logger` from `@/shared/lib/infra/logger`; test helpers `resetContent` (`tests/db/content-helpers.ts`) and `article`, `category`, `staffUser` (`tests/db/search-helpers.ts`).
- Produces, from `@/features/dashboard/server`:
  - `getDashboard(options: { includeUsers: boolean; now?: Date }): Promise<DashboardData>`: throws when a query fails; `users` is `null` unless `includeUsers` is true
  - `countAiDrafts(): Promise<number>`: never throws (logs and answers 0)
  - `TOP_VIEWED = 8`, `RECENT_EDITS = 5`, type `DashboardOptions`, and the types of Task 1

Rules the queries follow (decisions 2 to 5, 8 to 10): aggregates only; the three needs groups and `needs.total` count **articles** (`count(DISTINCT article_id)`, and one `count(*) FILTER` over `articles` with the same three conditions as the list filter of Task 4), while `index` and `translations` count translations; time bounds are passed as ISO text and cast with `::timestamptz`; the usage day is `(created_at AT TIME ZONE 'Asia/Bangkok')::date`; the users query runs only when `includeUsers` is true; nothing is logged but a component name and an error message.

- [ ] **Step 1: Write the failing db test**

`tests/db/dashboard.db.test.ts` (the whole file):

```ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { countAiDrafts, getDashboard } from "@/features/dashboard/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";
import { article, category, staffUser } from "./search-helpers";

/** 10:00 on 10 December 2026 in Bangkok. */
const NOW = new Date("2026-12-10T03:00:00.000Z");

beforeEach(async () => {
  await resetContent();
  await prisma.$executeRawUnsafe(`TRUNCATE "ai_usage"`);
});

afterAll(async () => {
  await prisma.$disconnect();
});

const setIndex = (translationId: string, status: "READY" | "FAILED" | "NONE") =>
  prisma.$executeRawUnsafe(`UPDATE article_translations SET index_status = '${status}' WHERE id = $1::uuid`, translationId);
const touch = (translationId: string, at: string) =>
  prisma.$executeRawUnsafe(`UPDATE article_translations SET updated_at = $2::timestamptz, published_at = CASE WHEN published_at IS NULL THEN NULL ELSE $2::timestamptz END WHERE id = $1::uuid`, translationId, at);
const usage = (feature: "EMBED_DOCUMENT" | "EMBED_QUERY" | "TRANSLATE", at: string, tokens = 0) =>
  prisma.aiUsage.create({ data: { feature, model: "test", inputTokens: tokens, outputTokens: 0, createdAt: new Date(at) } });

describe("getDashboard on an empty database", () => {
  it("answers zeros, empty lists and 30 empty days", async () => {
    const data = await getDashboard({ includeUsers: true, now: NOW });
    expect(data.generatedAt).toBe(NOW.toISOString());
    expect(data.articles).toEqual({ total: 0, published: 0, draft: 0, views: 0 });
    expect(data.translations).toEqual({ publishedTh: 0, publishedEn: 0, aiDrafts: 0 });
    expect(data.categories).toEqual({ total: 0, active: 0 });
    expect(data.index).toEqual({ READY: 0, PENDING: 0, FAILED: 0, NONE: 0 });
    expect(data.needs).toEqual({ total: 0, counts: { noEnglish: 0, aiDraft: 0, indexFailed: 0 }, items: [] });
    expect(data.topViewed).toEqual([]);
    expect(data.recent).toEqual([]);
    expect(data.usage.days).toHaveLength(30);
    expect(data.usage.totals.allCalls).toBe(0);
    expect(data.users).toEqual({ active: { USER: 0, STAFF: 0, ADMIN: 0 }, closed: 0 });
    expect(await countAiDrafts()).toBe(0);
  });
});

describe("getDashboard with content", () => {
  /**
   * Four articles by "Staff":
   *  A (category การเงิน): Thai and English published, English index FAILED, 12 views.
   *  B (category การเงิน): Thai published, no English, 3 views.
   *  C (no category): Thai published, English an AI draft.
   *  D (no category): Thai draft.
   */
  async function seed() {
    const userId = await staffUser();
    const money = await category("money", "การเงิน", "Finance");
    await category("hidden", "ซ่อน", undefined, false);
    const a = await article(userId, {
      categoryId: money,
      th: { title: "ค่าเทอม", content: "<p>ก</p>", status: "PUBLISHED" },
      en: { title: "Tuition", content: "<p>a</p>", status: "PUBLISHED" },
    });
    const b = await article(userId, { categoryId: money, th: { title: "ทุนการศึกษา", content: "<p>ข</p>", status: "PUBLISHED" } });
    const c = await article(userId, {
      th: { title: "หอพัก", content: "<p>ค</p>", status: "PUBLISHED" },
      en: { title: "[fake] หอพัก", content: "<p>c</p>" },
    });
    const d = await article(userId, { th: { title: "ร่างอยู่", content: "<p>ง</p>" } });

    await prisma.articleTranslation.update({ where: { id: c.en! }, data: { aiDrafted: true } });
    await prisma.article.update({ where: { id: a.id }, data: { viewCount: 12 } });
    await prisma.article.update({ where: { id: b.id }, data: { viewCount: 3 } });
    await setIndex(a.th, "READY");
    await setIndex(a.en!, "FAILED");
    await setIndex(b.th, "READY");
    // Times last, so nothing above moves them: D oldest, then A, B, and C's AI draft newest.
    await touch(d.th, "2026-12-06T02:00:00.000Z");
    await touch(a.th, "2026-12-07T02:00:00.000Z");
    await touch(a.en!, "2026-12-08T02:00:00.000Z");
    await touch(b.th, "2026-12-09T02:00:00.000Z");
    await touch(c.th, "2026-12-09T03:00:00.000Z");
    await touch(c.en!, "2026-12-10T01:00:00.000Z");
    return { a, b, c, d };
  }

  it("counts articles, translations, categories, views and index states", async () => {
    await seed();
    const data = await getDashboard({ includeUsers: false, now: NOW });
    expect(data.articles).toEqual({ total: 4, published: 3, draft: 1, views: 15 });
    expect(data.translations).toEqual({ publishedTh: 3, publishedEn: 1, aiDrafts: 1 });
    expect(data.categories).toEqual({ total: 2, active: 1 });
    // A's Thai and B's Thai are READY, A's English FAILED, C's Thai still PENDING from its save.
    expect(data.index).toEqual({ READY: 2, PENDING: 1, FAILED: 1, NONE: 0 });
    expect(data.users).toBeNull();
    expect(await countAiDrafts()).toBe(1);
  });

  it("lists what needs action, newest first, with the real counts", async () => {
    const { a, b, c } = await seed();
    const { needs } = await getDashboard({ includeUsers: false, now: NOW });
    expect(needs.counts).toEqual({ noEnglish: 1, aiDraft: 1, indexFailed: 1 });
    expect(needs.total).toBe(3);
    expect(needs.items).toEqual([
      { kind: "aiDraft", articleId: c.id, title: "หอพัก", categoryName: null, locale: "en", at: "2026-12-10T01:00:00.000Z" },
      { kind: "noEnglish", articleId: b.id, title: "ทุนการศึกษา", categoryName: "การเงิน", locale: null, at: "2026-12-09T02:00:00.000Z" },
      { kind: "indexFailed", articleId: a.id, title: "ค่าเทอม", categoryName: "การเงิน", locale: "en", at: "2026-12-08T02:00:00.000Z" },
    ]);
  });

  it("counts a failed index per article, and an article in two groups once in the total", async () => {
    const { a, b } = await seed();
    // A: Thai fails too, so both of its texts are FAILED. B (Thai only): its Thai fails, so B is in two groups.
    await setIndex(a.th, "FAILED");
    await setIndex(b.th, "FAILED");
    const { needs, index } = await getDashboard({ includeUsers: false, now: NOW });
    expect(index.FAILED).toBe(3); // translations: the index card and the retry button
    expect(needs.counts).toEqual({ noEnglish: 1, aiDraft: 1, indexFailed: 2 }); // articles
    expect(needs.total).toBe(3); // A, B and C, each once
    expect(needs.items.filter((item) => item.kind === "indexFailed").map((item) => [item.articleId, item.locale])).toEqual([
      [b.id, "th"],
      [a.id, "both"],
    ]);
  });

  it("keeps the counts whole when a kind has more rows than the list shows", async () => {
    const userId = await staffUser();
    for (let n = 0; n < 8; n++) {
      await article(userId, { th: { title: `ไทยล้วน ${n}`, content: "<p>ก</p>", status: "PUBLISHED" } });
    }
    const { needs } = await getDashboard({ includeUsers: false, now: NOW });
    expect(needs.counts.noEnglish).toBe(8);
    expect(needs.items).toHaveLength(6);
  });

  it("ranks the most viewed articles and leaves out those nobody has opened", async () => {
    const { a, b } = await seed();
    const { topViewed } = await getDashboard({ includeUsers: false, now: NOW });
    expect(topViewed).toEqual([
      { articleId: a.id, title: "ค่าเทอม", categoryName: "การเงิน", views: 12 },
      { articleId: b.id, title: "ทุนการศึกษา", categoryName: "การเงิน", views: 3 },
    ]);
  });

  it("lists the last edit of each article once, with the editor's name, and no name for an AI draft", async () => {
    const { a, b, c, d } = await seed();
    const { recent } = await getDashboard({ includeUsers: false, now: NOW });
    expect(recent).toEqual([
      { articleId: c.id, title: "หอพัก", categoryName: null, locales: ["th", "en"], editorName: null, byAi: true, updatedAt: "2026-12-10T01:00:00.000Z" },
      { articleId: b.id, title: "ทุนการศึกษา", categoryName: "การเงิน", locales: ["th"], editorName: "Staff", byAi: false, updatedAt: "2026-12-09T02:00:00.000Z" },
      { articleId: a.id, title: "ค่าเทอม", categoryName: "การเงิน", locales: ["th", "en"], editorName: "Staff", byAi: false, updatedAt: "2026-12-08T02:00:00.000Z" },
      { articleId: d.id, title: "ร่างอยู่", categoryName: null, locales: ["th"], editorName: "Staff", byAi: false, updatedAt: "2026-12-06T02:00:00.000Z" },
    ]);
  });

  it("shows no editor once the account is deleted", async () => {
    const { b } = await seed();
    await prisma.user.deleteMany({});
    const { recent } = await getDashboard({ includeUsers: false, now: NOW });
    expect(recent.find((row) => row.articleId === b.id)).toMatchObject({ editorName: null, byAi: false });
  });
});

describe("AI usage (the day is a Bangkok day)", () => {
  it("puts a call in the Bangkok day it happened on and adds calls and tokens per feature", async () => {
    await usage("EMBED_QUERY", "2026-12-09T16:59:00.000Z"); // 23:59 on 9 December in Bangkok
    await usage("EMBED_QUERY", "2026-12-09T17:01:00.000Z"); // 00:01 on 10 December in Bangkok
    await usage("TRANSLATE", "2026-12-10T02:00:00.000Z", 700);
    await usage("TRANSLATE", "2026-12-10T02:30:00.000Z", 300);
    await usage("EMBED_DOCUMENT", "2026-11-10T17:00:00.000Z"); // the first instant of the window: 00:00 on 11 November
    await usage("EMBED_DOCUMENT", "2026-11-10T16:59:59.000Z"); // one second before the window
    await usage("EMBED_DOCUMENT", "2026-12-10T17:00:00.000Z"); // tomorrow in Bangkok

    const { usage: result } = await getDashboard({ includeUsers: false, now: NOW });
    const byDay = new Map(result.days.map((day) => [day.day, day]));
    expect(result.days[0].day).toBe("2026-11-11");
    expect(result.days[29].day).toBe("2026-12-10");
    expect(byDay.get("2026-11-11")!.calls).toEqual({ EMBED_DOCUMENT: 1, EMBED_QUERY: 0, TRANSLATE: 0 });
    expect(byDay.get("2026-12-09")!.calls).toEqual({ EMBED_DOCUMENT: 0, EMBED_QUERY: 1, TRANSLATE: 0 });
    expect(byDay.get("2026-12-10")!.calls).toEqual({ EMBED_DOCUMENT: 0, EMBED_QUERY: 1, TRANSLATE: 2 });
    expect(byDay.get("2026-12-10")!.tokens.TRANSLATE).toBe(1000);
    expect(result.totals).toEqual({
      calls: { EMBED_DOCUMENT: 1, EMBED_QUERY: 2, TRANSLATE: 2 },
      tokens: { EMBED_DOCUMENT: 0, EMBED_QUERY: 0, TRANSLATE: 1000 },
      allCalls: 5,
      allTokens: 1000,
    });
  });
});

describe("users (ADMIN only)", () => {
  it("counts active accounts per role and closed accounts, only when asked", async () => {
    await prisma.user.createMany({
      data: [
        { name: "A1", email: "a1@example.com", role: "ADMIN" },
        { name: "S1", email: "s1@example.com", role: "STAFF" },
        { name: "S2", email: "s2@example.com", role: "STAFF" },
        { name: "S3", email: "s3@example.com", role: "STAFF", isActive: false },
        { name: "U1", email: "u1@example.com", role: "USER" },
        { name: "U2", email: "u2@example.com", role: "USER", isActive: false },
      ],
    });
    expect((await getDashboard({ includeUsers: true, now: NOW })).users).toEqual({ active: { USER: 1, STAFF: 2, ADMIN: 1 }, closed: 2 });
    expect((await getDashboard({ includeUsers: false, now: NOW })).users).toBeNull();
  });
});
```

- [ ] **Step 2: Run it and see it fail**

Make sure no E2E run is in progress, then run: `npm run test:db`
Expected: `tests/db/dashboard.db.test.ts` FAILS with "Failed to resolve import" for `dashboard.service`; every other db file passes.

- [ ] **Step 3: Write the service**

`src/features/dashboard/_internal/dashboard.service.ts` (the whole file):

```ts
import "server-only";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import type { Locale } from "@/shared/lib/i18n/config";
import { usageWindow } from "./time";
import type { DashboardData, IndexState, NeedItem, NeedKind, RecentEdit, TopArticle, UserCounts, UserRole } from "./types";
import { fillUsageDays, usageTotals, type UsageRow } from "./usage-chart";
import { latestPerArticle, NEEDS_SHOWN } from "./view";

/** Rows of the "most viewed" card. */
export const TOP_VIEWED = 8;
/** Rows of the "recently edited" card. */
export const RECENT_EDITS = 5;

export interface DashboardOptions {
  /** true only for an ADMIN: the user counts are read and returned (spec §5: users are the ADMIN's business) */
  includeUsers: boolean;
  /** the instant "today" and the 30-day window are measured from; tests pass a fixed one */
  now?: Date;
}

/**
 * One pass over articles. `needs` counts the articles in at least one "needs action" group, each once: the same
 * three conditions as NEEDS in the articles service (`listArticles({ needs: "any" })`).
 */
async function articleCounts(): Promise<{ articles: DashboardData["articles"]; needs: number }> {
  const [row] = await prisma.$queryRaw<Array<{ total: number; published: number; views: number; needs: number }>>`
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE th.status = 'PUBLISHED')::int AS published,
           coalesce(sum(a.view_count), 0)::float8 AS views,
           count(*) FILTER (WHERE
             (th.status = 'PUBLISHED' AND NOT EXISTS (
               SELECT 1 FROM article_translations en WHERE en.article_id = a.id AND en.locale = 'en'))
             OR EXISTS (SELECT 1 FROM article_translations t WHERE t.article_id = a.id AND t.ai_drafted)
             OR EXISTS (SELECT 1 FROM article_translations t
                         WHERE t.article_id = a.id AND t.status = 'PUBLISHED' AND t.index_status = 'FAILED'))::int AS needs
    FROM articles a
    LEFT JOIN article_translations th ON th.article_id = a.id AND th.locale = 'th'`;
  return {
    articles: { total: row.total, published: row.published, draft: row.total - row.published, views: row.views },
    needs: row.needs,
  };
}

interface TranslationCounts {
  published_th: number;
  published_en: number;
  ai_drafts: number;
  ready: number;
  pending: number;
  failed: number;
  none: number;
  no_english: number;
  ai_draft_articles: number;
  failed_articles: number;
}

/**
 * One pass over article_translations: published per language, AI drafts and index states (per translation), and the
 * three "needs action" groups (per article: an article whose Thai and English both failed counts once).
 */
async function translationCounts(): Promise<TranslationCounts> {
  const [row] = await prisma.$queryRaw<TranslationCounts[]>`
    SELECT count(*) FILTER (WHERE t.status = 'PUBLISHED' AND t.locale = 'th')::int AS published_th,
           count(*) FILTER (WHERE t.status = 'PUBLISHED' AND t.locale = 'en')::int AS published_en,
           count(*) FILTER (WHERE t.ai_drafted)::int AS ai_drafts,
           count(*) FILTER (WHERE t.status = 'PUBLISHED' AND t.index_status = 'READY')::int AS ready,
           count(*) FILTER (WHERE t.status = 'PUBLISHED' AND t.index_status = 'PENDING')::int AS pending,
           count(*) FILTER (WHERE t.status = 'PUBLISHED' AND t.index_status = 'FAILED')::int AS failed,
           count(*) FILTER (WHERE t.status = 'PUBLISHED' AND t.index_status = 'NONE')::int AS none,
           count(*) FILTER (WHERE t.locale = 'th' AND t.status = 'PUBLISHED' AND NOT EXISTS (
             SELECT 1 FROM article_translations en WHERE en.article_id = t.article_id AND en.locale = 'en'))::int AS no_english,
           count(DISTINCT t.article_id) FILTER (WHERE t.ai_drafted)::int AS ai_draft_articles,
           count(DISTINCT t.article_id) FILTER (WHERE t.status = 'PUBLISHED' AND t.index_status = 'FAILED')::int AS failed_articles
    FROM article_translations t`;
  return row;
}

async function categoryCounts(): Promise<DashboardData["categories"]> {
  const [row] = await prisma.$queryRaw<Array<{ total: number; active: number }>>`
    SELECT count(*)::int AS total, count(*) FILTER (WHERE is_active)::int AS active FROM categories`;
  return row;
}

/** The newest NEEDS_SHOWN articles of each kind in one query, newest first. A kind lists an article once. */
async function needItems(): Promise<NeedItem[]> {
  const rows = await prisma.$queryRaw<
    Array<{ kind: NeedKind; article_id: string; locale: Locale | "both" | null; at: Date; title: string; category_name: string | null }>
  >`
    WITH picked AS (
      (SELECT 'noEnglish'::text AS kind, th.article_id, NULL::text AS locale, coalesce(th.published_at, th.updated_at) AS at
         FROM article_translations th
        WHERE th.locale = 'th' AND th.status = 'PUBLISHED'
          AND NOT EXISTS (SELECT 1 FROM article_translations en WHERE en.article_id = th.article_id AND en.locale = 'en')
        ORDER BY at DESC, th.article_id LIMIT ${NEEDS_SHOWN})
      UNION ALL
      (SELECT 'aiDraft', t.article_id, t.locale::text, t.updated_at
         FROM article_translations t
        WHERE t.ai_drafted
        ORDER BY t.updated_at DESC, t.article_id LIMIT ${NEEDS_SHOWN})
      UNION ALL
      (SELECT 'indexFailed', t.article_id, CASE WHEN count(*) > 1 THEN 'both' ELSE min(t.locale::text) END, max(t.updated_at) AS at
         FROM article_translations t
        WHERE t.status = 'PUBLISHED' AND t.index_status = 'FAILED'
        GROUP BY t.article_id
        ORDER BY at DESC, t.article_id LIMIT ${NEEDS_SHOWN})
    )
    SELECT p.kind, p.article_id, p.locale, p.at, th.title, ct.name AS category_name
    FROM picked p
    JOIN articles a ON a.id = p.article_id
    JOIN article_translations th ON th.article_id = a.id AND th.locale = 'th'
    LEFT JOIN category_translations ct ON ct.category_id = a.category_id AND ct.locale = 'th'
    ORDER BY p.at DESC, p.article_id, p.kind, p.locale`;
  return rows.map((row) => ({
    kind: row.kind,
    articleId: row.article_id,
    title: row.title,
    categoryName: row.category_name,
    locale: row.locale,
    at: row.at.toISOString(),
  }));
}

async function topViewed(): Promise<TopArticle[]> {
  const rows = await prisma.$queryRaw<Array<{ article_id: string; title: string; category_name: string | null; views: number }>>`
    SELECT a.id AS article_id, th.title, ct.name AS category_name, a.view_count AS views
    FROM articles a
    JOIN article_translations th ON th.article_id = a.id AND th.locale = 'th'
    LEFT JOIN category_translations ct ON ct.category_id = a.category_id AND ct.locale = 'th'
    WHERE a.view_count > 0
    ORDER BY a.view_count DESC, a.id
    LIMIT ${TOP_VIEWED}`;
  return rows.map((row) => ({ articleId: row.article_id, title: row.title, categoryName: row.category_name, views: row.views }));
}

/**
 * The articles written to last. An article has at most two translations, so the newest 2 × RECENT_EDITS translation
 * rows always hold RECENT_EDITS different articles when that many exist.
 */
async function recentEdits(): Promise<RecentEdit[]> {
  const rows = await prisma.$queryRaw<
    Array<{ article_id: string; updated_at: Date; ai_drafted: boolean; editor_name: string | null; title: string; category_name: string | null; locales: Locale[] }>
  >`
    SELECT t.article_id, t.updated_at, t.ai_drafted, u.name AS editor_name, th.title, ct.name AS category_name,
           (SELECT array_agg(x.locale::text ORDER BY x.locale) FROM article_translations x WHERE x.article_id = t.article_id) AS locales
    FROM article_translations t
    JOIN articles a ON a.id = t.article_id
    JOIN article_translations th ON th.article_id = t.article_id AND th.locale = 'th'
    LEFT JOIN users u ON u.id = t.updated_by_id
    LEFT JOIN category_translations ct ON ct.category_id = a.category_id AND ct.locale = 'th'
    ORDER BY t.updated_at DESC, t.id
    LIMIT ${RECENT_EDITS * 2}`;
  const newest = latestPerArticle(
    rows.map((row) => ({ ...row, articleId: row.article_id })),
    RECENT_EDITS,
  );
  return newest.map((row) => ({
    articleId: row.article_id,
    title: row.title,
    categoryName: row.category_name,
    locales: row.locales,
    // An AI draft keeps the updated_by of the last person (or none): the AI is not a person, so no name is shown for it.
    editorName: row.ai_drafted ? null : row.editor_name,
    byAi: row.ai_drafted,
    updatedAt: row.updated_at.toISOString(),
  }));
}

/**
 * AI calls per Bangkok calendar day and feature. Database sessions run in UTC (plan 1F), so the day is cut with
 * `AT TIME ZONE 'Asia/Bangkok'` on purpose: a call at 01:00 in Bangkok belongs to that Bangkok day, not to the UTC day
 * before. The bounds are instants computed by usageWindow and sent as ISO text, so no time zone setting can move them.
 */
async function usage(now: Date): Promise<DashboardData["usage"]> {
  const window = usageWindow(now);
  const rows = await prisma.$queryRaw<UsageRow[]>`
    SELECT to_char((created_at AT TIME ZONE 'Asia/Bangkok')::date, 'YYYY-MM-DD') AS day, feature::text AS feature,
           count(*)::int AS calls, coalesce(sum(input_tokens + output_tokens), 0)::float8 AS tokens
    FROM ai_usage
    WHERE created_at >= ${window.start.toISOString()}::timestamptz AND created_at < ${window.end.toISOString()}::timestamptz
    GROUP BY 1, 2`;
  const days = fillUsageDays(window.days, rows);
  return { days, totals: usageTotals(days) };
}

async function userCounts(): Promise<UserCounts> {
  const rows = await prisma.$queryRaw<Array<{ role: UserRole; is_active: boolean; n: number }>>`
    SELECT role::text AS role, is_active, count(*)::int AS n FROM users GROUP BY 1, 2`;
  const counts: UserCounts = { active: { USER: 0, STAFF: 0, ADMIN: 0 }, closed: 0 };
  for (const row of rows) {
    if (row.is_active) counts.active[row.role] += row.n;
    else counts.closed += row.n;
  }
  return counts;
}

/**
 * Every number of the /admin home, read with eight aggregate queries that run side by side (seven for STAFF). No
 * query runs per row. Throws when the database cannot be read; the page shows its "not loaded" view.
 */
export async function getDashboard(options: DashboardOptions): Promise<DashboardData> {
  const now = options.now ?? new Date();
  const [{ articles, needs: needsTotal }, counts, categories, items, top, recent, usageData, users] = await Promise.all([
    articleCounts(),
    translationCounts(),
    categoryCounts(),
    needItems(),
    topViewed(),
    recentEdits(),
    usage(now),
    options.includeUsers ? userCounts() : Promise.resolve(null),
  ]);
  const index: Record<IndexState, number> = { READY: counts.ready, PENDING: counts.pending, FAILED: counts.failed, NONE: counts.none };
  return {
    generatedAt: now.toISOString(),
    articles,
    translations: { publishedTh: counts.published_th, publishedEn: counts.published_en, aiDrafts: counts.ai_drafts },
    categories,
    index,
    needs: {
      total: needsTotal,
      counts: { noEnglish: counts.no_english, aiDraft: counts.ai_draft_articles, indexFailed: counts.failed_articles },
      items,
    },
    topViewed: top,
    recent,
    usage: usageData,
    users,
  };
}

/**
 * The number beside "บทความ" in the admin menu: English texts that are AI drafts no person has saved yet. The admin
 * layout calls this on every page, so it never throws: when the count cannot be read it logs and answers 0.
 */
export async function countAiDrafts(): Promise<number> {
  try {
    return await prisma.articleTranslation.count({ where: { aiDrafted: true } });
  } catch (err) {
    logger.warn("AI draft count not read", { component: "dashboard", err: err instanceof Error ? err.message : String(err) });
    return 0;
  }
}
```

- [ ] **Step 4: Write the feature's server face**

`src/features/dashboard/server.ts` (the whole file for now; Task 9 adds one line):

```ts
import "server-only";

/** The server-only face of the dashboard feature: the numbers of the /admin home and its server components. */
export { countAiDrafts, getDashboard, RECENT_EDITS, TOP_VIEWED, type DashboardOptions } from "./_internal/dashboard.service";
export type {
  DashboardData,
  IndexState,
  NeedItem,
  NeedKind,
  RecentEdit,
  TopArticle,
  UsageDay,
  UsageTotals,
  UserCounts,
} from "./_internal/types";
```

- [ ] **Step 5: Run the tests and the checks**

Run: `npm run test:db`
Expected: PASS, +10 tests (`dashboard.db.test.ts`).

Run: `npm run type-check && npm run lint`
Expected: no error.

- [ ] **Step 6: Commit**

```bash
git add src/features/dashboard/_internal/dashboard.service.ts src/features/dashboard/server.ts tests/db/dashboard.db.test.ts
git commit -m "feat(1G): dashboard service: counts, needs, top viewed, recent edits, AI usage by Bangkok day

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Re-index every failed translation (service and API)

**Files:**
- Modify: `src/features/articles/_internal/article.service.ts` (append at the end)
- Modify: `src/features/articles/server.ts`
- Create: `src/app/api/v1/admin/articles/reindex-failed/route.ts`
- Test: `tests/db/index-wiring.db.test.ts`

**Interfaces:**
- Consumes: `enqueueIndexJobs(ids: string[], options: { shared: boolean })` from `@/features/search/server` (the per-article re-index route `src/app/api/v1/admin/articles/[id]/reindex/route.ts` uses it the same way); `assertSameOrigin`, `requireRole`, `STAFF_ROLES`, `ok`, `handleApiError`.
- Produces:
  - `REINDEX_FAILED_LIMIT = 500` and `requestReindexFailed(): Promise<string[]>` (ids of the translations set to `PENDING`), exported from `@/features/articles/server`
  - `POST /api/v1/admin/articles/reindex-failed` → 200 `{ "data": { "queued": number } }`; 401 without a session; 403 for a `USER` or another origin. No body is read.

- [ ] **Step 1: Write the failing db tests**

`tests/db/index-wiring.db.test.ts`:

```diff
--- a/tests/db/index-wiring.db.test.ts
+++ b/tests/db/index-wiring.db.test.ts
@@ -9,6 +9,7 @@ vi.mock("better-auth/next-js", async (importOriginal) => ({
 import { POST as createRoute } from "@/app/api/v1/admin/articles/route";
 import { PATCH as patchRoute } from "@/app/api/v1/admin/articles/[id]/route";
 import { POST as reindexRoute } from "@/app/api/v1/admin/articles/[id]/reindex/route";
+import { POST as reindexFailedRoute } from "@/app/api/v1/admin/articles/reindex-failed/route";
 import { DELETE as deleteCategoryRoute, PATCH as patchCategoryRoute } from "@/app/api/v1/admin/categories/[id]/route";
 import { articleListQuery, listArticles } from "@/features/articles/server";
 import { prisma } from "@/shared/lib/infra/prisma";
@@ -112,3 +113,60 @@ describe("the admin list shows and filters the index state (spec §9)", () => {
     expect((await listArticles(articleListQuery.parse({ status: "PUBLISHED", indexStatus: "NONE" }))).data).toEqual([]);
   });
 });
+
+describe("POST /api/v1/admin/articles/reindex-failed", () => {
+  const retryFailed = (cookie?: string, origin?: string | null) => reindexFailedRoute(apiRequest("POST", `${PATH}/reindex-failed`, { cookie, origin }));
+
+  it("sets every FAILED published translation PENDING and queues it; READY ones and drafts are left alone", async () => {
+    const { cookie } = await signedIn("STAFF");
+    const userId = await staffUser();
+    const failed = await article(userId, {
+      th: { title: "ล้มเหลว", content: "<p>ก</p>", status: "PUBLISHED" },
+      en: { title: "Failed", content: "<p>a</p>", status: "PUBLISHED" },
+    });
+    const ready = await article(userId, { th: { title: "พร้อม", content: "<p>ข</p>", status: "PUBLISHED" } });
+    const draft = await article(userId, { th: { title: "ร่าง", content: "<p>ค</p>" } });
+    await prisma.$executeRaw`UPDATE article_translations SET index_status = 'FAILED', index_error = 'x' WHERE article_id = ${failed.id}::uuid`;
+    await prisma.$executeRaw`UPDATE article_translations SET index_status = 'READY' WHERE id = ${ready.th}::uuid`;
+    // A draft never carries FAILED in the app; forced here to prove the status filter.
+    await prisma.$executeRaw`UPDATE article_translations SET index_status = 'FAILED' WHERE id = ${draft.th}::uuid`;
+    const before = await prisma.articleTranslation.findUniqueOrThrow({ where: { id: failed.th } });
+
+    const res = await retryFailed(cookie);
+    expect(res.status).toBe(200);
+    expect(await res.json()).toEqual({ success: true, data: { queued: 2 } });
+
+    const after = await prisma.articleTranslation.findMany({ where: { articleId: failed.id } });
+    expect(after.map((row) => [row.indexStatus, row.indexError])).toEqual([
+      ["PENDING", null],
+      ["PENDING", null],
+    ]);
+    // The edit time is a person's: a re-index does not move it.
+    expect(after.find((row) => row.id === failed.th)!.updatedAt).toEqual(before.updatedAt);
+    expect((await prisma.articleTranslation.findUniqueOrThrow({ where: { id: ready.th } })).indexStatus).toBe("READY");
+    expect((await prisma.articleTranslation.findUniqueOrThrow({ where: { id: draft.th } })).indexStatus).toBe("FAILED");
+    expect(await queuedTranslationIds()).toEqual([failed.th, failed.en!].sort());
+  });
+
+  it("answers queued 0 when nothing is failed", async () => {
+    const { cookie } = await signedIn("STAFF");
+    const res = await retryFailed(cookie);
+    expect(res.status).toBe(200);
+    expect(await res.json()).toEqual({ success: true, data: { queued: 0 } });
+    expect(await queuedTranslationIds()).toEqual([]);
+  });
+
+  it("answers 401 without a session, 403 to a USER and 403 to another origin, and changes nothing", async () => {
+    const { th } = await article(await staffUser(), { th: { title: "ก", content: "<p>ก</p>", status: "PUBLISHED" } });
+    await prisma.$executeRaw`UPDATE article_translations SET index_status = 'FAILED' WHERE id = ${th}::uuid`;
+
+    expect((await retryFailed()).status).toBe(401);
+    const user = await signedIn("USER");
+    expect((await retryFailed(user.cookie)).status).toBe(403);
+    const staff = await signedIn("STAFF");
+    expect((await retryFailed(staff.cookie, "https://evil.example")).status).toBe(403);
+
+    expect((await prisma.articleTranslation.findUniqueOrThrow({ where: { id: th } })).indexStatus).toBe("FAILED");
+    expect(await queuedTranslationIds()).toEqual([]);
+  });
+});
```

- [ ] **Step 2: Run them and see them fail**

Make sure no E2E run is in progress, then run: `npm run test:db`
Expected: `tests/db/index-wiring.db.test.ts` FAILS with "Failed to resolve import" for `reindex-failed/route`.

- [ ] **Step 3: Write the service function**

Append to the end of `src/features/articles/_internal/article.service.ts`:

```ts

/** The most translations one "re-index the failed ones" request queues; a second click takes the rest. */
export const REINDEX_FAILED_LIMIT = 500;

/**
 * "ทำดัชนีที่ล้มเหลวใหม่" (plan 1G): every published translation whose index FAILED waits for the index again, oldest
 * first, at most REINDEX_FAILED_LIMIT in one call. Raw SQL, so `updated_at` keeps meaning "last edited by a person".
 * Rows another request is changing right now are skipped, not waited for. Returns the ids to queue; none is not an error.
 */
export async function requestReindexFailed(): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    UPDATE article_translations SET index_status = 'PENDING', index_error = NULL
    WHERE id IN (
      SELECT id FROM article_translations
      WHERE status = 'PUBLISHED' AND index_status = 'FAILED'
      ORDER BY updated_at, id
      LIMIT ${REINDEX_FAILED_LIMIT}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id`;
  return rows.map((row) => row.id);
}
```

`src/features/articles/server.ts`:

```diff
   findArticle,
   getArticle,
   listArticles,
+  REINDEX_FAILED_LIMIT,
   requestReindex,
+  requestReindexFailed,
   updateArticle,
   type SavedArticle,
 } from "./_internal/article.service";
```

- [ ] **Step 4: Write the route**

`src/app/api/v1/admin/articles/reindex-failed/route.ts` (the whole file):

```ts
import { requestReindexFailed } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { enqueueIndexJobs } from "@/features/search/server";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/**
 * "ทำดัชนีที่ล้มเหลวใหม่" on the admin home (plan 1G): queue every published translation whose index FAILED. No body.
 * `queued: 0` when nothing is failed. Like the re-index of one article, a job that cannot be queued (Redis down)
 * stays PENDING and the worker's sweep picks it up.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const toIndex = await requestReindexFailed();
    await enqueueIndexJobs(toIndex, { shared: true });
    return ok({ queued: toIndex.length });
  } catch (error) {
    return handleApiError(error);
  }
}
```

- [ ] **Step 5: Run the tests and the checks**

Run: `npm run test:db`
Expected: PASS, +3 tests (`index-wiring.db.test.ts`).

Run: `npx vitest run tests/access-guards.test.ts tests/worker-imports.test.ts && npm run type-check && npm run lint`
Expected: PASS (the new route has the origin check and the role check the guard test looks for).

- [ ] **Step 6: Commit**

```bash
git add src/features/articles/_internal/article.service.ts src/features/articles/server.ts src/app/api/v1/admin/articles/reindex-failed tests/db/index-wiring.db.test.ts
git commit -m "feat(1G): POST /api/v1/admin/articles/reindex-failed queues every failed translation again

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The `needs` filter of the admin article list

**Files:**
- Modify: `src/features/articles/_internal/validation.ts`, `src/features/articles/_internal/validation.test.ts`
- Modify: `src/features/articles/_internal/article.service.ts`
- Modify: `src/features/articles/server.ts`
- Modify: `src/app/admin/articles/page.tsx`
- Modify: `src/app/api/v1/admin/articles/route.ts` (comment only)
- Modify: `src/shared/lib/i18n/messages/content.ts`
- Test: `tests/db/article-needs.db.test.ts`

**Interfaces:**
- Consumes: `getDashboard` (Task 2), only in the db test, to check that both sides agree. The test seeds one article whose Thai and English both FAILED (one article, two failed texts) and one Thai-only article whose Thai FAILED (in two groups), so a count per translation or a total that adds the groups would fail it.
- Produces:
  - `ARTICLE_NEEDS = ["any", "noEnglish", "aiDraft", "indexFailed"] as const`, `type ArticleNeed`, exported from `@/features/articles/server`
  - `articleListQuery` accepts `needs?: ArticleNeed`; `listArticles({ needs })` keeps the matching articles
  - `/admin/articles?needs=…` and `GET /api/v1/admin/articles?needs=…` (an unknown value: 422)
  - The names `noEnglish`, `aiDraft`, `indexFailed` are the same strings as `NeedKind` of the dashboard (Task 1), and `needsHref()` there builds these URLs.

- [ ] **Step 1: Write the failing tests**

`src/features/articles/_internal/validation.test.ts`:

```diff
--- a/src/features/articles/_internal/validation.test.ts
+++ b/src/features/articles/_internal/validation.test.ts
@@ -118,3 +118,13 @@ describe("articleListQuery indexStatus", () => {
     expect(articleListQuery.safeParse({ indexStatus: "DONE" }).success).toBe(false);
   });
 });
+
+describe("articleListQuery needs", () => {
+  it("accepts the three groups and any, and refuses anything else", () => {
+    for (const needs of ["any", "noEnglish", "aiDraft", "indexFailed"]) {
+      expect(articleListQuery.parse({ needs })).toMatchObject({ needs });
+    }
+    expect(articleListQuery.parse({}).needs).toBeUndefined();
+    expect(articleListQuery.safeParse({ needs: "everything" }).success).toBe(false);
+  });
+});
```

`tests/db/article-needs.db.test.ts` (the whole file):

```ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as listRoute } from "@/app/api/v1/admin/articles/route";
import { articleListQuery, listArticles } from "@/features/articles/server";
import { getDashboard } from "@/features/dashboard/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, resetContent, signedIn } from "./content-helpers";
import { article, staffUser } from "./search-helpers";

beforeEach(resetContent);

afterAll(async () => {
  await prisma.$disconnect();
});

const titles = async (needs: string) => (await listArticles(articleListQuery.parse({ needs }))).data.map((row) => row.th.title).sort();

/**
 * thaiOnly: Thai published, no English.          aiDraft: Thai published, English an AI draft.
 * staffDraft: Thai published, English a draft a person wrote (in no group).
 * failed: both published, the English index FAILED.   draftOnly: a Thai draft (in no group).
 * failedBoth: both published, both indexes FAILED (one article, two failed texts).
 * failedThaiOnly: Thai published and FAILED, no English (in two groups: noEnglish and indexFailed).
 */
async function seed() {
  const userId = await staffUser();
  const th = (title: string, status?: "PUBLISHED") => ({ title, content: "<p>ก</p>", ...(status ? { status } : {}) });
  await article(userId, { th: th("thaiOnly", "PUBLISHED") });
  const ai = await article(userId, { th: th("aiDraft", "PUBLISHED"), en: { title: "ai", content: "<p>a</p>" } });
  await article(userId, { th: th("staffDraft", "PUBLISHED"), en: { title: "staff", content: "<p>a</p>" } });
  const failed = await article(userId, { th: th("failed", "PUBLISHED"), en: { title: "failed en", content: "<p>a</p>", status: "PUBLISHED" } });
  await article(userId, { th: th("draftOnly") });
  const both = await article(userId, { th: th("failedBoth", "PUBLISHED"), en: { title: "both en", content: "<p>a</p>", status: "PUBLISHED" } });
  const thaiFailed = await article(userId, { th: th("failedThaiOnly", "PUBLISHED") });
  await prisma.articleTranslation.update({ where: { id: ai.en! }, data: { aiDrafted: true } });
  for (const id of [failed.en!, both.th, both.en!, thaiFailed.th]) {
    await prisma.$executeRaw`UPDATE article_translations SET index_status = 'FAILED' WHERE id = ${id}::uuid`;
  }
}

describe("the needs filter of the admin article list", () => {
  it("keeps the articles of each group, and of any group", async () => {
    await seed();
    expect(await titles("noEnglish")).toEqual(["failedThaiOnly", "thaiOnly"]);
    expect(await titles("aiDraft")).toEqual(["aiDraft"]);
    expect(await titles("indexFailed")).toEqual(["failed", "failedBoth", "failedThaiOnly"]);
    expect(await titles("any")).toEqual(["aiDraft", "failed", "failedBoth", "failedThaiOnly", "thaiOnly"]);
  });

  it("agrees with the counts of the admin home: per article, and an article in two groups once in the total", async () => {
    await seed();
    const { needs, index } = await getDashboard({ includeUsers: false });
    const listed = async (kind: string) => (await listArticles(articleListQuery.parse({ needs: kind }))).meta.total;
    for (const kind of ["noEnglish", "aiDraft", "indexFailed"] as const) {
      expect(await listed(kind), kind).toBe(needs.counts[kind]);
    }
    expect(needs.counts).toEqual({ noEnglish: 2, aiDraft: 1, indexFailed: 3 });
    // failedBoth has two failed texts and is one article; the index card still counts the four texts.
    expect(index.FAILED).toBe(4);
    // failedThaiOnly is in two groups: the headline and "see all" count it once, so the total is 5, not 2 + 1 + 3.
    expect(needs.total).toBe(5);
    expect(await listed("any")).toBe(needs.total);
  });

  it("combines with the other filters and is read from the URL by the API", async () => {
    await seed();
    // DRAFT alone keeps aiDraft, staffDraft and draftOnly; with needs=any only the first is left.
    const drafts = async (needs?: string) =>
      (await listArticles(articleListQuery.parse({ status: "DRAFT", ...(needs ? { needs } : {}) }))).data.map((row) => row.th.title).sort();
    expect(await drafts()).toEqual(["aiDraft", "draftOnly", "staffDraft"]);
    const kept = await drafts("any");
    expect(kept).toEqual(["aiDraft"]);
    expect(kept).not.toContain("staffDraft");
    expect(kept).not.toContain("draftOnly");

    const { cookie } = await signedIn("STAFF");
    const res = await listRoute(apiRequest("GET", "/api/v1/admin/articles?needs=aiDraft", { cookie }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: Array<{ th: { title: string } }>; meta: { total: number } };
    expect(body.data.map((row) => row.th.title)).toEqual(["aiDraft"]);
    expect(body.meta.total).toBe(1);
    expect((await listRoute(apiRequest("GET", "/api/v1/admin/articles?needs=nope", { cookie }))).status).toBe(422);
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/features/articles/_internal/validation.test.ts`
Expected: FAIL in the new `describe` (`needs` is dropped by the schema today, and `needs=nonsense` is accepted).

Make sure no E2E run is in progress, then run: `npm run test:db`
Expected: `tests/db/article-needs.db.test.ts` FAILS (every article comes back whatever `needs` says).

- [ ] **Step 3: Add the filter to the schema**

`src/features/articles/_internal/validation.ts`:

```diff
--- a/src/features/articles/_internal/validation.ts
+++ b/src/features/articles/_internal/validation.ts
@@ -35,6 +35,10 @@ const type = z.enum(["FAQ", "GUIDE"]);
 const indexStatus = z.enum(["NONE", "PENDING", "READY", "FAILED"]);
 const sortOrder = z.number().int().min(0).max(100_000);
 
+/** What the admin home's "needs action" list links to (plan 1G decision 6). `any`: one of the three. */
+export const ARTICLE_NEEDS = ["any", "noEnglish", "aiDraft", "indexFailed"] as const;
+export type ArticleNeed = (typeof ARTICLE_NEEDS)[number];
+
 /** One language of an article. Without `status` a new translation is a draft and an existing one keeps its status. */
 const translationInput = z.object({
   title: z.string().trim().min(1).max(500),
@@ -67,6 +71,7 @@ export const articleListQuery = z.object({
   indexStatus: indexStatus.optional(),
   type: type.optional(),
   categoryId: z.union([z.uuid(), z.literal("none")]).optional(),
+  needs: z.enum(ARTICLE_NEEDS).optional(),
   page: z.coerce.number().int().min(1).default(1),
   perPage: z.coerce.number().int().min(1).max(100).default(20),
 });
```

- [ ] **Step 4: Add the filter to the service and export the names**

`src/features/articles/_internal/article.service.ts`:

```diff
 import type { AdminArticle, AdminArticleRow, AdminTranslation, ArticleStatus } from "./types";
-import type { ArticleListQuery, CreateArticleInput, TranslationInput, UpdateArticleInput } from "./validation";
+import type { ArticleListQuery, ArticleNeed, CreateArticleInput, TranslationInput, UpdateArticleInput } from "./validation";
```

```diff
   }
 }
 
+/**
+ * The articles a "needs action" filter keeps (plan 1G decisions 3 and 6), the same three groups the admin home counts,
+ * per article: Thai published with no English text at all; an AI draft no person has saved; a published text whose
+ * index FAILED. The home counts them in SQL (features/dashboard); tests/db/article-needs.db.test.ts keeps both in step.
+ */
+const NEEDS: Record<Exclude<ArticleNeed, "any">, Prisma.ArticleWhereInput> = {
+  noEnglish: { translations: { some: { locale: "th", status: "PUBLISHED" }, none: { locale: "en" } } },
+  aiDraft: { translations: { some: { aiDrafted: true } } },
+  indexFailed: { translations: { some: { status: "PUBLISHED", indexStatus: "FAILED" } } },
+};
+
+function needsFilter(need: ArticleNeed): Prisma.ArticleWhereInput {
+  return need === "any" ? { OR: Object.values(NEEDS) } : NEEDS[need];
+}
+
 export async function listArticles(query: ArticleListQuery): Promise<{ data: AdminArticleRow[]; meta: PaginationMeta }> {
   // status and indexStatus each match an article with a translation in that state; AND keeps both conditions.
   const translationFilters: Prisma.ArticleWhereInput[] = [
     ...(query.status ? [{ translations: { some: { status: query.status } } }] : []),
     ...(query.indexStatus ? [{ translations: { some: { indexStatus: query.indexStatus } } }] : []),
+    ...(query.needs ? [needsFilter(query.needs)] : []),
   ];
```

`src/features/articles/server.ts`:

```diff
 export { articlePath, categoryPath, decodeSlug } from "./_internal/paths";
 export {
+  ARTICLE_NEEDS,
   articleListQuery,
   cleanQuery,
```

```diff
   updateCategoryInput,
   type ArticleListQuery,
+  type ArticleNeed,
   type CreateArticleInput,
```

- [ ] **Step 5: Add the texts, the select in the page and the API comment**

`src/shared/lib/i18n/messages/content.ts`:

```diff
--- a/src/shared/lib/i18n/messages/content.ts
+++ b/src/shared/lib/i18n/messages/content.ts
@@ -97,6 +97,11 @@ export const MESSAGES: Record<string, Message> = {
   "art.filter.type": { th: "ประเภท", en: "Type" },
   "art.filter.category": { th: "หมวดหมู่", en: "Category" },
   "art.filter.index": { th: "สถานะดัชนี", en: "Index status" },
+  "art.filter.needs": { th: "ต้องดำเนินการ", en: "Needs action" },
+  "art.needs.any": { th: "ทุกรายการที่ต้องดำเนินการ", en: "Anything that needs action" },
+  "art.needs.noEnglish": { th: "ยังไม่มี English", en: "No English yet" },
+  "art.needs.aiDraft": { th: "ร่าง AI รอตรวจ", en: "AI draft to review" },
+  "art.needs.indexFailed": { th: "ดัชนีล้มเหลว", en: "Index failed" },
   "art.col.index": { th: "ดัชนีค้นหา", en: "Search index" },
   "art.index.NONE": { th: "ไม่ได้ทำดัชนี", en: "Not indexed" },
   "art.index.PENDING": { th: "รอทำดัชนี", en: "Waiting" },
```

`src/app/admin/articles/page.tsx`:

```diff
--- a/src/app/admin/articles/page.tsx
+++ b/src/app/admin/articles/page.tsx
@@ -1,6 +1,6 @@
 import Link from "next/link";
 import { IndexChip, ReindexButton, StatusChip } from "@/features/articles";
-import { articleListQuery, cleanQuery, listArticles, listCategories } from "@/features/articles/server";
+import { ARTICLE_NEEDS, articleListQuery, cleanQuery, listArticles, listCategories } from "@/features/articles/server";
 import { requireStaffPage } from "@/features/auth/server";
 import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
 import { getCookieLocale } from "@/shared/lib/i18n/server";
@@ -10,7 +10,7 @@ const INDEX_STATUSES = ["PENDING", "READY", "FAILED", "NONE"] as const;
 
 type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
 
-/** The article list: filters in the URL (`?status=&type=&categoryId=&indexStatus=&page=`), newest change first. */
+/** The article list: filters in the URL (`?status=&type=&categoryId=&indexStatus=&needs=&page=`), newest change first. */
 export default async function AdminArticlesPage({ searchParams }: Props) {
   await requireStaffPage("/admin/articles");
   const locale = await getCookieLocale();
@@ -27,6 +27,7 @@ export default async function AdminArticlesPage({ searchParams }: Props) {
     if (query.type) params.set("type", query.type);
     if (query.categoryId) params.set("categoryId", query.categoryId);
     if (query.indexStatus) params.set("indexStatus", query.indexStatus);
+    if (query.needs) params.set("needs", query.needs);
     params.set("page", String(page));
     return `/admin/articles?${params.toString()}`;
   };
@@ -85,6 +86,17 @@ export default async function AdminArticlesPage({ searchParams }: Props) {
             ))}
           </select>
         </div>
+        <div className="field">
+          <label htmlFor="filter-needs">{t("art.filter.needs")}</label>
+          <select id="filter-needs" name="needs" defaultValue={query.needs ?? ""} className="select">
+            <option value="">{t("art.filter.all")}</option>
+            {ARTICLE_NEEDS.map((need) => (
+              <option key={need} value={need}>
+                {t(`art.needs.${need}`)}
+              </option>
+            ))}
+          </select>
+        </div>
         <button type="submit" className={`btn-sm self-end ${FOCUS_RING}`}>
           {t("art.filter.apply")}
         </button>
```

`src/app/api/v1/admin/articles/route.ts`:

```diff
--- a/src/app/api/v1/admin/articles/route.ts
+++ b/src/app/api/v1/admin/articles/route.ts
@@ -6,7 +6,7 @@ import { assertSameOrigin } from "@/shared/lib/http/origin";
 import { ok, okList } from "@/shared/lib/utils/api-response";
 import { handleApiError } from "@/shared/lib/utils/errors";
 
-/** Articles with drafts, newest change first. Filters: status, type, categoryId (`none`: without a category), indexStatus (`NONE`, `PENDING`, `READY` or `FAILED`: an article with a translation in that state), page, perPage. */
+/** Articles with drafts, newest change first. Filters: status, type, categoryId (`none`: without a category), indexStatus (`NONE`, `PENDING`, `READY` or `FAILED`: an article with a translation in that state), needs (`any`, `noEnglish`, `aiDraft` or `indexFailed`: the groups of the admin home), page, perPage. */
 export async function GET(request: Request) {
   try {
     await requireRole(STAFF_ROLES, request.headers);
```

- [ ] **Step 6: Run the tests and the checks**

Run: `npm run check`
Expected: PASS (+1 unit `describe` in `validation.test.ts`).

Run: `npm run test:db`
Expected: PASS, +3 tests (`article-needs.db.test.ts`).

- [ ] **Step 7: Commit**

```bash
git add src/features/articles src/app/admin/articles/page.tsx src/app/api/v1/admin/articles/route.ts src/shared/lib/i18n/messages/content.ts tests/db/article-needs.db.test.ts
git commit -m "feat(1G): needs filter in the admin article list (any, noEnglish, aiDraft, indexFailed)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The menu model, the theme button, the avatar and the frame's texts

The old header keeps working after this task (it reads `navFor` and `isCurrentNav`, which stay). Its home entry now reads "ภาพรวม".

**Files:**
- Modify: `src/features/auth/_internal/admin-nav.ts`, `src/features/auth/_internal/admin-nav.test.ts`
- Modify: `src/shared/lib/i18n/messages/admin.ts`, `src/shared/lib/i18n/messages/core.ts`
- Modify: `src/shared/components/language-switcher.tsx`
- Create: `src/shared/components/theme-toggle.tsx`
- Create: `src/shared/components/initials-avatar.tsx`

**Interfaces:**
- Consumes: `initialsOf` (Task 1); `useTheme` from `next-themes` (`src/shared/components/theme-provider.tsx` already wraps both root layouts with `attribute={["class", "data-theme"]}` and the system default); `useT` from `@/shared/lib/i18n/client`; `Role` from `src/features/auth/_internal/policies.ts`.
- Produces:
  - in `admin-nav.ts`: `AdminNavIcon`, `AdminNavItem` (`href`, `key`, `icon`, `adminOnly?`, `badge?: "aiDrafts"`), `AdminNavGroup` (`id`, `labelKey: string | null`, `items`), `ADMIN_NAV_GROUPS`, `ADMIN_NAV`, `navFor(role, items?)`, `navGroupsFor(role, groups?)`, `isCurrentNav(pathname, href)`, `badgeText(count): string | null`
  - `<ThemeToggle className? />` (client; `data-testid="theme-toggle"`; its `aria-label` is `theme.toDark` or `theme.toLight`)
  - `<InitialsAvatar name size? />` (`size`: `"sm" | "md"`)
  - `LanguageSwitcher` (unchanged props): visible text `lang.short.{target}` ("EN" / "TH"), `aria-label` `lang.{target}` ("English" / "ไทย"), `data-testid="language-switch"`. It is used by the admin frame, the Portal header and the login card.
  - message keys `admin.skip`, `admin.nav.group.content`, `admin.nav.group.admin`, `admin.nav.group.general`, `admin.nav.portal`, `admin.nav.aiDrafts`, `admin.menu.open`, `admin.menu.close`, `admin.menu.label`, `theme.toDark`, `theme.toLight`, `lang.short.th`, `lang.short.en`; `admin.nav.home` becomes "ภาพรวม" / "Overview". The `aria-label` of the menu, `admin.nav.label` ("เมนูหลังบ้าน"), does not change: existing E2E specs find the menu by it.

- [ ] **Step 1: Write the failing test**

`src/features/auth/_internal/admin-nav.test.ts` (the whole file, replacing the old one):

```ts
import { describe, expect, it } from "vitest";
import { UI_MESSAGES } from "@/shared/lib/i18n/messages";
import { ADMIN_NAV, ADMIN_NAV_GROUPS, badgeText, isCurrentNav, navFor, navGroupsFor, type AdminNavItem } from "./admin-nav";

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
    expect(ADMIN_NAV[0]).toEqual({ href: "/admin", key: "admin.nav.home", icon: "overview" });
    expect(new Set(ADMIN_NAV.map((item) => item.href)).size).toBe(ADMIN_NAV.length);
    expect(ADMIN_NAV.every((item) => item.href === "/admin" || item.href.startsWith("/admin/"))).toBe(true);
  });

  it("lists the pages in the order of the approved design: overview, content, administration", () => {
    expect(ADMIN_NAV_GROUPS.map((group) => [group.id, group.items.map((item) => item.href)])).toEqual([
      ["overview", ["/admin"]],
      ["content", ["/admin/articles", "/admin/categories"]],
      ["admin", ["/admin/users", "/admin/settings"]],
    ]);
  });

  it("has a message for every entry and every group label", () => {
    const keys = [...ADMIN_NAV.map((item) => item.key), ...ADMIN_NAV_GROUPS.flatMap((group) => (group.labelKey ? [group.labelKey] : []))];
    expect(keys.filter((key) => !(key in UI_MESSAGES))).toEqual([]);
  });

  it("puts the AI draft count on the articles entry only", () => {
    expect(ADMIN_NAV.filter((item) => item.badge).map((item) => item.href)).toEqual(["/admin/articles"]);
  });
});

describe("navFor", () => {
  const items: AdminNavItem[] = [
    { href: "/admin", key: "admin.nav.home", icon: "overview" },
    { href: "/admin/users", key: "admin.nav.users", icon: "users", adminOnly: true },
  ];

  it("shows every entry to an ADMIN", () => {
    expect(navFor("ADMIN", items)).toEqual(items);
  });

  it("hides the admin-only entries from STAFF", () => {
    expect(navFor("STAFF", items)).toEqual([{ href: "/admin", key: "admin.nav.home", icon: "overview" }]);
  });

  it("uses ADMIN_NAV by default", () => {
    expect(navFor("ADMIN")).toEqual([...ADMIN_NAV]);
  });
});

describe("navGroupsFor", () => {
  it("gives an ADMIN every group", () => {
    expect(navGroupsFor("ADMIN").map((group) => group.id)).toEqual(["overview", "content", "admin"]);
  });

  it("drops the administration group, label and all, for STAFF", () => {
    const groups = navGroupsFor("STAFF");
    expect(groups.map((group) => group.id)).toEqual(["overview", "content"]);
    expect(groups.flatMap((group) => group.items).some((item) => item.adminOnly)).toBe(false);
  });
});

describe("badgeText", () => {
  it("draws nothing for zero, the number up to 99 and 99+ above", () => {
    expect(badgeText(0)).toBeNull();
    expect(badgeText(-1)).toBeNull();
    expect(badgeText(Number.NaN)).toBeNull();
    expect(badgeText(5)).toBe("5");
    expect(badgeText(99)).toBe("99");
    expect(badgeText(100)).toBe("99+");
  });
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx vitest run src/features/auth/_internal/admin-nav.test.ts`
Expected: FAIL (`ADMIN_NAV_GROUPS`, `navGroupsFor` and `badgeText` are not exported; entries have no `icon`).

- [ ] **Step 3: Write the model**

`src/features/auth/_internal/admin-nav.ts` (the whole file, replacing the old one):

```ts
import type { Role } from "./policies";

/** The icon of an entry; the menu component maps each name to a drawing. */
export type AdminNavIcon = "overview" | "articles" | "categories" | "users" | "settings";

export interface AdminNavItem {
  href: string;
  key: string;
  icon: AdminNavIcon;
  /** true: only an ADMIN sees the entry (the page itself checks with requireAdminPage) */
  adminOnly?: boolean;
  /** which count shows at the end of the row; "aiDrafts": AI translation drafts no person has saved yet */
  badge?: "aiDrafts";
}

export interface AdminNavGroup {
  id: "overview" | "content" | "admin";
  /** the message key of the group's label; null: the group has none (the first one) */
  labelKey: string | null;
  items: ReadonlyArray<AdminNavItem>;
}

/** The admin pages in the side menu, by group. A plan that adds a page under /admin adds its entry here. */
export const ADMIN_NAV_GROUPS: ReadonlyArray<AdminNavGroup> = [
  { id: "overview", labelKey: null, items: [{ href: "/admin", key: "admin.nav.home", icon: "overview" }] },
  {
    id: "content",
    labelKey: "admin.nav.group.content",
    items: [
      { href: "/admin/articles", key: "admin.nav.articles", icon: "articles", badge: "aiDrafts" },
      { href: "/admin/categories", key: "admin.nav.categories", icon: "categories" },
    ],
  },
  {
    id: "admin",
    labelKey: "admin.nav.group.admin",
    items: [
      { href: "/admin/users", key: "admin.nav.users", icon: "users", adminOnly: true },
      { href: "/admin/settings", key: "admin.nav.settings", icon: "settings", adminOnly: true },
    ],
  },
];

/** Every entry, in menu order. */
export const ADMIN_NAV: ReadonlyArray<AdminNavItem> = ADMIN_NAV_GROUPS.flatMap((group) => group.items);

/** The entries this role sees. */
export function navFor(role: Role, items: ReadonlyArray<AdminNavItem> = ADMIN_NAV): AdminNavItem[] {
  return items.filter((item) => !item.adminOnly || role === "ADMIN");
}

/** The groups this role sees; a group left without an entry is dropped with its label. */
export function navGroupsFor(role: Role, groups: ReadonlyArray<AdminNavGroup> = ADMIN_NAV_GROUPS): AdminNavGroup[] {
  return groups.map((group) => ({ ...group, items: navFor(role, group.items) })).filter((group) => group.items.length > 0);
}

/** Whether `href` is the section the visitor is in: `/admin` only on the home page, a section on itself and below. */
export function isCurrentNav(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The text of a count badge: nothing for zero (no badge is drawn), "99+" above 99. */
export function badgeText(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count > 99 ? "99+" : String(Math.floor(count));
}
```

- [ ] **Step 4: Write the texts**

`src/shared/lib/i18n/messages/admin.ts`: replace everything from the line `"admin.welcome"` up to (not including) the line `"admin.forbidden.title"` with the block below. `admin.welcome`, `admin.welcomeSub` and `admin.portal` stay for now: the old home page and the old header still read them (Tasks 6 and 9 remove them).

```ts
  "admin.welcome": { th: "สวัสดี {name}", en: "Hello, {name}" },
  "admin.welcomeSub": {
    th: "จากที่นี่ เจ้าหน้าที่จะจัดการหมวดหมู่ บทความ และผู้ใช้",
    en: "From here, staff manage categories, articles and users.",
  },
  "admin.account": { th: "บัญชีของฉัน", en: "My account" },
  "admin.portal": { th: "ไปหน้า Portal", en: "Open the Portal" },
  "admin.skip": { th: "ข้ามไปยังเนื้อหา", en: "Skip to the content" },
  "admin.nav.label": { th: "เมนูหลังบ้าน", en: "Admin sections" },
  "admin.nav.home": { th: "ภาพรวม", en: "Overview" },
  "admin.nav.categories": { th: "หมวดหมู่", en: "Categories" },
  "admin.nav.articles": { th: "บทความ", en: "Articles" },
  "admin.nav.users": { th: "ผู้ใช้", en: "Users" },
  "admin.nav.settings": { th: "ตั้งค่า", en: "Settings" },
  "admin.nav.group.content": { th: "เนื้อหา", en: "Content" },
  "admin.nav.group.admin": { th: "ผู้ดูแลระบบ", en: "Administration" },
  "admin.nav.group.general": { th: "ทั่วไป", en: "General" },
  "admin.nav.portal": { th: "ดูหน้าเว็บไซต์", en: "View the website" },
  "admin.nav.aiDrafts": { th: "ร่างคำแปล AI รอตรวจ {n} รายการ", en: "{n} AI drafts to review" },
  "admin.tools.label": { th: "ธีม ภาษา และบัญชี", en: "Theme, language and account" },
  "admin.menu.open": { th: "เปิดเมนู", en: "Open the menu" },
  "admin.menu.close": { th: "ปิดเมนู", en: "Close the menu" },
  "admin.menu.label": { th: "เมนู", en: "Menu" },
```

`src/shared/lib/i18n/messages/core.ts`:

```diff
--- a/src/shared/lib/i18n/messages/core.ts
+++ b/src/shared/lib/i18n/messages/core.ts
@@ -5,4 +5,8 @@ export const MESSAGES: Record<string, Message> = {
   "site.tagline": { th: "ค้นหาคู่มือและคำถามที่พบบ่อย", en: "Search guides and frequently asked questions" },
   "lang.th": { th: "ไทย", en: "ไทย" },
   "lang.en": { th: "English", en: "English" },
+  "lang.short.th": { th: "TH", en: "TH" },
+  "lang.short.en": { th: "EN", en: "EN" },
+  "theme.toDark": { th: "เปลี่ยนเป็นโหมดมืด", en: "Switch to dark mode" },
+  "theme.toLight": { th: "เปลี่ยนเป็นโหมดสว่าง", en: "Switch to light mode" },
 };
```

- [ ] **Step 5: Write the two shared components**

`src/shared/components/theme-toggle.tsx` (the whole file). The server cannot know the theme, so the first render is the light state; `useSyncExternalStore` switches to the real one after hydration without a `setState` in an effect:

```tsx
"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useT } from "@/shared/lib/i18n/client";

const subscribe = () => () => undefined;

/**
 * Switches between the light and the dark palette. Until the person presses it, the theme follows the operating
 * system (theme-provider.tsx); the choice is then kept in this browser by next-themes, for the Portal too.
 * The icon shows the theme in use and the label says what a press does. The server cannot know the theme, so the
 * first render is always the light state and the real one follows once the page is live.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const t = useT();
  const { resolvedTheme, setTheme } = useTheme();
  const live = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const dark = live && resolvedTheme === "dark";
  const label = t(dark ? "theme.toLight" : "theme.toDark");

  return (
    <button type="button" className={className} onClick={() => setTheme(dark ? "light" : "dark")} aria-label={label} title={label} data-testid="theme-toggle">
      {dark ? <Moon className="size-[18px]" aria-hidden /> : <Sun className="size-[18px]" aria-hidden />}
    </button>
  );
}
```

`src/shared/components/initials-avatar.tsx` (the whole file):

```tsx
import { initialsOf } from "@/shared/lib/utils/initials";

const SIZE = { sm: "size-7 text-[11px]", md: "size-9 text-[13px]" } as const;

/** A circle with a person's initials. Decoration only: the name is always written beside it. */
export function InitialsAvatar({ name, size = "md" }: { name: string; size?: keyof typeof SIZE }) {
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-[var(--rose)] font-bold text-brand-ink ${SIZE[size]}`}>
      {initialsOf(name)}
    </span>
  );
}
```

- [ ] **Step 6: Give the language button its short code**

Decision 11: the button shows "EN" or "TH" and keeps the full language name as its accessible name. Every existing test finds it with `getByRole("button", { name: "English" })` or `{ name: "ไทย" }`, which reads the accessible name, so none of them changes; Task 6 adds assertions on the visible code.

`src/shared/components/language-switcher.tsx`:

```diff
--- a/src/shared/components/language-switcher.tsx
+++ b/src/shared/components/language-switcher.tsx
@@ -4,7 +4,11 @@ import { usePathname } from "next/navigation";
 import { useLocale, useT } from "@/shared/lib/i18n/client";
 import { localeCookie, switchLocalePath, switchLocaleSearch } from "@/shared/lib/i18n/switch-locale";
 
-/** Switches to the same page in the other language and remembers the choice in NEXT_LOCALE. */
+/**
+ * Switches to the same page in the other language and remembers the choice in NEXT_LOCALE. It shows the short code of
+ * the language it switches to ("EN" on Thai pages, "TH" on English ones); its accessible name is that language's full
+ * name, so a screen reader says "English", not "E N".
+ */
 export function LanguageSwitcher({ className }: { className?: string }) {
   const locale = useLocale();
   const pathname = usePathname();
@@ -21,12 +25,14 @@ export function LanguageSwitcher({ className }: { className?: string }) {
       type="button"
       onClick={go}
       lang={target}
+      aria-label={t(`lang.${target}`)}
+      data-testid="language-switch"
       className={
         className ??
         "flex h-9 items-center rounded-[10px] bg-soft px-3 text-[13px] font-semibold text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
       }
     >
-      {t(`lang.${target}`)}
+      <span aria-hidden>{t(`lang.short.${target}`)}</span>
     </button>
   );
 }
```

- [ ] **Step 7: Run the tests and the checks**

Run: `npm run check`
Expected: PASS (the rewritten `admin-nav.test.ts`; the message tests cover the new keys).

- [ ] **Step 8: Commit**

```bash
git add src/features/auth/_internal/admin-nav.ts src/features/auth/_internal/admin-nav.test.ts src/shared/lib/i18n/messages/admin.ts src/shared/lib/i18n/messages/core.ts src/shared/components/theme-toggle.tsx src/shared/components/initials-avatar.tsx src/shared/components/language-switcher.tsx
git commit -m "feat(1G): admin menu groups with icons and a badge, theme toggle, initials avatar

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: The admin frame on every `/admin` page

Read first: `docs/superpowers/design/1g-admin-dashboard/README.md` (section "Frame") and the three PNGs; `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/layout.md` and `forbidden.md`.

**Files:**
- Create: `src/features/auth/components/admin/admin-nav-list.tsx`
- Create: `src/features/auth/components/admin/admin-frame.tsx`
- Delete: `src/features/auth/components/admin-header.tsx`
- Modify: `src/features/auth/index.ts`
- Modify: `src/app/admin/layout.tsx`
- Modify: `src/shared/lib/i18n/messages/admin.ts` (remove `admin.portal`)
- Modify: `src/shared/styles/chula-pink.test.ts`
- Modify: `e2e/staff.ts`, `e2e/global-setup.ts`, `e2e/auth.spec.ts`
- Create: `e2e/admin-frame.spec.ts`

**Interfaces:**
- Consumes: `navGroupsFor`, `isCurrentNav`, `badgeText`, `AdminNavIcon` (Task 5); `ThemeToggle`, `InitialsAvatar` (Task 5); `countAiDrafts` from `@/features/dashboard/server` (Task 2); existing `LanguageSwitcher` (`src/shared/components/language-switcher.tsx`, takes `className`), `FOCUS_RING` (`src/shared/components/ui.ts`), `authClient` (`src/features/auth/auth-client.ts`), `useT` / `useLocale`.
- Produces:
  - `AdminFrame` and `type AdminFrameUser = { name: string; role: Role }` from `@/features/auth`: `<AdminFrame user aiDrafts>{children}</AdminFrame>`
  - test ids: `admin-frame`, `admin-navbar`, `admin-sidebar`, `admin-menu-button`, `admin-menu`, `admin-user`, `admin-role`, `nav-ai-drafts`; `<main id="admin-main">`
  - in `e2e/staff.ts`: `E2E_STAFF`, `signIn(page, account, callback?)`, `lowerStaffAccount(adminPage)` (Task 9 uses them), beside the existing `E2E_ADMIN`, `signInAsAdmin`, `adminApi`

How the frame behaves (decision 11):
- The layout draws `AdminFrame` only when the visitor is staff. Otherwise it renders `children` bare, which is the `forbidden.tsx` view or nothing before the redirect. This is the old rule, unchanged.
- The menu on small screens is a native `<dialog>`: `showModal()` on the button, `close()` on the close button, on a chosen link, on a press on the backdrop and when the window reaches 1024px. Its `close` event (also fired by Escape) puts the state back. The page's scroll is locked while it is open by setting `document.documentElement.style.overflow` in the handlers, never in an effect.
- Sign-out is the same call the old header made: `authClient.signOut()`, then a full load of `/{locale}`.

- [ ] **Step 1: Prepare the E2E helpers**

`e2e/staff.ts` (the whole file, replacing the old one):

```ts
import type { Page } from "@playwright/test";
import { E2E_ENV } from "../playwright.config";

/** The ADMIN account of the E2E run. It exists only in the throwaway ufaq_test database (global-setup creates it). */
export const E2E_ADMIN = {
  email: "e2e-admin@example.com",
  password: "e2e-only-password-0123456789",
  name: "E2E Admin",
};

/**
 * The STAFF account of the E2E run. Staff normally sign in with Microsoft 365, which a test cannot do, so global-setup
 * makes this account with `admin:create` (the one script that sets a password): it starts every run as an ADMIN, and
 * a test that needs a STAFF member calls lowerStaffAccount() first.
 */
export const E2E_STAFF = {
  email: "e2e-staff@example.com",
  password: "e2e-only-password-9876543210",
  name: "E2E Staff",
};

/** Signs in through the password form of the login page and lands on `callback`. */
export async function signIn(page: Page, account: { email: string; password: string }, callback = "/admin"): Promise<void> {
  await page.goto(`/th/login?callbackURL=${encodeURIComponent(callback)}`);
  const form = page.getByTestId("password-login");
  await form.locator("summary").click();
  await form.getByLabel("อีเมล").fill(account.email);
  await form.getByLabel("รหัสผ่าน").fill(account.password);
  await form.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await page.waitForURL((url) => url.pathname === callback);
}

export async function signInAsAdmin(page: Page, callback = "/admin"): Promise<void> {
  await signIn(page, E2E_ADMIN, callback);
}

/**
 * Calls the admin API with the signed-in page's session, to prepare data for a test without clicking through forms.
 * The Origin header is what the API's same-origin check looks at; a browser adds it by itself, this client does not.
 */
export async function adminApi<T>(page: Page, method: "post" | "patch" | "put", path: string, data?: unknown): Promise<T> {
  const response = await page.request[method](path, { data, headers: { origin: E2E_ENV.APP_URL } });
  if (!response.ok()) throw new Error(`${method} ${path} answered ${response.status()}: ${await response.text()}`);
  return ((await response.json()) as { data: T }).data;
}

/** Makes E2E_STAFF an active STAFF member. `adminPage` is signed in as E2E_ADMIN. Safe to call again. */
export async function lowerStaffAccount(adminPage: Page): Promise<void> {
  const response = await adminPage.request.get(`/api/v1/admin/users?role=all&q=${encodeURIComponent(E2E_STAFF.email)}`);
  if (!response.ok()) throw new Error(`the user list answered ${response.status()}`);
  const { data } = (await response.json()) as { data: { users: Array<{ id: string; email: string }> } };
  const user = data.users.find((candidate) => candidate.email === E2E_STAFF.email);
  if (!user) throw new Error("the E2E staff account is missing: e2e/global-setup.ts creates it");
  await adminApi(adminPage, "patch", `/api/v1/admin/users/${user.id}`, { role: "STAFF", isActive: true });
}
```

`e2e/global-setup.ts`:

```diff
--- a/e2e/global-setup.ts
+++ b/e2e/global-setup.ts
@@ -1,7 +1,7 @@
 import { execFileSync, execSync, spawn, type ChildProcess } from "node:child_process";
 import path from "node:path";
 import { E2E_ENV } from "../playwright.config";
-import { E2E_ADMIN } from "./staff";
+import { E2E_ADMIN, E2E_STAFF } from "./staff";
 
 const STOP_TIMEOUT_MS = 10_000;
 
@@ -52,6 +52,8 @@ const WARM_UP_PATHS = [
   "/th/privacy",
   "/th/account",
   "/admin",
+  "/admin/articles",
+  "/admin/categories",
   "/admin/users",
   "/admin/settings",
   "/api/auth/get-session",
@@ -79,11 +81,15 @@ export default async function globalSetup(): Promise<() => Promise<void>> {
   execSync("npx prisma migrate deploy", { env, stdio: "inherit" });
   // The same command as `npm run worker`, without npm in between, in its own process group so the whole tree can be signalled.
   const tsx = path.join(process.cwd(), "node_modules", ".bin", "tsx");
-  // The staff account of the run (e2e/staff.ts). The script creates the ADMIN or resets its password, so reruns are fine.
-  execFileSync(tsx, ["--conditions=react-server", "scripts/admin-create.ts", "--email", E2E_ADMIN.email, "--name", E2E_ADMIN.name], {
-    env: { ...env, ADMIN_PASSWORD: E2E_ADMIN.password },
-    stdio: "inherit",
-  });
+  // The accounts of the run (e2e/staff.ts). The script creates an ADMIN or resets its password, so reruns are fine.
+  // The second account is the run's STAFF member: created the same way (the script is the only way to set a password)
+  // and lowered to STAFF by the test that needs it (lowerStaffAccount in e2e/staff.ts).
+  for (const account of [E2E_ADMIN, E2E_STAFF]) {
+    execFileSync(tsx, ["--conditions=react-server", "scripts/admin-create.ts", "--email", account.email, "--name", account.name], {
+      env: { ...env, ADMIN_PASSWORD: account.password },
+      stdio: "inherit",
+    });
+  }
 
   await warmUpRoutes(E2E_ENV.APP_URL);
 
```

`e2e/auth.spec.ts` (the 403 page has no frame; the language button shows its short code, from Task 5):

```diff
--- a/e2e/auth.spec.ts
+++ b/e2e/auth.spec.ts
@@ -19,6 +19,8 @@ test("a visitor signs in with an email link, sees the account page and deletes t
   const adminResponse = await page.goto("/admin");
   expect(adminResponse?.status()).toBe(403);
   await expect(page.getByTestId("admin-forbidden")).toBeVisible();
+  // The frame (top bar, side menu) is for staff: this person gets the message alone.
+  await expect(page.getByTestId("admin-frame")).toHaveCount(0);
   await page.goto("/th/account");
   await expect(page.getByTestId("account-email")).toHaveText(email);
 
@@ -38,6 +40,8 @@ test("the admin area sends an anonymous visitor to the login page", async ({ pag
 
 test("the language switch moves to the same page in English", async ({ page }) => {
   await page.goto("/th/login");
+  // The switch shows the short code of the other language; its accessible name is the full name.
+  await expect(page.getByTestId("language-switch")).toHaveText("EN");
   await page.getByRole("button", { name: "English" }).click();
   await expect(page).toHaveURL(/\/en\/login$/);
   await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
```

Run: `npm run type-check && npm run lint`
Expected: no error. (The suite itself runs in Step 8; these changes pass with or without the frame.)

Commit the helpers on their own, so the frame's commit holds only the frame:

```bash
git add e2e/staff.ts e2e/global-setup.ts e2e/auth.spec.ts
git commit -m "test(1G): E2E staff account, warm-up of more admin routes, language button code

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 2: Write the failing E2E spec**

`e2e/admin-frame.spec.ts` (the whole file):

```ts
import { expect, test } from "@playwright/test";
import { signInAsAdmin } from "./staff";

// The theme button starts from the operating system's theme: fix it, so the first press always goes to dark.
test.use({ colorScheme: "light" });

const PAGES: Array<[path: string, section: string]> = [
  ["/admin", "ภาพรวม"],
  ["/admin/articles", "บทความ"],
  ["/admin/articles/new", "บทความ"],
  ["/admin/categories", "หมวดหมู่"],
  ["/admin/users", "ผู้ใช้"],
  ["/admin/settings", "ตั้งค่า"],
];

test("every admin page sits in the frame, with its section marked in the side menu", async ({ page }) => {
  await signInAsAdmin(page);
  const nav = page.getByTestId("admin-sidebar").getByRole("navigation", { name: "เมนูหลังบ้าน" });

  for (const [path, section] of PAGES) {
    await page.goto(path);
    await expect(page.getByTestId("admin-navbar"), path).toBeVisible();
    await expect(nav.getByRole("link", { name: section }), path).toHaveAttribute("aria-current", "page");
    await expect(nav.locator('[aria-current="page"]'), path).toHaveCount(1);
    await expect(page.getByRole("main"), path).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 }), path).toHaveCount(1);
    await expect(page.locator("footer"), path).toHaveCount(0);
  }

  // The top bar: who is signed in, and no page links.
  const bar = page.getByTestId("admin-navbar");
  await expect(bar.getByTestId("admin-user")).toContainText("E2E Admin");
  await expect(bar.getByTestId("admin-role")).toHaveText("ADMIN");
  await expect(bar.getByRole("link", { name: "บทความ" })).toHaveCount(0);

  // The menu moves between pages and links to the Portal in the language of the admin area.
  await expect(nav.getByRole("link", { name: "ดูหน้าเว็บไซต์" })).toHaveAttribute("href", "/th");
  await nav.getByRole("link", { name: "หมวดหมู่" }).click();
  await expect(page).toHaveURL(/\/admin\/categories$/);
  await expect(page.getByRole("heading", { level: 1, name: "หมวดหมู่" })).toBeVisible();

  // The top bar stays in view when the page scrolls.
  await page.goto("/admin/articles");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(bar).toBeInViewport();

  await bar.getByRole("button", { name: "ออกจากระบบ" }).click();
  await expect(page).toHaveURL(/\/th$/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/th\/login\?callbackURL=%2Fadmin/);
});

test("the theme button switches to the dark palette and the choice survives a reload", async ({ page }) => {
  await signInAsAdmin(page);
  const html = page.locator("html");
  await expect(html).not.toHaveClass(/dark/);

  await page.getByRole("button", { name: "เปลี่ยนเป็นโหมดมืด" }).click();
  await expect(html).toHaveClass(/dark/);
  await expect(html).toHaveAttribute("data-theme", "dark");

  await page.reload();
  await expect(html).toHaveClass(/dark/);
  await page.getByRole("button", { name: "เปลี่ยนเป็นโหมดสว่าง" }).click();
  await expect(html).not.toHaveClass(/dark/);
});

test("the language button turns the frame to English and back", async ({ page }) => {
  await signInAsAdmin(page);
  // The button shows the short code of the other language; its accessible name is the full name.
  await expect(page.getByTestId("admin-navbar").getByTestId("language-switch")).toHaveText("EN");
  await page.getByTestId("admin-navbar").getByRole("button", { name: "English" }).click();
  const nav = page.getByTestId("admin-sidebar").getByRole("navigation", { name: "Admin sections" });
  await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(page.getByTestId("admin-navbar").getByTestId("language-switch")).toHaveText("TH");
  await page.getByTestId("admin-navbar").getByRole("button", { name: "ไทย" }).click();
  await expect(page.getByTestId("admin-sidebar").getByRole("navigation", { name: "เมนูหลังบ้าน" })).toBeVisible();
});

test("on a phone the menu opens as a dialog, takes the focus, closes with Escape and after a choice", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAsAdmin(page);

  const button = page.getByTestId("admin-menu-button");
  const dialog = page.getByRole("dialog", { name: "เมนู" });
  await expect(page.getByTestId("admin-sidebar")).toBeHidden();
  await expect(page.getByTestId("admin-navbar").getByRole("button", { name: "ออกจากระบบ" })).toBeHidden();
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(dialog).toBeHidden();

  // Opening moves the focus to the close button; Escape closes and gives the focus back.
  await button.click();
  await expect(dialog).toBeVisible();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(dialog.getByRole("button", { name: "ปิดเมนู" })).toBeFocused();
  await expect(dialog.getByRole("navigation", { name: "เมนูหลังบ้าน" }).getByRole("link", { name: "ภาพรวม" })).toHaveAttribute("aria-current", "page");
  await expect(dialog.getByTestId("admin-role")).toHaveText("ADMIN");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(button).toBeFocused();

  // The close button closes it too.
  await button.click();
  await dialog.getByRole("button", { name: "ปิดเมนู" }).click();
  await expect(dialog).toBeHidden();

  // Choosing a page goes there and closes the menu.
  await button.click();
  await dialog.getByRole("link", { name: "หมวดหมู่" }).click();
  await expect(page).toHaveURL(/\/admin\/categories$/);
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "หมวดหมู่" })).toBeVisible();

  // Signing out is in the menu on a phone.
  await button.click();
  await dialog.getByRole("button", { name: "ออกจากระบบ" }).click();
  await expect(page).toHaveURL(/\/th$/);
});
```

- [ ] **Step 3: Write the failing contrast test**

The sign-out button is white text on the gradient `--isl-ink-panel`. In `src/shared/styles/chula-pink.test.ts`, add this test directly above the test whose name starts with `` `${mode}: --brand reaches 3:1 as a graphic `` (inside the same loop over the modes):

```ts
    it(`${mode}: white text reaches 4.5:1 on both ends of the sign-out button's gradient (--isl-ink-panel)`, () => {
      const ends = tokens["--isl-ink-panel"].match(/#[0-9a-f]{6}/gi) ?? [];
      expect(ends).toHaveLength(2);
      for (const end of ends) expect(contrastRatio(tokens["--on-brand"], end), end).toBeGreaterThanOrEqual(4.5);
    });

```

Run: `npx vitest run src/shared/styles/chula-pink.test.ts`
Expected: PASS already (the palette has these values; the test pins them so a later palette change cannot break the button unnoticed). If it fails, stop and report: do not change the palette.

- [ ] **Step 4: Write the menu**

`src/features/auth/components/admin/admin-nav-list.tsx` (the whole file):

```tsx
"use client";

import { useId } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ExternalLink, FileText, Folder, LayoutDashboard, Settings, Users, type LucideIcon } from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { badgeText, isCurrentNav, navGroupsFor, type AdminNavIcon } from "../../_internal/admin-nav";
import type { Role } from "../../_internal/policies";

const ICONS: Record<AdminNavIcon, LucideIcon> = {
  overview: LayoutDashboard,
  articles: FileText,
  categories: Folder,
  users: Users,
  settings: Settings,
};

const ROW = `flex h-[46px] items-center gap-3 rounded-[12px] px-[18px] text-[15px] ${FOCUS_RING}`;
const ROW_IDLE = "text-ink hover:bg-soft";
const ROW_CURRENT = "bg-brand-deep font-semibold text-on-brand";
const GROUP_LABEL = "px-1 pb-1.5 pt-4 text-[13.5px] text-ink-muted";
const BADGE = "grid h-5 min-w-[22px] place-items-center rounded-[6px] px-1 text-[11px] font-semibold";

/**
 * The admin menu: the groups this role sees, the current page marked, and the link to the Portal. Drawn twice, in the
 * sidebar and in the small-screen menu. `onNavigate` runs when a link is pressed (the small-screen menu closes itself).
 */
export function AdminNavList({ role, aiDrafts, onNavigate }: { role: Role; aiDrafts: number; onNavigate?: () => void }) {
  const t = useT();
  const locale = useLocale();
  const pathname = usePathname();
  const id = useId();
  const drafts = badgeText(aiDrafts);

  return (
    <nav aria-label={t("admin.nav.label")} className="flex flex-col">
      {navGroupsFor(role).map((group) => (
        <div key={group.id} className="flex flex-col">
          {group.labelKey ? (
            <p id={`${id}-${group.id}`} className={GROUP_LABEL}>
              {t(group.labelKey)}
            </p>
          ) : null}
          <ul aria-labelledby={group.labelKey ? `${id}-${group.id}` : undefined} className="flex flex-col gap-1">
            {group.items.map((item) => {
              const Icon = ICONS[item.icon];
              const current = isCurrentNav(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={current ? "page" : undefined}
                    className={`${ROW} ${current ? ROW_CURRENT : ROW_IDLE}`}
                  >
                    <Icon className="size-[19px] shrink-0" strokeWidth={current ? 2 : 1.75} aria-hidden />
                    <span className="flex-1">{t(item.key)}</span>
                    {item.badge === "aiDrafts" && drafts ? (
                      <>
                        <span
                          aria-hidden
                          data-testid="nav-ai-drafts"
                          className={`${BADGE} ${current ? "bg-white/20 text-on-brand" : "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"}`}
                        >
                          {drafts}
                        </span>
                        <span className="sr-only">{t("admin.nav.aiDrafts", { n: aiDrafts })}</span>
                      </>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <div className="flex flex-col">
        <p id={`${id}-general`} className={GROUP_LABEL}>
          {t("admin.nav.group.general")}
        </p>
        <ul aria-labelledby={`${id}-general`} className="flex flex-col gap-1">
          <li>
            {/* A plain link: the Portal has its own root layout, so this is a full page load. */}
            <a href={`/${locale}`} className={`${ROW} ${ROW_IDLE}`}>
              <ExternalLink className="size-[19px] shrink-0" strokeWidth={1.75} aria-hidden />
              <span className="flex-1">{t("admin.nav.portal")}</span>
            </a>
          </li>
        </ul>
      </div>
    </nav>
  );
}
```

- [ ] **Step 5: Write the frame**

`src/features/auth/components/admin/admin-frame.tsx` (the whole file):

```tsx
"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { LogOut, Menu, X } from "lucide-react";
import { InitialsAvatar } from "@/shared/components/initials-avatar";
import { LanguageSwitcher } from "@/shared/components/language-switcher";
import { ThemeToggle } from "@/shared/components/theme-toggle";
import { FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import type { Role } from "../../_internal/policies";
import { authClient } from "../../auth-client";
import { AdminNavList } from "./admin-nav-list";

/** The width from which the sidebar shows and the menu button hides: Tailwind's `lg`. */
const WIDE = "(min-width: 1024px)";

const CARD = "border border-line bg-surface shadow-[var(--shadow-float)]";
const TILE = `grid size-10 shrink-0 place-items-center rounded-[10px] text-ink-2 hover:bg-soft hover:text-ink ${FOCUS_RING}`;
const LANGUAGE = `flex h-10 shrink-0 items-center rounded-[10px] px-3 text-[13px] font-semibold text-ink-2 hover:bg-soft hover:text-ink ${FOCUS_RING}`;
/** White text on --isl-ink-panel: both ends of that gradient pass 4.5:1 (chula-pink.test.ts). No display class: each use adds its own. */
const SIGN_OUT = `h-10 items-center justify-center gap-2 rounded-[10px] bg-[image:var(--isl-ink-panel)] px-4 text-[14px] font-bold text-on-brand shadow-[var(--shadow-btn)] hover:brightness-110 ${FOCUS_RING}`;

export interface AdminFrameUser {
  name: string;
  role: Role;
}

function Brand() {
  const t = useT();
  return (
    <>
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-[8px] bg-brand-deep text-[13px] font-bold text-on-brand">
        U
      </span>
      <span className="text-[17px] font-bold text-ink">{t("brand.wordmark")}</span>
    </>
  );
}

/** The avatar, the name and the role, as a link to the person's account page (a Portal page: a full page load). */
function UserLink({ user, className }: { user: AdminFrameUser; className: string }) {
  const t = useT();
  const locale = useLocale();
  return (
    <a href={`/${locale}/account`} className={`${className} ${FOCUS_RING}`} data-testid="admin-user">
      <InitialsAvatar name={user.name} />
      <span className="min-w-0 truncate text-[14px] font-semibold text-ink">{user.name}</span>
      <span className="rounded-[6px] bg-[var(--rose)] px-1.5 py-0.5 text-[10.5px] font-bold tracking-wide text-brand-ink" data-testid="admin-role">
        {user.role}
      </span>
      <span className="sr-only">{t("admin.account")}</span>
    </a>
  );
}

/**
 * The frame of every /admin page for staff (plan 1G): a floating top bar, a floating side menu from 1024px up, and
 * below that width a menu button that opens the same menu in a modal dialog. The layout feeds it; it decides nothing
 * about access (every page calls its own guard).
 */
export function AdminFrame({ user, aiDrafts, children }: { user: AdminFrameUser; aiDrafts: number; children: ReactNode }) {
  const t = useT();
  const locale = useLocale();
  const menu = useRef<HTMLDialogElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const signOut = async () => {
    try {
      await authClient.signOut();
    } finally {
      window.location.assign(`/${locale}`);
    }
  };

  // showModal() gives what a menu over the page needs: focus moves into it and stays there, Escape closes it, the
  // page behind is inert, and on closing the focus goes back to the button that opened it.
  const openMenu = () => {
    menu.current?.showModal();
    document.documentElement.style.overflow = "hidden";
    setMenuOpen(true);
  };
  const closeMenu = () => menu.current?.close();
  const onMenuClosed = () => {
    document.documentElement.style.overflow = "";
    setMenuOpen(false);
  };
  // The panel fills the dialog, so a press whose target is the dialog itself landed on the dimmed page around it.
  const onBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) closeMenu();
  };

  // The menu belongs to narrow screens. When the window grows to the sidebar's width, close it: the button that
  // opened it is gone, and an open modal dialog would keep the page inert.
  useEffect(() => {
    const wide = window.matchMedia(WIDE);
    const onChange = () => {
      if (wide.matches) menu.current?.close();
    };
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  return (
    <div className="min-h-screen bg-[var(--isl-page)] bg-[image:var(--isl-page-glow)] bg-no-repeat" data-testid="admin-frame">
      <a
        href="#admin-main"
        className={`sr-only rounded-[10px] bg-surface px-4 py-2 font-semibold text-brand-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 ${FOCUS_RING}`}
      >
        {t("admin.skip")}
      </a>
      <div className="mx-auto flex w-full max-w-[1344px] flex-col gap-6 px-3 pb-12 pt-3 lg:px-6 lg:pt-4">
        <header
          className="sticky top-3 z-40 flex h-16 items-center justify-between gap-2 rounded-[14px] border border-line bg-[color-mix(in_srgb,var(--isl-surface)_90%,transparent)] px-3 shadow-[var(--shadow-float)] backdrop-blur-md lg:top-4 lg:h-[72px] lg:rounded-[16px] lg:px-5"
          data-testid="admin-navbar"
        >
          <Link href="/admin" className={`flex min-w-0 items-center gap-2.5 rounded-[10px] ${FOCUS_RING}`}>
            <Brand />
            <span className="hidden truncate text-[13px] text-ink-muted xl:inline">{t("site.name")}</span>
          </Link>
          <div role="group" aria-label={t("admin.tools.label")} className="flex shrink-0 items-center gap-1 lg:gap-2">
            <ThemeToggle className={TILE} />
            <LanguageSwitcher className={LANGUAGE} />
            <span aria-hidden className="mx-1 hidden h-6 w-px bg-line lg:block" />
            <UserLink user={user} className="hidden max-w-[20rem] items-center gap-2.5 rounded-[10px] px-1.5 py-1 hover:bg-soft lg:flex" />
            <button type="button" onClick={() => void signOut()} className={`${SIGN_OUT} hidden lg:inline-flex`}>
              <LogOut className="size-4" aria-hidden />
              {t("account.signOut")}
            </button>
            <button
              type="button"
              onClick={openMenu}
              aria-label={t("admin.menu.open")}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              className={`${TILE} bg-soft lg:hidden`}
              data-testid="admin-menu-button"
            >
              <Menu className="size-[18px]" aria-hidden />
            </button>
          </div>
        </header>

        <div className="flex items-start gap-6">
          <div
            className={`sticky top-[112px] hidden max-h-[calc(100dvh-128px)] w-[260px] shrink-0 overflow-y-auto rounded-[12px] px-[18px] py-[22px] lg:block ${CARD}`}
            data-testid="admin-sidebar"
          >
            <AdminNavList role={user.role} aiDrafts={aiDrafts} />
          </div>
          <main id="admin-main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
            {children}
          </main>
        </div>
      </div>

      <dialog
        ref={menu}
        onClose={onMenuClosed}
        onClick={onBackdrop}
        aria-label={t("admin.menu.label")}
        className={`fixed left-3 top-3 m-0 h-[calc(100dvh-24px)] max-h-none w-[300px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[14px] p-0 text-ink backdrop:bg-[rgba(15,23,42,.45)] backdrop:backdrop-blur-[2px] ${CARD}`}
        data-testid="admin-menu"
      >
        <div className="flex h-full flex-col overflow-y-auto p-[18px]">
          <div className="flex items-center justify-between gap-2 pb-3">
            <span className="flex items-center gap-2.5">
              <Brand />
            </span>
            <button type="button" onClick={closeMenu} aria-label={t("admin.menu.close")} className={`${TILE} bg-soft`}>
              <X className="size-[18px]" aria-hidden />
            </button>
          </div>
          <AdminNavList role={user.role} aiDrafts={aiDrafts} onNavigate={closeMenu} />
          <div className="mt-auto flex flex-col gap-3 border-t border-line pt-4">
            <UserLink user={user} className="flex items-center gap-2.5 rounded-[10px] px-1.5 py-1 hover:bg-soft" />
            <button type="button" onClick={() => void signOut()} className={`${SIGN_OUT} flex w-full`}>
              <LogOut className="size-4" aria-hidden />
              {t("account.signOut")}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
```

- [ ] **Step 6: Wire it in and remove the old header**

```bash
git rm src/features/auth/components/admin-header.tsx
```

`src/features/auth/index.ts`:

```diff
--- a/src/features/auth/index.ts
+++ b/src/features/auth/index.ts
@@ -2,6 +2,6 @@
 export { authClient } from "./auth-client";
 export { LoginCard, type LoginCardProps } from "./components/login-card";
 export { AccountPanel, type AccountPanelUser } from "./components/account-panel";
-export { AdminHeader } from "./components/admin-header";
+export { AdminFrame, type AdminFrameUser } from "./components/admin/admin-frame";
 export { UserManager } from "./components/admin/user-manager";
 export type { AdminUser, AdminUserList } from "./_internal/user-types";
```

`src/app/admin/layout.tsx`:

```diff
--- a/src/app/admin/layout.tsx
+++ b/src/app/admin/layout.tsx
@@ -1,7 +1,8 @@
 import type { Metadata } from "next";
 import "../globals.css";
-import { AdminHeader } from "@/features/auth";
+import { AdminFrame } from "@/features/auth";
 import { authorize, getCurrentUser, STAFF_ROLES } from "@/features/auth/server";
+import { countAiDrafts } from "@/features/dashboard/server";
 import { getSettings, siteNameOf } from "@/features/settings/server";
 import { ThemeProvider } from "@/shared/components/theme-provider";
 import { fontVariables } from "@/shared/lib/fonts";
@@ -16,13 +17,17 @@ export async function generateMetadata(): Promise<Metadata> {
 
 /**
  * The root layout of /admin (there is no app/layout.tsx; the Portal's root is [locale]/layout.tsx). The language comes
- * from the NEXT_LOCALE cookie. This layout decides nothing about access: it shows the header to staff, and every page
- * calls requireStaffPage() itself (anonymous: login page; not staff: forbidden.tsx with HTTP 403).
+ * from the NEXT_LOCALE cookie. This layout decides nothing about access: it draws the frame (top bar and side menu)
+ * for staff, and every page calls requireStaffPage() itself (anonymous: login page; not staff: forbidden.tsx with
+ * HTTP 403, drawn without the frame). A layout is not rendered again when the person moves between admin pages, so
+ * the AI draft count in the menu is as fresh as the last full load or `router.refresh()` (the article form calls it
+ * after every save).
  */
 export default async function AdminLayout({ children }: { children: React.ReactNode }) {
   const locale = await getCookieLocale();
   const staff = authorize(await getCurrentUser(), STAFF_ROLES);
   const siteName = siteNameOf(await getSettings(), locale);
+  const aiDrafts = staff.ok ? await countAiDrafts() : 0;
 
   return (
     <html lang={locale} data-palette="chula-pink" suppressHydrationWarning>
@@ -30,10 +35,9 @@ export default async function AdminLayout({ children }: { children: React.ReactN
         <ThemeProvider>
           <I18nProvider locale={locale} overrides={{ "site.name": siteName }}>
             {staff.ok ? (
-              <>
-                <AdminHeader user={{ name: staff.user.name, role: staff.user.role }} />
-                <main className="mx-auto w-full max-w-6xl px-6 py-8">{children}</main>
-              </>
+              <AdminFrame user={{ name: staff.user.name, role: staff.user.role }} aiDrafts={aiDrafts}>
+                {children}
+              </AdminFrame>
             ) : (
               children
             )}
```

`src/shared/lib/i18n/messages/admin.ts`: delete the line of `"admin.portal"` (nothing reads it now):

```diff
-  "admin.portal": { th: "ไปหน้า Portal", en: "Open the Portal" },
```

Run: `grep -rn "AdminHeader\|admin\.portal\"" src e2e tests`
Expected: no line.

- [ ] **Step 7: Run the checks**

Run: `npm run check`
Expected: PASS.

- [ ] **Step 8: Run the E2E suite**

Make sure no db test run is in progress. Run:

```bash
rm -rf .next-e2e && caffeinate -dims npm run test:e2e > "${TMPDIR:-/tmp}/ufaq-1g-e2e.log" 2>&1; tail -40 "${TMPDIR:-/tmp}/ufaq-1g-e2e.log"
```

Expected: every spec passes, +4 tests (`admin-frame.spec.ts`). The older specs pass unchanged: they find the menu by its label "เมนูหลังบ้าน" and the sign-out button by its name, and both are still there.

- [ ] **Step 9: Look at it**

Run `npm run services:local` and `npm run dev` (port 3010), sign in as in HANDOFF "Dev sign-in", and compare `/admin/articles` at 1440px and at 390px with `desktop.png`, `mobile.png` and `mobile-menu-open.png`: the floating top bar, the sidebar card, the active row, the menu dialog. Switch the theme to dark and look again. Stop the dev server afterwards (only the one on 3010).

- [ ] **Step 10: Commit**

```bash
git add src/features/auth src/app/admin/layout.tsx src/shared/lib/i18n/messages/admin.ts src/shared/styles/chula-pink.test.ts e2e/admin-frame.spec.ts
git commit -m "feat(1G): admin frame: floating top bar, side menu, dialog menu on small screens

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: The read-only cards and the usage chart

These are server components with no state. Nothing renders them until Task 9; this task ends with the type check, the lint and the colour test.

Read first: the section "Dashboard content" of `docs/superpowers/design/1g-admin-dashboard/README.md`.

**Files:**
- Create: `src/features/dashboard/components/card.tsx`
- Create: `src/features/dashboard/components/kpi-cards.tsx`
- Create: `src/features/dashboard/components/top-viewed-card.tsx`
- Create: `src/features/dashboard/components/recent-card.tsx`
- Create: `src/features/dashboard/components/users-card.tsx`
- Create: `src/features/dashboard/components/usage-card.tsx`
- Modify: `src/shared/styles/chula-pink.css`, `src/shared/styles/chula-pink.test.ts`

**Interfaces:**
- Consumes (Task 1): the types, `wholeNumber`, `compactNumber`, `averagePerCategory`, `relativeTime`, `shortDay`, `dayRange`, `usageBars`, `axisLabelIndexes`, `busiestDay`, `dayCalls`, `USAGE_FEATURES`; `InitialsAvatar` (Task 5); `makeT` from `@/shared/lib/i18n/translate`; `FOCUS_RING` from `@/shared/components/ui`.
- Produces:
  - `card.tsx`: `CARD`, `CARD_LINK`, `EMPTY` (class strings) and `<Card id title count? sub? aside? className?>` (a `<section aria-labelledby>` with an `<h2>`; `data-testid` is the `id`)
  - `<KpiCards data locale />` (test ids `dash-kpi-{articles|published|drafts|aiDrafts|categories|views}` and `…-value`)
  - `<TopViewedCard items locale />` (`dash-top`, rows `dash-top-row`, `dash-top-empty`)
  - `<RecentCard items locale now />` (`dash-recent`, rows `dash-recent-row`, `dash-recent-empty`)
  - `<UsersCard users locale />` (`dash-users`, `dash-users-{ADMIN|STAFF|USER}`, `dash-users-closed`)
  - `<UsageCard usage locale />` (`dash-usage`, `dash-usage-chart`, `dash-usage-summary`, `dash-usage-legend-{feature}`, `dash-usage-table`, `dash-usage-empty`, `dash-usage-calls`, `dash-usage-tokens`)
  - CSS custom properties `--chart-index`, `--chart-search`, `--chart-translate` in light and dark

- [ ] **Step 1: Write the failing colour test**

In `src/shared/styles/chula-pink.test.ts`, add this test directly above the sign-out gradient test of Task 6 (inside the same loop over the modes):

```ts
    it(`${mode}: every chart series reaches 3:1 as a graphic on cards`, () => {
      for (const series of ["--chart-index", "--chart-search", "--chart-translate"]) {
        expect(contrastRatio(tokens[series], tokens["--isl-surface"]), series).toBeGreaterThanOrEqual(3);
      }
    });

```

Run: `npx vitest run src/shared/styles/chula-pink.test.ts`
Expected: FAIL in both modes (the tokens do not exist).

- [ ] **Step 2: Add the chart colours**

`src/shared/styles/chula-pink.css`:

```diff
--- a/src/shared/styles/chula-pink.css
+++ b/src/shared/styles/chula-pink.css
@@ -2,7 +2,8 @@
    Load it right after liyon-palettes.css: the light selector has the same specificity as Liyon's, and the dark
    selectors are higher, so this file wins either way. Every token set for light is set again for dark (tested).
    Brand: Chula pink #DA5F8E. White text on it is only 3.50:1, so text and text-bearing buttons use --brand-deep /
-   --brand-ink (spec §9 Theme). Every text pair passes 4.5:1, see chula-pink.test.ts. */
+   --brand-ink (spec §9 Theme). Every text pair passes 4.5:1, see chula-pink.test.ts.
+   --chart-*: the three series of the AI usage chart on the admin home (plan 1G); each reaches 3:1 on --isl-surface. */
 [data-palette="chula-pink"]{
   --bg-base:#F9EDF2; --bg-light:#FDF7FA; --bg-deep:#F1D9E3;
   --edge-grad:linear-gradient(135deg, rgba(46,83,207,.55) 0%, rgba(232,131,169,.64) 20%, rgba(218,95,142,.68) 60%, rgba(191,44,100,.72) 100%);
@@ -27,6 +28,7 @@
   --shadow-float:0 18px 48px rgba(191,44,100,.08);
   --ring-focus:0 0 0 3px rgba(218,95,142,.22);
   --heat-0:#F3E8ED; --heat-1:#F3C6D7; --heat-2:#E893B3; --heat-3:#DA5F8E; --heat-4:#A62657;
+  --chart-index:#BF2C64; --chart-search:#DA5F8E; --chart-translate:#6D3F78;
 }
 
 [data-palette="chula-pink"].dark,
@@ -54,4 +56,5 @@
   --shadow-float:0 18px 42px -16px rgba(0,0,0,.68);
   --ring-focus:0 0 0 3px rgba(240,141,179,.30);
   --heat-0:rgba(255,255,255,.10); --heat-1:#5A2A40; --heat-2:#8E3A60; --heat-3:#DA5F8E; --heat-4:#F5A8C6;
+  --chart-index:#F5A8C6; --chart-search:#DA5F8E; --chart-translate:#B79AD9;
 }
```

Run: `npx vitest run src/shared/styles/chula-pink.test.ts`
Expected: PASS.

- [ ] **Step 3: Write the card shell**

`src/features/dashboard/components/card.tsx` (the whole file):

```tsx
import type { ReactNode } from "react";
import { FOCUS_RING } from "@/shared/components/ui";

/** The surface of every block on the admin home. */
export const CARD = "rounded-[16px] border border-line bg-surface shadow-[var(--shadow-float)]";
/** A text link in a card's corner or row. */
export const CARD_LINK = `inline-flex items-center gap-1 rounded-[6px] text-[13.5px] font-semibold text-brand-ink hover:underline ${FOCUS_RING}`;
/** The line a card shows when it has nothing to list. */
export const EMPTY = "py-2 text-[14px] text-ink-muted";

/** A titled block: a `<section>` named by its `<h2>`. `count` follows the title in a lighter tone; `aside` sits in the top right corner. */
export function Card({
  id,
  title,
  count,
  sub,
  aside,
  className = "",
  children,
}: {
  id: string;
  title: string;
  count?: string;
  sub?: string;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} data-testid={id} className={`${CARD} flex flex-col gap-4 p-5 sm:p-6 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-[18px] font-bold text-ink">
            {title}
            {count !== undefined ? (
              <span className="ml-2 text-[14px] font-semibold text-ink-muted" data-testid={`${id}-count`}>
                {count}
              </span>
            ) : null}
          </h2>
          {sub ? <p className="text-[13px] text-ink-muted">{sub}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}
```

- [ ] **Step 4: Write the figures**

`src/features/dashboard/components/kpi-cards.tsx` (the whole file):

```tsx
import { Eye, FilePen, FileText, Folder, Globe, Sparkles, type LucideIcon } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { averagePerCategory, compactNumber, wholeNumber } from "../_internal/format";
import type { DashboardData } from "../_internal/types";
import { CARD } from "./card";

interface Kpi {
  id: string;
  icon: LucideIcon;
  label: string;
  value: string;
  sub: string;
}

/** The six figures at the top of the admin home: a description list, one term and its number per card. */
export function KpiCards({ data, locale }: { data: DashboardData; locale: Locale }) {
  const t = makeT(locale);
  const n = (value: number) => wholeNumber(locale, value);
  // Every article over the categories in use (plan 1G decision 3); no answer when none is active.
  const average = averagePerCategory(locale, data.articles.total, data.categories.active);

  const cards: Kpi[] = [
    {
      id: "articles",
      icon: FileText,
      label: t("dash.kpi.articles"),
      value: n(data.articles.total),
      sub: t("dash.kpi.articles.sub", { published: n(data.articles.published), draft: n(data.articles.draft) }),
    },
    {
      id: "published",
      icon: Globe,
      label: t("dash.kpi.published"),
      value: n(data.articles.published),
      sub: t("dash.kpi.published.sub", { th: n(data.translations.publishedTh), en: n(data.translations.publishedEn) }),
    },
    { id: "drafts", icon: FilePen, label: t("dash.kpi.drafts"), value: n(data.articles.draft), sub: t("dash.kpi.drafts.sub") },
    { id: "aiDrafts", icon: Sparkles, label: t("dash.kpi.aiDrafts"), value: n(data.translations.aiDrafts), sub: t("dash.kpi.aiDrafts.sub") },
    {
      id: "categories",
      icon: Folder,
      label: t("dash.kpi.categories"),
      value: n(data.categories.total),
      sub: average === null ? t("dash.kpi.categories.none") : t("dash.kpi.categories.sub", { n: average }),
    },
    { id: "views", icon: Eye, label: t("dash.kpi.views"), value: compactNumber(locale, data.articles.views), sub: t("dash.kpi.views.sub") },
  ];

  return (
    <section aria-label={t("dash.kpi.label")}>
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {cards.map((card) => (
          <div key={card.id} className={`${CARD} flex flex-col gap-2 p-4 sm:p-5`} data-testid={`dash-kpi-${card.id}`}>
            <dt className="flex items-center gap-2.5 text-[13.5px] font-semibold text-ink-2">
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-[var(--rose)] text-brand-ink">
                <card.icon className="size-4" />
              </span>
              {card.label}
            </dt>
            <dd className="flex flex-col gap-1">
              <span className="text-[30px] font-bold leading-tight text-ink" data-testid={`dash-kpi-${card.id}-value`}>
                {card.value}
              </span>
              <span className="text-[12.5px] text-ink-muted">{card.sub}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
```

- [ ] **Step 5: Write the three list cards**

`src/features/dashboard/components/top-viewed-card.tsx` (the whole file):

```tsx
import Link from "next/link";
import { FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { wholeNumber } from "../_internal/format";
import type { TopArticle } from "../_internal/types";
import { Card, EMPTY } from "./card";

/** Rows shown below 640px; from there up every row shows. */
const ON_SMALL = 5;

/** "บทความยอดนิยม": the articles opened most, by the running count (there is no view history, so no period). */
export function TopViewedCard({ items, locale }: { items: TopArticle[]; locale: Locale }) {
  const t = makeT(locale);

  return (
    <Card id="dash-top" title={t("dash.top.title")} aside={<span className="text-[12.5px] text-ink-muted">{t("dash.top.sub")}</span>}>
      {items.length === 0 ? (
        <p className={EMPTY} data-testid="dash-top-empty">
          {t("dash.top.empty")}
        </p>
      ) : (
        <ol className="flex flex-col divide-y divide-line border-t border-line">
          {items.map((item, index) => (
            <li key={item.articleId} className={`items-center gap-3 py-2.5 ${index >= ON_SMALL ? "hidden sm:flex" : "flex"}`} data-testid="dash-top-row">
              <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-[7px] bg-[var(--rose)] text-[11px] font-bold text-brand-ink">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <Link href={`/admin/articles/${item.articleId}`} className={`font-semibold text-ink hover:underline ${FOCUS_RING}`}>
                  {item.title}
                </Link>
                <span className="block text-[12.5px] text-ink-muted">{item.categoryName ?? t("art.noCategory")}</span>
              </span>
              <span className="shrink-0 font-bold text-ink">
                <span aria-hidden>{wholeNumber(locale, item.views)}</span>
                <span className="sr-only">{t("dash.top.views", { n: wholeNumber(locale, item.views) })}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
```

`src/features/dashboard/components/recent-card.tsx` (the whole file):

```tsx
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { InitialsAvatar } from "@/shared/components/initials-avatar";
import { FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { relativeTime } from "../_internal/format";
import type { RecentEdit } from "../_internal/types";
import { Card, CARD_LINK, EMPTY } from "./card";

/** "แก้ไขล่าสุด": the articles written to last, who saved them (a display name, never an email) and how long ago. */
export function RecentCard({ items, locale, now }: { items: RecentEdit[]; locale: Locale; now: Date }) {
  const t = makeT(locale);

  return (
    <Card
      id="dash-recent"
      title={t("dash.recent.title")}
      aside={
        <Link href="/admin/articles" className={CARD_LINK}>
          {t("dash.recent.all")}
        </Link>
      }
    >
      {items.length === 0 ? (
        <p className={EMPTY} data-testid="dash-recent-empty">
          {t("dash.recent.empty")}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-line border-t border-line">
          {items.map((item) => (
            <li key={item.articleId} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4" data-testid="dash-recent-row">
              <div className="min-w-0 flex-1">
                <Link href={`/admin/articles/${item.articleId}`} className={`font-semibold text-ink hover:underline ${FOCUS_RING}`}>
                  {item.title}
                </Link>
                <p className="text-[13px] text-ink-muted">
                  {item.categoryName ?? t("art.noCategory")} · {item.locales.map((language) => t(`dash.lang.${language}`)).join(", ")}
                </p>
              </div>
              <div className="flex items-center justify-between gap-4 sm:w-[320px] sm:shrink-0">
                <span className="flex min-w-0 items-center gap-2 text-[13.5px] text-ink-2">
                  {item.byAi ? (
                    <>
                      <Sparkles className="size-4 shrink-0 text-brand-ink" aria-hidden />
                      {t("dash.recent.ai")}
                    </>
                  ) : item.editorName ? (
                    <>
                      <InitialsAvatar name={item.editorName} size="sm" />
                      <span className="truncate">{item.editorName}</span>
                    </>
                  ) : (
                    t("dash.recent.unknown")
                  )}
                </span>
                <time dateTime={item.updatedAt} className="shrink-0 text-[13px] text-ink-muted">
                  {relativeTime(locale, item.updatedAt, now)}
                </time>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
```

`src/features/dashboard/components/users-card.tsx` (the whole file):

```tsx
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { wholeNumber } from "../_internal/format";
import type { UserCounts, UserRole } from "../_internal/types";
import { Card, CARD_LINK } from "./card";

const ROLES: readonly UserRole[] = ["ADMIN", "STAFF", "USER"];

/** "ผู้ใช้": counts only, never a name or an email. The page draws it for an ADMIN alone (spec §5). */
export function UsersCard({ users, locale }: { users: UserCounts; locale: Locale }) {
  const t = makeT(locale);
  const n = (value: number) => wholeNumber(locale, value);

  return (
    <Card
      id="dash-users"
      title={t("dash.users.title")}
      aside={<span className="rounded-[6px] bg-soft px-2 py-0.5 text-[11px] font-bold text-ink-2">{t("dash.users.adminOnly")}</span>}
    >
      <dl aria-label={t("dash.users.active")} className="grid grid-cols-3 gap-3">
        {ROLES.map((role) => (
          // The term comes first in the markup and the number shows above it.
          <div key={role} className="flex flex-col-reverse rounded-[12px] bg-soft px-4 py-3" data-testid={`dash-users-${role}`}>
            <dt className="flex flex-col text-[12px] font-semibold text-ink-2">
              {role}
              <span className="font-normal text-ink-muted">{t(`account.role.${role}`)}</span>
            </dt>
            <dd className="text-[22px] font-bold text-ink">{n(users.active[role])}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <span className="text-[13.5px] text-ink-muted" data-testid="dash-users-closed">
          {t("dash.users.closed", { n: n(users.closed) })}
        </span>
        <Link href="/admin/users" className={CARD_LINK}>
          {t("dash.users.manage")}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
    </Card>
  );
}
```

- [ ] **Step 6: Write the usage card**

The chart is an `<svg>` of `<rect>`s whose positions come from `usageBars` (Task 1, unit-tested). `preserveAspectRatio="none"` lets it stretch to the card; `vectorEffect="non-scaling-stroke"` keeps hairlines thin. The drawing is hidden from assistive technology; the `<figcaption>` sentence and the table in `<details>` say the same.

`src/features/dashboard/components/usage-card.tsx` (the whole file):

```tsx
import type { AiFeatureName } from "@/shared/lib/ai/metered";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { compactNumber, dayRange, shortDay, wholeNumber } from "../_internal/format";
import type { DashboardData } from "../_internal/types";
import { axisLabelIndexes, busiestDay, dayCalls, usageBars, USAGE_FEATURES } from "../_internal/usage-chart";
import { Card, EMPTY } from "./card";

/** The drawing's own units; the SVG stretches to the card's width. */
const BOX = { width: 940, height: 150, gap: 6 };
/** Set for both themes in src/shared/styles/chula-pink.css; each reaches 3:1 on the card (chula-pink.test.ts). */
const COLOR: Record<AiFeatureName, string> = {
  EMBED_DOCUMENT: "var(--chart-index)",
  EMBED_QUERY: "var(--chart-search)",
  TRANSLATE: "var(--chart-translate)",
};

/**
 * "การใช้ AI 30 วันล่าสุด": calls per Bangkok day, stacked by feature, drawn as plain SVG. The drawing is hidden from
 * screen readers; the sentence under it and the table say the same in words and numbers.
 */
export function UsageCard({ usage, locale }: { usage: DashboardData["usage"]; locale: Locale }) {
  const t = makeT(locale);
  const n = (value: number) => wholeNumber(locale, value);
  const { days, totals } = usage;
  const { bars } = usageBars(days, BOX);
  const labelled = axisLabelIndexes(days.length);
  const busiest = busiestDay(days);
  const feature = (name: AiFeatureName) => t(`dash.usage.feature.${name}`);

  return (
    <Card
      id="dash-usage"
      title={t("dash.usage.title")}
      sub={dayRange(locale, days[0].day, days[days.length - 1].day)}
      aside={
        <dl className="flex gap-6 text-right">
          <div className="flex flex-col-reverse">
            <dt className="text-[12px] text-ink-muted">{t("dash.usage.calls")}</dt>
            <dd className="text-[22px] font-bold leading-tight text-ink" data-testid="dash-usage-calls">
              {n(totals.allCalls)}
            </dd>
          </div>
          <div className="flex flex-col-reverse">
            <dt className="text-[12px] text-ink-muted">{t("dash.usage.tokens")}</dt>
            <dd className="text-[22px] font-bold leading-tight text-ink" data-testid="dash-usage-tokens">
              {compactNumber(locale, totals.allTokens)}
            </dd>
          </div>
        </dl>
      }
    >
      {busiest === null ? (
        <p className={EMPTY} data-testid="dash-usage-empty">
          {t("dash.usage.empty")}
        </p>
      ) : (
        <>
          <figure className="flex flex-col gap-2">
            <svg viewBox={`0 0 ${BOX.width} ${BOX.height}`} preserveAspectRatio="none" className="h-[160px] w-full" aria-hidden="true" focusable="false" data-testid="dash-usage-chart">
              {[0.25, 0.5, 0.75].map((line) => (
                <line key={line} x1={0} x2={BOX.width} y1={BOX.height * line} y2={BOX.height * line} stroke="var(--isl-line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              ))}
              {bars.flatMap((bar) =>
                bar.segments.map((segment) => (
                  <rect
                    key={`${bar.day}-${segment.feature}`}
                    x={bar.x}
                    y={segment.y}
                    width={bar.width}
                    height={segment.height}
                    fill={COLOR[segment.feature]}
                    stroke="var(--isl-surface)"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  >
                    <title>{t("dash.usage.bar", { day: shortDay(locale, bar.day), label: feature(segment.feature), calls: n(segment.calls) })}</title>
                  </rect>
                )),
              )}
            </svg>
            <div aria-hidden className="relative h-4 text-[11.5px] text-ink-muted">
              {labelled.map((index, position) => {
                const first = position === 0;
                const last = position === labelled.length - 1;
                const centre = ((bars[index].x + bars[index].width / 2) / BOX.width) * 100;
                return (
                  <span
                    key={index}
                    className="absolute top-0 whitespace-nowrap"
                    style={first ? { left: 0 } : last ? { right: 0 } : { left: `${centre}%`, transform: "translateX(-50%)" }}
                  >
                    {shortDay(locale, days[index].day)}
                  </span>
                );
              })}
            </div>
            <figcaption className="text-[13px] text-ink-2" data-testid="dash-usage-summary">
              {t("dash.usage.summary", {
                calls: n(totals.allCalls),
                tokens: compactNumber(locale, totals.allTokens),
                day: shortDay(locale, busiest.day),
                max: n(dayCalls(busiest)),
              })}
            </figcaption>
          </figure>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-ink-2">
            {USAGE_FEATURES.map((name) => (
              <li key={name} className="flex items-center gap-2" data-testid={`dash-usage-legend-${name}`}>
                <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: COLOR[name] }} />
                {totals.tokens[name] > 0
                  ? t("dash.usage.legendTokens", { label: feature(name), calls: n(totals.calls[name]), tokens: compactNumber(locale, totals.tokens[name]) })
                  : t("dash.usage.legend", { label: feature(name), calls: n(totals.calls[name]) })}
              </li>
            ))}
          </ul>
          <p className="text-[12.5px] text-ink-muted">{t("dash.usage.tokensNote")}</p>
          <details data-testid="dash-usage-table">
            <summary className="cursor-pointer text-[13.5px] font-semibold text-brand-ink">{t("dash.usage.table")}</summary>
            <div className="dt-wrap mt-3">
              <div className="scroll">
                <table className="dt">
                  <caption className="sr-only">{t("dash.usage.title")}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t("dash.usage.col.day")}</th>
                      {USAGE_FEATURES.map((name) => (
                        <th key={name} scope="col">
                          {feature(name)}
                        </th>
                      ))}
                      <th scope="col">{t("dash.usage.col.total")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {days.map((day) => (
                      <tr key={day.day}>
                        <th scope="row" className="nowrap">
                          {shortDay(locale, day.day)}
                        </th>
                        {USAGE_FEATURES.map((name) => (
                          <td key={name}>{n(day.calls[name])}</td>
                        ))}
                        <td>{n(dayCalls(day))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </details>
        </>
      )}
    </Card>
  );
}
```

- [ ] **Step 7: Run the checks**

Run: `npm run check`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/features/dashboard/components src/shared/styles/chula-pink.css src/shared/styles/chula-pink.test.ts
git commit -m "feat(1G): dashboard cards: figures, most viewed, recent edits, users, AI usage chart in plain SVG

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: The needs card, the index card and the retry button

**Files:**
- Create: `src/features/dashboard/_internal/need-rows.ts`, `src/features/dashboard/_internal/need-rows.test.ts`
- Create: `src/features/dashboard/components/needs-card.tsx` (client)
- Create: `src/features/dashboard/components/retry-failed.tsx` (client)
- Create: `src/features/dashboard/components/index-card.tsx`

**Interfaces:**
- Consumes: `NeedItem`, `NeedKind`, `IndexState`, `DashboardData` (Task 1); `relativeTime`, `wholeNumber` (Task 1); `NEED_KINDS`, `needsHref`, `visibleNeeds`, `NeedFilter`, `retryErrorKey` (Task 1); `Card`, `CARD_LINK`, `EMPTY` (Task 7); `POST /api/v1/admin/articles/reindex-failed` → `{ queued: number }` (Task 3); existing `adminFetch<T>(method, path, body?)` and `apiErrorCode(err)` from `@/shared/lib/http/admin-fetch`; the existing message `art.noCategory`.
- Produces:
  - `needRows(locale, items: readonly NeedItem[], now: Date): NeedRow[]` with `NeedRow = { key; kind; href; title; detail }`
  - `<NeedsCard rows counts total />` (client; `total` is `DashboardData.needs.total`, the deduplicated number the title and the "ทั้งหมด" pill show; `dash-needs`, `dash-needs-count`, `dash-needs-pill-{all|aiDraft|indexFailed|noEnglish}` with `aria-pressed`, rows `dash-needs-row`, `dash-needs-all`, `dash-needs-more`, `dash-needs-empty`)
  - `<IndexCard index translations locale />` (`dash-index`, `dash-index-{READY|PENDING|FAILED|NONE}`, `dash-index-empty`)
  - `<RetryFailed failed />` (client; `dash-retry-failed`, `dash-retry-result`)

Why the rows are built on the server: a relative time ("5 ชั่วโมงที่แล้ว") worked out again in the browser could differ from the server's text and break hydration. The client component receives finished texts and only filters.

- [ ] **Step 1: Write the failing test**

`src/features/dashboard/_internal/need-rows.test.ts` (the whole file):

```ts
import { describe, expect, it } from "vitest";
import { needRows } from "./need-rows";
import type { NeedItem } from "./types";

const now = new Date("2026-12-10T03:00:00.000Z");
const item = (over: Partial<NeedItem>): NeedItem => ({
  kind: "noEnglish",
  articleId: "11111111-1111-4111-8111-111111111111",
  title: "ค่าเทอม",
  categoryName: "การเงิน",
  locale: null,
  at: "2026-12-09T22:00:00.000Z",
  ...over,
});

describe("needRows", () => {
  it("links to the article's edit page and says what is wrong after the category", () => {
    expect(needRows("th", [item({})], now)).toEqual([
      {
        key: "noEnglish-11111111-1111-4111-8111-111111111111-th",
        kind: "noEnglish",
        href: "/admin/articles/11111111-1111-4111-8111-111111111111",
        title: "ค่าเทอม",
        detail: "การเงิน · มีเฉพาะภาษาไทย",
      },
    ]);
  });

  it("says when the AI wrote a draft and which language failed to index", () => {
    const rows = needRows("th", [item({ kind: "aiDraft", locale: "en" }), item({ kind: "indexFailed", locale: "en" }), item({ kind: "indexFailed", locale: "th" }), item({ kind: "indexFailed", locale: "both" })], now);
    expect(rows.map((row) => row.detail)).toEqual([
      "การเงิน · AI ร่างฉบับ English เมื่อ 5 ชั่วโมงที่แล้ว",
      "การเงิน · ฉบับ English ทำดัชนีไม่สำเร็จ",
      "การเงิน · ฉบับภาษาไทยทำดัชนีไม่สำเร็จ",
      "การเงิน · ฉบับภาษาไทยและ English ทำดัชนีไม่สำเร็จ",
    ]);
    expect(new Set(rows.map((row) => row.key)).size).toBe(4);
  });

  it("names a missing category and speaks English", () => {
    expect(needRows("th", [item({ categoryName: null })], now)[0].detail).toBe("ไม่มีหมวดหมู่ · มีเฉพาะภาษาไทย");
    expect(needRows("en", [item({ categoryName: null })], now)[0].detail).toBe("No category · Thai only");
  });
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx vitest run src/features/dashboard/_internal/need-rows.test.ts`
Expected: FAIL with "Failed to resolve import" for `./need-rows`.

- [ ] **Step 3: Write the row builder**

`src/features/dashboard/_internal/need-rows.ts` (the whole file):

```ts
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { relativeTime } from "./format";
import type { NeedItem, NeedKind } from "./types";

/** One row of the "needs action" card, with its texts already in the reader's language. */
export interface NeedRow {
  key: string;
  kind: NeedKind;
  /** the article's edit page */
  href: string;
  title: string;
  /** "category · what is wrong" */
  detail: string;
}

function reason(locale: Locale, item: NeedItem, now: Date): string {
  if (item.kind === "aiDraft") return translate(locale, "dash.needs.detail.aiDraft", { when: relativeTime(locale, item.at, now) });
  if (item.kind === "indexFailed") return translate(locale, `dash.needs.detail.indexFailed.${item.locale ?? "th"}`);
  return translate(locale, "dash.needs.detail.noEnglish");
}

/**
 * The rows the card shows. Built on the server, so the client component only filters them: a relative time worked out
 * again in the browser could differ from the server's and break hydration.
 */
export function needRows(locale: Locale, items: readonly NeedItem[], now: Date): NeedRow[] {
  return items.map((item) => ({
    key: `${item.kind}-${item.articleId}-${item.locale ?? "th"}`,
    kind: item.kind,
    href: `/admin/articles/${item.articleId}`,
    title: item.title,
    detail: `${item.categoryName ?? translate(locale, "art.noCategory")} · ${reason(locale, item, now)}`,
  }));
}
```

Run: `npx vitest run src/features/dashboard/_internal/need-rows.test.ts`
Expected: PASS.

- [ ] **Step 4: Write the needs card**

The pills are buttons with `aria-pressed`. The link of a row ends with the article's title for screen readers, so two "เพิ่มคำแปล" links are told apart.

`src/features/dashboard/components/needs-card.tsx` (the whole file):

```tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";
import type { NeedRow } from "../_internal/need-rows";
import type { NeedKind } from "../_internal/types";
import { NEED_KINDS, needsHref, visibleNeeds, type NeedFilter } from "../_internal/view";
import { Card, CARD_LINK, EMPTY } from "./card";

/** Background and text of a kind's pill and chip: Liyon's tone tokens, which have their own dark values. */
const TONE: Record<NeedKind, string> = {
  noEnglish: "bg-[var(--tone-blue-bg)] text-[var(--tone-blue-ink)]",
  aiDraft: "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]",
  indexFailed: "bg-[var(--tone-red-bg)] text-[var(--tone-red-ink)]",
};
const PILL = `inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ${FOCUS_RING}`;
/** The pressed pill: the page's text colour as the background, the card's surface as the text, in both themes. */
const PILL_ON = "bg-ink text-[var(--isl-surface)]";

/**
 * "ต้องดำเนินการ": what staff should look at, with a pill per group. `rows` holds the newest rows of every group and
 * `counts` the real number of articles per group; `total` counts an article once even when it is in two groups (what
 * "see all" lists). A pill only chooses which rows show, nothing is fetched.
 */
export function NeedsCard({ rows, counts, total }: { rows: NeedRow[]; counts: Record<NeedKind, number>; total: number }) {
  const t = useT();
  const [filter, setFilter] = useState<NeedFilter>("all");
  const shown = visibleNeeds(rows, filter);
  const inGroup = filter === "all" ? total : counts[filter];
  const pills: Array<{ id: NeedFilter; label: string; count: number; tone: string }> = [
    { id: "all", label: t("dash.needs.filter.all"), count: total, tone: "bg-soft text-ink-2" },
    ...NEED_KINDS.map((kind) => ({ id: kind, label: t(`dash.needs.kind.${kind}`), count: counts[kind], tone: TONE[kind] })),
  ];

  return (
    <Card
      id="dash-needs"
      title={t("dash.needs.title")}
      count={String(total)}
      aside={
        total > 0 ? (
          <Link href={needsHref(filter)} className={CARD_LINK} data-testid="dash-needs-all">
            {t("dash.needs.all")}
          </Link>
        ) : null
      }
    >
      {total === 0 ? (
        <p className={EMPTY} data-testid="dash-needs-empty">
          {t("dash.needs.empty")}
        </p>
      ) : (
        <>
          <div role="group" aria-label={t("dash.needs.filter.label")} className="flex flex-wrap gap-2">
            {pills.map((pill) => (
              <button
                key={pill.id}
                type="button"
                aria-pressed={filter === pill.id}
                onClick={() => setFilter(pill.id)}
                className={`${PILL} ${filter === pill.id ? PILL_ON : pill.tone}`}
                data-testid={`dash-needs-pill-${pill.id}`}
              >
                {pill.label}
                <span>{pill.count}</span>
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className={EMPTY}>{t("dash.needs.emptyKind")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line border-t border-line">
              {shown.map((row) => (
                <li key={row.key} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4" data-testid="dash-needs-row">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{row.title}</p>
                    <p className="text-[13px] text-ink-muted">{row.detail}</p>
                  </div>
                  <div className="flex shrink-0 items-center justify-between gap-4">
                    <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${TONE[row.kind]}`}>{t(`dash.needs.kind.${row.kind}`)}</span>
                    <Link href={row.href} className={CARD_LINK}>
                      {t(`dash.needs.go.${row.kind}`)}
                      <span className="sr-only">{row.title}</span>
                      <ChevronRight className="size-4" aria-hidden />
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {inGroup > shown.length ? (
            <p className="text-[13px] text-ink-muted" data-testid="dash-needs-more">
              {t("dash.needs.more", { shown: shown.length, total: inGroup })}
            </p>
          ) : null}
        </>
      )}
    </Card>
  );
}
```

- [ ] **Step 5: Write the retry button and the index card**

The status line is a live region that is **always rendered**, also while empty (it keeps a minimum height), because a screen reader only announces text that arrives in a region already on the page. After a success the numbers reload and the button disappears when nothing is failed any more; the handler therefore moves the focus to the status line (`tabIndex={-1}`) before the reload, so the focus never falls back to `<body>`.

`src/features/dashboard/components/retry-failed.tsx` (the whole file):

```tsx
"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import { adminFetch, apiErrorCode } from "@/shared/lib/http/admin-fetch";
import { useT } from "@/shared/lib/i18n/client";
import { retryErrorKey } from "../_internal/view";

const BUTTON = `inline-flex h-10 w-full items-center justify-center gap-2 rounded-[12px] border border-[var(--tone-red-solid)] bg-[var(--tone-red-bg)] px-4 text-[14px] font-semibold text-[var(--tone-red-ink)] hover:brightness-95 disabled:opacity-60 ${FOCUS_RING}`;

/**
 * "ทำดัชนีที่ล้มเหลวใหม่ (N)": queues every published translation whose index FAILED, then reloads the numbers. The
 * component stays on the page when nothing is failed (it then draws no button), so the line that says what happened
 * survives the reload that takes the button away. That reload would leave the keyboard focus on a button that is gone
 * (the browser then drops it to <body>), so after a success the focus moves to the status line first.
 */
export function RetryFailed({ failed }: { failed: number }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const status = useRef<HTMLParagraphElement>(null);

  async function retry() {
    setBusy(true);
    setResult(null);
    try {
      const { queued } = await adminFetch<{ queued: number }>("POST", "/api/v1/admin/articles/reindex-failed");
      setResult({ ok: true, text: queued > 0 ? t("dash.index.retry.done", { n: queued }) : t("dash.index.retry.none") });
      status.current?.focus();
      router.refresh();
    } catch (err) {
      setResult({ ok: false, text: t(retryErrorKey(apiErrorCode(err))) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {failed > 0 ? (
        <button type="button" onClick={retry} disabled={busy} className={BUTTON} data-testid="dash-retry-failed">
          <RefreshCw className="size-4" aria-hidden />
          {t("dash.index.retry", { n: failed })}
        </button>
      ) : null}
      {/* Always rendered, also while empty (it keeps its line height): a live region must be in the page before its
          text arrives, or a screen reader says nothing. */}
      <p
        ref={status}
        role="status"
        tabIndex={-1}
        className={`min-h-5 rounded-[6px] text-[13px] font-semibold ${FOCUS_RING} ${result?.ok === false ? "text-[var(--tone-red-ink)]" : "text-[var(--tone-green-ink)]"}`}
        data-testid="dash-retry-result"
      >
        {result?.text}
      </p>
    </div>
  );
}
```

`src/features/dashboard/components/index-card.tsx` (the whole file):

```tsx
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { wholeNumber } from "../_internal/format";
import type { DashboardData, IndexState } from "../_internal/types";
import { Card, EMPTY } from "./card";
import { RetryFailed } from "./retry-failed";

const ORDER: readonly IndexState[] = ["READY", "PENDING", "FAILED", "NONE"];
/** Liyon's solid tones: each reaches 3:1 on the card in both themes. */
const FILL: Record<IndexState, string> = {
  READY: "bg-[var(--tone-green-solid)]",
  PENDING: "bg-[var(--tone-amber-solid)]",
  FAILED: "bg-[var(--tone-red-solid)]",
  NONE: "bg-[var(--tone-grey-solid)]",
};

/** "ดัชนีค้นหา": the published translations by index state, as a bar and as numbers, and the retry button. */
export function IndexCard({ index, translations, locale }: { index: DashboardData["index"]; translations: DashboardData["translations"]; locale: Locale }) {
  const t = makeT(locale);
  const n = (value: number) => wholeNumber(locale, value);
  const total = ORDER.reduce((sum, state) => sum + index[state], 0);

  return (
    <Card
      id="dash-index"
      title={t("dash.index.title")}
      sub={t("dash.index.sub", { total: n(total), th: n(translations.publishedTh), en: n(translations.publishedEn) })}
    >
      {total === 0 ? (
        <p className={EMPTY} data-testid="dash-index-empty">
          {t("dash.index.empty")}
        </p>
      ) : (
        <>
          <div
            role="img"
            aria-label={t("dash.index.bar", { ready: n(index.READY), pending: n(index.PENDING), failed: n(index.FAILED), none: n(index.NONE) })}
            className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
          >
            {ORDER.filter((state) => index[state] > 0).map((state) => (
              <span key={state} className={`min-w-1.5 basis-0 ${FILL[state]}`} style={{ flexGrow: index[state] }} />
            ))}
          </div>
          <dl className="flex flex-col gap-2">
            {ORDER.map((state) => (
              <div key={state} className="flex items-center justify-between gap-3 text-[14px]">
                <dt className="flex items-center gap-2.5 text-ink">
                  <span aria-hidden className={`size-2.5 shrink-0 rounded-[3px] ${FILL[state]}`} />
                  {t(`dash.index.${state}`)}
                  <span className="text-[11.5px] text-ink-muted">{state}</span>
                </dt>
                <dd className={`font-bold ${state === "FAILED" && index.FAILED > 0 ? "text-[var(--tone-red-ink)]" : "text-ink"}`} data-testid={`dash-index-${state}`}>
                  {n(index[state])}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <RetryFailed failed={index.FAILED} />
    </Card>
  );
}
```

- [ ] **Step 6: Run the checks**

Run: `npm run check`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/features/dashboard
git commit -m "feat(1G): needs card with group filter, index card, re-index-the-failed button

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: The `/admin` page and its E2E

Read first: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/page.md` and `loading.md` (to see why this plan adds no `loading.tsx`: decision 12).

**Files:**
- Create: `src/features/dashboard/components/dashboard-view.tsx`
- Modify: `src/features/dashboard/server.ts`
- Modify: `src/app/admin/page.tsx`
- Modify: `src/shared/lib/i18n/messages/admin.ts` (remove `admin.welcome`, `admin.welcomeSub`)
- Create: `e2e/dashboard.spec.ts`

**Interfaces:**
- Consumes: `getDashboard`, `DashboardData` (Task 2); every card (Tasks 7 and 8); `needRows` (Task 8); `longDate`, `wholeNumber` (Task 1); `requireStaffPage` from `@/features/auth/server` (returns the user with `name` and `role`); `getCookieLocale` from `@/shared/lib/i18n/server`; `logger`; `BTN_PRIMARY`, `FOCUS_RING`; E2E helpers `E2E_ADMIN`, `E2E_STAFF`, `signIn`, `signInAsAdmin`, `adminApi`, `lowerStaffAccount` (Task 6) and `E2E_ENV` from `playwright.config.ts`.
- Produces: `DashboardView({ data, locale, userName })` and `DashboardUnavailable({ locale })` from `@/features/dashboard/server` (test ids `dashboard`, `dash-date`, `dash-summary`, `dashboard-unavailable`); the page at `/admin`.

Rules of the page:
- It starts with `await requireStaffPage("/admin")`, so the guard test and the 403 / redirect behaviour stay as they are.
- `getDashboard({ includeUsers: user.role === "ADMIN" })`: a STAFF member's page never runs the users query.
- The read is wrapped in a function that catches, logs `component` and the error message only, and returns `null`; the JSX is chosen outside the `try` (React's rules: no JSX built inside `try`/`catch`).
- No `loading.tsx`, no `<Suspense>`.

- [ ] **Step 1: Write the failing E2E spec**

`e2e/dashboard.spec.ts` (the whole file):

```ts
import { expect, test } from "@playwright/test";
import { E2E_ENV } from "../playwright.config";
import { adminApi, E2E_ADMIN, E2E_STAFF, lowerStaffAccount, signIn, signInAsAdmin } from "./staff";

type Saved = { id: string };

const KPIS = ["articles", "published", "drafts", "aiDrafts", "categories", "views"];

test("an admin sees the overview: figures, what needs action, the index, recent edits, AI usage and users", async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  const title = `ภาพรวม ${stamp}`;

  await signInAsAdmin(page);
  const category = await adminApi<Saved>(page, "post", "/api/v1/admin/categories", { slug: `e2e-dash-${stamp}`, th: { name: `หมวดภาพรวม ${stamp}` } });
  const article = await adminApi<Saved>(page, "post", "/api/v1/admin/articles", {
    categoryId: category.id,
    th: { title, content: `<p>เนื้อหาสำหรับหน้าภาพรวม ${stamp}</p>`, status: "PUBLISHED" },
  });

  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1, name: `สวัสดี ${E2E_ADMIN.name}` })).toBeVisible();
  // A Thai date with the Buddhist year: 2569 for 2026.
  await expect(page.getByTestId("dash-date")).toHaveText(/^วัน\S+ที่ \d{1,2} \S+ 25\d\d$/);
  await expect(page.getByTestId("dash-summary")).toContainText("รายการที่ต้องดำเนินการ");
  for (const kpi of KPIS) await expect(page.getByTestId(`dash-kpi-${kpi}-value`), kpi).toHaveText(/^[\d,.]+( ล้าน)?$/);
  await expect(page.getByRole("link", { name: "เขียนบทความใหม่" })).toHaveAttribute("href", "/admin/articles/new");
  await expect(page.getByRole("link", { name: "เพิ่มหมวดหมู่" })).toHaveAttribute("href", "/admin/categories");

  // Needs action: the article just published in Thai only is the newest row.
  const needs = page.getByTestId("dash-needs");
  const mine = needs.getByTestId("dash-needs-row").filter({ hasText: title });
  await expect(needs.getByTestId("dash-needs-row").first()).toContainText(title);
  await expect(mine).toContainText(`หมวดภาพรวม ${stamp} · มีเฉพาะภาษาไทย`);
  await expect(mine.getByRole("link", { name: `เพิ่มคำแปล ${title}` })).toHaveAttribute("href", `/admin/articles/${article.id}`);

  // The pills choose a group without leaving the page.
  await needs.getByTestId("dash-needs-pill-aiDraft").click();
  await expect(needs.getByTestId("dash-needs-pill-aiDraft")).toHaveAttribute("aria-pressed", "true");
  await expect(mine).toHaveCount(0);
  await needs.getByTestId("dash-needs-pill-noEnglish").click();
  await expect(mine).toHaveCount(1);

  // The index card, the recent edits and the most viewed card.
  await expect(page.getByTestId("dash-index")).toContainText("คำแปลที่เผยแพร่แล้ว");
  await expect(page.getByTestId("dash-index-READY")).toHaveText(/^[\d,]+$/);
  const recent = page.getByTestId("dash-recent").getByTestId("dash-recent-row").first();
  await expect(recent).toContainText(title);
  await expect(recent).toContainText(`หมวดภาพรวม ${stamp} · ไทย`);
  await expect(recent).toContainText(E2E_ADMIN.name);
  await expect(recent.locator("time")).toHaveText(/เมื่อสักครู่|นาทีที่แล้ว/);
  await expect(page.getByTestId("dash-top")).toBeVisible();

  // AI usage: the worker (AI_PROVIDER=fake) indexes the article, which records a call for today.
  await expect
    .poll(
      async () => {
        await page.reload();
        return page.getByTestId("dash-usage-chart").count();
      },
      { timeout: 30_000 },
    )
    .toBe(1);
  const usage = page.getByTestId("dash-usage");
  await expect(usage.getByTestId("dash-usage-summary")).toContainText("ใน 30 วันล่าสุดเรียกใช้ AI");
  await expect(usage.getByTestId("dash-usage-legend-EMBED_DOCUMENT")).toContainText("ทำดัชนีเอกสาร");
  await usage.getByText("แสดงเป็นตาราง").click();
  await expect(usage.locator("tbody tr")).toHaveCount(30);

  // Users: an ADMIN sees the counts.
  const users = page.getByTestId("dash-users");
  await expect(users).toContainText("เฉพาะ ADMIN");
  await expect(users.getByTestId("dash-users-ADMIN").locator("dd")).toHaveText(/^[1-9][\d,]*$/);
  await expect(users.getByRole("link", { name: "จัดการผู้ใช้" })).toHaveAttribute("href", "/admin/users");

  // "See all" opens the article list with the same filter.
  await needs.getByTestId("dash-needs-pill-noEnglish").click();
  await needs.getByTestId("dash-needs-all").click();
  await expect(page).toHaveURL(/\/admin\/articles\?needs=noEnglish$/);
  await expect(page.getByLabel("ต้องดำเนินการ")).toHaveValue("noEnglish");
  await expect(page.getByRole("row").filter({ hasText: title })).toHaveCount(1);
});

test("a staff member sees the overview without the users card and without the admin-only menu entries", async ({ page, browser }) => {
  await signInAsAdmin(page);
  await lowerStaffAccount(page);

  const context = await browser.newContext();
  const staff = await context.newPage();
  try {
    await signIn(staff, E2E_STAFF);
    await expect(staff.getByRole("heading", { level: 1, name: `สวัสดี ${E2E_STAFF.name}` })).toBeVisible();
    await expect(staff.getByTestId("admin-navbar").getByTestId("admin-role")).toHaveText("STAFF");
    for (const kpi of KPIS) await expect(staff.getByTestId(`dash-kpi-${kpi}-value`), kpi).toBeVisible();
    await expect(staff.getByTestId("dash-needs")).toBeVisible();
    await expect(staff.getByTestId("dash-index")).toBeVisible();
    await expect(staff.getByTestId("dash-recent")).toBeVisible();
    await expect(staff.getByTestId("dash-usage")).toBeVisible();
    await expect(staff.getByTestId("dash-users")).toHaveCount(0);
    await expect(staff.getByText("จัดการผู้ใช้")).toHaveCount(0);

    const nav = staff.getByTestId("admin-sidebar").getByRole("navigation", { name: "เมนูหลังบ้าน" });
    await expect(nav.getByRole("link", { name: "บทความ" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "ผู้ใช้" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "ตั้งค่า" })).toHaveCount(0);
    await expect(nav.getByText("ผู้ดูแลระบบ")).toHaveCount(0);

    // An admin-only page still answers 403, inside the frame.
    const response = await staff.goto("/admin/users");
    expect(response?.status()).toBe(403);
    await expect(staff.getByTestId("admin-only-forbidden")).toBeVisible();
    await expect(staff.getByTestId("admin-sidebar")).toBeVisible();

    // Staff may ask for the failed index jobs again (spec §5: re-indexing is staff work).
    const retry = await staff.request.post("/api/v1/admin/articles/reindex-failed", { headers: { origin: E2E_ENV.APP_URL } });
    expect(retry.status()).toBe(200);
  } finally {
    await context.close();
  }
});
```

- [ ] **Step 2: Write the composition**

`src/features/dashboard/components/dashboard-view.tsx` (the whole file):

```tsx
import Link from "next/link";
import { FolderPlus, PenLine } from "lucide-react";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { longDate, wholeNumber } from "../_internal/format";
import { needRows } from "../_internal/need-rows";
import type { DashboardData } from "../_internal/types";
import { CARD } from "./card";
import { IndexCard } from "./index-card";
import { KpiCards } from "./kpi-cards";
import { NeedsCard } from "./needs-card";
import { RecentCard } from "./recent-card";
import { TopViewedCard } from "./top-viewed-card";
import { UsageCard } from "./usage-card";
import { UsersCard } from "./users-card";

const BTN_OUTLINE = `inline-flex h-10 items-center justify-center gap-2 rounded-[12px] border border-line bg-surface px-4 text-[14.5px] font-semibold text-ink hover:bg-soft ${FOCUS_RING}`;

/** The /admin home (plan 1G): greeting, quick actions, figures, then the cards in the order of the approved design. */
export function DashboardView({ data, locale, userName }: { data: DashboardData; locale: Locale; userName: string }) {
  const t = makeT(locale);
  const now = new Date(data.generatedAt);
  const needs = data.needs.total;
  const drafts = data.translations.aiDrafts;
  const summary =
    needs === 0
      ? t("dash.summary.none")
      : drafts > 0
        ? t("dash.summary.both", { needs: wholeNumber(locale, needs), drafts: wholeNumber(locale, drafts) })
        : t("dash.summary.needs", { needs: wholeNumber(locale, needs) });

  return (
    <div className="flex flex-col gap-6" data-testid="dashboard">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[13.5px] text-ink-muted" data-testid="dash-date">
            {longDate(locale, now)}
          </p>
          <h1 className="text-[28px] font-bold leading-tight text-ink">{t("dash.greeting", { name: userName })}</h1>
          <p className="mt-1 text-ink-2" data-testid="dash-summary">
            {summary}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/categories" className={BTN_OUTLINE}>
            <FolderPlus className="size-4" aria-hidden />
            {t("dash.action.newCategory")}
          </Link>
          <Link href="/admin/articles/new" className={BTN_PRIMARY}>
            <PenLine className="size-4" aria-hidden />
            {t("dash.action.newArticle")}
          </Link>
        </div>
      </div>

      <KpiCards data={data} locale={locale} />
      <NeedsCard rows={needRows(locale, data.needs.items, now)} counts={data.needs.counts} total={data.needs.total} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <IndexCard index={data.index} translations={data.translations} locale={locale} />
          {data.users ? <UsersCard users={data.users} locale={locale} /> : null}
        </div>
        <TopViewedCard items={data.topViewed} locale={locale} />
      </div>
      <RecentCard items={data.recent} locale={locale} now={now} />
      <UsageCard usage={data.usage} locale={locale} />
    </div>
  );
}

/** Shown in place of the numbers when they could not be read. The frame stays, so every other admin page is one click away. */
export function DashboardUnavailable({ locale }: { locale: Locale }) {
  const t = makeT(locale);
  return (
    <section className={`${CARD} flex flex-col items-start gap-3 p-6`} data-testid="dashboard-unavailable">
      <h1 className="text-[24px] font-bold text-ink">{t("dash.unavailable.title")}</h1>
      <p className="text-ink-2">{t("dash.unavailable.body")}</p>
      {/* The page is rendered on every request, so following the link reads the numbers again. */}
      <Link href="/admin" className={BTN_PRIMARY}>
        {t("dash.unavailable.retry")}
      </Link>
    </section>
  );
}
```

Add this line at the end of `src/features/dashboard/server.ts`:

```ts
export { DashboardUnavailable, DashboardView } from "./components/dashboard-view";
```

- [ ] **Step 3: Write the page and remove the old texts**

`src/app/admin/page.tsx` (the whole file, replacing the old one):

```tsx
import { requireStaffPage } from "@/features/auth/server";
import { DashboardUnavailable, DashboardView, getDashboard, type DashboardData } from "@/features/dashboard/server";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { logger } from "@/shared/lib/infra/logger";

/** The numbers, or null when they could not be read: the page then says so instead of failing as a whole. */
async function loadDashboard(includeUsers: boolean): Promise<DashboardData | null> {
  try {
    return await getDashboard({ includeUsers });
  } catch (err) {
    logger.error("dashboard not loaded", { component: "dashboard", err: err instanceof Error ? err.message : String(err) });
    return null;
  }
}

/** The admin home: the overview of content, index, AI usage and, for an ADMIN, users (plan 1G). */
export default async function AdminHomePage() {
  const user = await requireStaffPage("/admin");
  const locale = await getCookieLocale();
  const data = await loadDashboard(user.role === "ADMIN");
  return data ? <DashboardView data={data} locale={locale} userName={user.name} /> : <DashboardUnavailable locale={locale} />;
}
```

`src/shared/lib/i18n/messages/admin.ts`: delete the two old keys (the greeting is `dash.greeting` now):

```diff
-  "admin.welcome": { th: "สวัสดี {name}", en: "Hello, {name}" },
-  "admin.welcomeSub": {
-    th: "จากที่นี่ เจ้าหน้าที่จะจัดการหมวดหมู่ บทความ และผู้ใช้",
-    en: "From here, staff manage categories, articles and users.",
-  },
```

Run: `grep -rn "admin\.welcome" src e2e tests`
Expected: no line.

- [ ] **Step 4: Run the checks**

Run: `npm run check`
Expected: PASS (`tests/access-guards.test.ts` finds `await requireStaffPage(` in the page).

- [ ] **Step 5: Run the E2E suite**

Make sure no db test run is in progress. Run:

```bash
rm -rf .next-e2e && caffeinate -dims npm run test:e2e > "${TMPDIR:-/tmp}/ufaq-1g-e2e.log" 2>&1; tail -40 "${TMPDIR:-/tmp}/ufaq-1g-e2e.log"
```

Expected: every spec passes, +2 tests (`dashboard.spec.ts`). The first test waits for the worker (with `AI_PROVIDER=fake`) to index the new article, which records the AI call the chart then shows.

- [ ] **Step 6: Look at it**

With `npm run dev` on port 3010, compare `/admin` at 1440px and 390px with `desktop.png` and `mobile.png`, in light and in dark, in Thai and in English. Check by hand what the tests do not: the chart's colours can be told apart, the legend matches them, the cards do not overflow at 390px, and with the keyboard alone you can reach the skip link, the pills, every row link and the retry button, each with a visible focus ring. Stop the dev server afterwards (only the one on 3010).

- [ ] **Step 7: Commit**

```bash
git add src/features/dashboard src/app/admin/page.tsx src/shared/lib/i18n/messages/admin.ts e2e/dashboard.spec.ts
git commit -m "feat(1G): admin home: overview of content, needs, index, recent edits, AI usage and users

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Documentation and the full verification

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/HANDOFF.md`

**Interfaces:**
- Consumes: everything above. Produces: no code.

- [ ] **Step 1: README**

In `README.md`, add this section directly above the heading `## Users and settings`:

```markdown
## Admin home and frame

Every `/admin` page sits in one frame: a floating top bar (theme, language, who is signed in, sign-out) and a side
menu. Below 1024px the menu opens from the menu button as a dialog. The language button shows the code of the other
language ("EN" / "TH"), here and in the Portal; screen readers hear the full name. "ผู้ใช้" and "ตั้งค่า" show for an admin only. The
number beside "บทความ" counts AI translation drafts that no person has saved yet.

`/admin` is the overview. Every number is read from the database when the page loads; nothing is cached.

- **Figures:** articles (published means the Thai text is published), published translations per language, drafts,
  AI drafts, categories, total views.
- **ต้องดำเนินการ:** three groups, counted per article: Thai published with no English text, AI drafts waiting for a
  save, a published text whose index failed. The headline counts an article once even when it is in two groups.
  "ดูทั้งหมด" opens `/admin/articles?needs=any|noEnglish|aiDraft|indexFailed`; the same `needs`
  parameter works on `GET /api/v1/admin/articles`.
- **ดัชนีค้นหา:** published translations by index state. "ทำดัชนีที่ล้มเหลวใหม่" calls
  `POST /api/v1/admin/articles/reindex-failed` (staff and admins; at most 500 translations per call).
- **การใช้ AI 30 วันล่าสุด:** calls per day by feature, from the `ai_usage` table. A day is a Bangkok day (the database
  session is UTC). Embedding calls report no tokens, so token totals are translation only.
- **ผู้ใช้:** counts per role and closed accounts, for an admin only. No name or email is shown.

The chart is plain SVG; the project has no chart package. If the numbers cannot be read, the page says so and the
rest of the admin area keeps working.
```

- [ ] **Step 2: HANDOFF**

In `docs/superpowers/HANDOFF.md`:

1. In the table "Document | Path", add `…-1g-admin-dashboard.md` to the row "Plans, done and merged" (after `…-1f-users-settings.md`), and add this row under it:

```markdown
| Admin dashboard design (approved 2026-12-10) | `docs/superpowers/design/1g-admin-dashboard/README.md` and its PNGs |
```

2. In the table of "Where things stand", add this row directly above the row of **Spec 2**:

```markdown
| 1G admin dashboard and frame (an addition after spec 1, not in the spec): `/admin` overview from real tables, floating top bar and side menu on every admin page, `needs` filter in the article list, `POST /api/v1/admin/articles/reindex-failed` | done on `feat/1G-admin-dashboard` (write "merged" after the merge) |
```

3. Replace the sentence that starts "All six steps of spec §13 are done. Tests on `main`:" with the same sentence carrying the counts you see in Step 3 below (unit, db, E2E).

4. Add this section directly above `## Still needed from the user`:

```markdown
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
```

- [ ] **Step 3: The full verification**

Run each on its own, never two at once:

```bash
npm run check
```
Expected: PASS.

```bash
caffeinate -dims npm run test:db
```
Expected: PASS (+16 db tests against the count before this plan: 10 dashboard, 3 re-index, 3 needs).

```bash
rm -rf .next-e2e && caffeinate -dims npm run test:e2e > "${TMPDIR:-/tmp}/ufaq-1g-e2e.log" 2>&1; tail -40 "${TMPDIR:-/tmp}/ufaq-1g-e2e.log"
```
Expected: PASS (+6 E2E tests: 4 frame, 2 dashboard).

```bash
grep -rn "<footer" src; git status --short
```
Expected: no `<footer`. `git status --short` lists exactly ` M README.md` and ` M docs/superpowers/HANDOFF.md`, and nothing untracked: the plan and `docs/superpowers/design/1g-admin-dashboard/` were committed by the controller before Task 1. Two exceptions: ` M AGENTS.md` if `next dev` rewrote its block (add it to the commit of Step 4), and if the plan or the design folder does show as untracked or changed, stop and tell the controller instead of committing it.

Write the three counts into HANDOFF (Step 2, item 3).

- [ ] **Step 4: Commit**

```bash
git add README.md docs/superpowers/HANDOFF.md   # plus AGENTS.md only if `git status` listed it
git commit -m "docs(1G): README section for the admin home and frame; handoff notes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Spec coverage

The dashboard is not in the spec; this table maps what the user asked for, and the spec sections the work must respect, to tasks.

| Requirement | Where |
|---|---|
| Dashboard data from real tables, server-only, efficient aggregates | Task 2 (`getDashboard`: eight parallel aggregate queries; decisions 1, 2) |
| Feature boundaries justified | Decision 1; Global Constraints; `tests/worker-imports.test.ts` run in Task 3 |
| Bangkok day boundary chosen on purpose (UTC sessions) | Decision 4; Task 1 (`time.ts` + tests); Task 2 (db test across Bangkok midnight) |
| "ทำดัชนีที่ล้มเหลวใหม่": new admin API with `assertSameOrigin`, `requireRole`, `handleApiError`, access guards | Task 3 (no body, so no zod: decision 7); button in Task 8 |
| Frame: floating top bar and side menu on every `/admin` page | Task 6; E2E over six admin pages |
| Active state from the pathname; ADMIN-only entries | Task 5 (`isCurrentNav`, `navGroupsFor` + tests); Task 6 E2E; Task 9 E2E (STAFF) |
| AI-draft badge | Task 2 (`countAiDrafts`), Task 5 (`badgeText`), Task 6 (layout, menu) |
| Mobile menu: open, close, focus, Escape, aria | Task 6 (`<dialog>` + `showModal()`), E2E at 390×844 |
| Sticky top bar and sidebar | Task 6 (E2E checks the bar after scrolling) |
| `forbidden.tsx` and the login redirect keep working | Task 6 (layout unchanged in its rule; `e2e/auth.spec.ts`), decision 12, Task 9 (403 for STAFF on `/admin/users`) |
| Theme button: decision recorded | Decision 11; Task 5 (`ThemeToggle`), Task 6 E2E |
| Language button "TH" / "EN" with the full name for screen readers (user, 2026-12-10) | Decision 11; Task 5 (`LanguageSwitcher`); E2E in Task 6 (`admin-frame.spec.ts`, `auth.spec.ts`) |
| Home and "ดูทั้งหมด" agree: per article, total deduplicated | Decision 3; Task 2 (db test), Task 4 (`article-needs.db.test.ts`) |
| Departures from the design listed with reasons | Decision 16 |
| Dashboard page: Thai and English texts | Task 1 (`dash.*`), Task 6 E2E (language switch) |
| Relative times and Thai Buddhist dates | Task 1 (`format.ts` + tests), Task 9 E2E (`dash-date`) |
| Stacked bar chart in plain SVG; statement on packages | Header (Tech Stack), Global Constraints, Task 1 (`usage-chart.ts`), Task 7 |
| Empty states | Tasks 7 and 8 (each card), Task 2 (db test on an empty database) |
| Loading and error behaviour | Decision 12; Task 9 (`DashboardUnavailable`) |
| Accessibility: landmarks, headings, chart alternative, contrast | Decision 14; Tasks 6 to 9; contrast tests in Tasks 6 and 7 |
| No `<footer>`; no secrets or emails in logs or on the page | Global Constraints; decisions 8, 9; Task 6 E2E; Task 10 Step 3 |
| Tests: unit, db, E2E (frame on several pages, STAFF and ADMIN, ADMIN-only parts hidden, mobile menu) | Tasks 1 to 9; E2E rules in Global Constraints |
| README and HANDOFF | Task 10 |
| Spec §5 (permissions) | Users card and users query ADMIN only (Tasks 2, 9); re-index for STAFF (Task 3) |
| Spec §9 (admin paths) | `/admin` stays the home; no path is added or moved except the `needs` query |
| Spec §10 (API rules, logs) | Task 3; logger calls carry a component and an error message only |
| Spec §11 (tests) | every task |
| Spec §14 (environment) | nothing added |

## After this plan

- The controller reviews the branch `feat/1G-admin-dashboard` and merges it. No question is open: the user answered all seven on 2026-12-10 (decision 17).
- Next, as before this plan: brainstorm spec 2 (questions, attachments) with the user. A "questions waiting" card and a menu entry with its own badge fit the structures of this plan (`ADMIN_NAV_GROUPS`, `DashboardData`).
- Not done here, on purpose: view history per day, a cache for the numbers, estimated embedding tokens, exporting the numbers.
