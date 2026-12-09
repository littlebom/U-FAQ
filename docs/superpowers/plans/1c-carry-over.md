# Carry-over from plan 1B into plan 1C

Source: the whole-branch review of plan 1B (merged into main as dce792e) and its per-task reviews. Each item below was triaged "later 1C". Plan 1C must cover every item, or say in its "Decisions" section why it moves on.

## Binding

1. **Every `/admin` page that reads or changes data must call the access check itself.** In Next 16, a layout and its page render in parallel, and layouts do not re-run on soft navigation between pages. So the check in `src/app/admin/layout.tsx` hides the UI but never protects page data. Add one shared guard used at the top of every admin page (for example `requireStaffPage()`, which redirects anonymous visitors to the login page and shows "no access" to USER), in addition to `requireRole(STAFF_ROLES, request.headers)` in every `/api/v1/admin/*` route handler.
2. **An E2E test for the staff path.** Today only the anonymous path (redirect) and the USER path (no access) are tested. Add one: globalSetup runs `createAdmin` (or `npm run admin:create`) against `ufaq_test`, the test signs in with the password, and it reaches the admin pages and manages a category and an article.

## Should do

3. Add indexes on `articles.created_by_id` and `article_translations.updated_by_id`. They are foreign keys with ON DELETE SET NULL, so deleting a user scans those tables. Author filters in the admin lists also arrive in 1C.
4. Add a test that the HNSW index `article_chunks_embedding_hnsw` survives migrations (a `pg_indexes` check in a db test). It can wait for plan 1D if 1C adds no migration, but say so.
5. Add a shared helper that reads JSON request bodies for API routes. Today `request.json()` on a malformed body throws a SyntaxError, which becomes a 500. It should answer 400 or 422 through `handleApiError`.
6. Admin navigation: give the `<nav>` in AdminHeader an `aria-label`, and give its links and buttons visible focus styles (`focus-visible:` outline, like LanguageSwitcher). The admin shell gets real navigation in 1C (categories, articles).
7. Login page polish:
   - Remove `?error=` from the URL once the user retries.
   - Switching language keeps a locale-prefixed `callbackURL` (`/th/account` stays Thai). Swap its locale too.
8. Wrap `getCurrentUser` in React `cache()`. The admin layout and page each call it, which costs two session lookups per request.
9. The "no access" admin view answers HTTP 200. Return 403 if Next 16 allows that from a layout; otherwise record that it cannot.

## Facts and lessons from 1B that the plan must respect

- The synced Liyon CSS styles every bare `footer` element as the site footer (dark background, 72px top margin). Never use `<footer>` inside cards. Before using a bare element, check `src/shared/styles/liyon/*.css` for bare-tag selectors.
- ESLint `@next/next/no-html-link-for-pages` rejected a plain `<a href="/admin">` in one place. Use `next/link` where lint requires it.
- Port 3000 belongs to another project. Port 3010 runs this project's preview dev server, and `.env` has `APP_URL=http://localhost:3010`.
  - Manual curl checks go to 3010, with `-H 'origin: http://localhost:3010'` on POST, PATCH and DELETE.
  - Next 16 refuses a second `next dev` in the same folder unless its distDir differs. The lock is `<distDir>/lock`.
  - `next build` must use `NEXT_DIST_DIR=.next-e2e` (or another distDir) so it doesn't overwrite the running dev server's `.next`.
- Dev admin account: `admin@example.com`, name "Dev Admin", password `dev-admin-password-123` (dev DB only).
- `npm run test:db -- <file>` still runs every db test file, because vitest ORs filters.
  - `test:db` and `test:e2e` share the `ufaq_test` database. Never run them at the same time.
  - After a schema change, run `npx prisma generate`, because `migrate deploy` does not regenerate the client.
- Feature boundaries:
  - `src/shared` never imports `src/features`.
  - Other code imports a feature only through `index.ts` (client-safe), `server.ts` (server-only) or a small public module such as `features/auth/env.ts`.
- Auth facts:
  - `requireRole(roles, requestHeaders?)`, `getCurrentUser(requestHeaders?)`, `STAFF_ROLES`, `authorize` and `CurrentUser` come from `@/features/auth/server`.
  - Mutating APIs call `assertSameOrigin(request, process.env.APP_URL ?? "")` from `@/shared/lib/http/origin` first.
  - Errors go through `errors.*` / `handleApiError`; responses through `ok`, `okEmpty`, `okList` and `fail`.
- Current test counts on main: 110 unit tests, 37 db tests, 3 E2E tests (Playwright on the installed Chrome via `channel: "chrome"`, port 3011, `NEXT_DIST_DIR=.next-e2e`). Never download a browser.
- `vi.mock` factories that reference top-level variables need `vi.hoisted`.
