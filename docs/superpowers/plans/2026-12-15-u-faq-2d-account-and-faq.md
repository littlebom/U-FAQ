# U-FAQ 2D: My Questions and Convert to FAQ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in person sees their questions under "คำถามของฉัน" (older questions asked with the same address are bound to the account), staff turn an answered question into a draft FAQ article, and the admin home shows the desk's numbers. This closes spec 2.

**Architecture:** `src/features/questions` gains `account.service.ts` (claim, list, read, download for the owner), `convert.service.ts` (the source of a new article and its creation with the `CONVERTED` event in one transaction), one shared Portal view of a question for the link page and the account page, and an overview card. The articles feature stays unaware of questions: `createArticle` gets a server-only option, and `ArticleForm` gets a generic `seed` prop.

**Tech Stack:** Next.js 16.4.6, Prisma 7.10.1, PostgreSQL 17, zod 4, Vitest, Playwright. No new dependency, no migration.

**Spec:** `docs/superpowers/specs/2026-12-14-u-faq-2-questions-design.md` (§2 the convert row, §6 "การส่ง" first row, §7, §8 "หน้าภาพรวม" and "แปลงเป็น FAQ", §9 the account download, §11 account deletion, §13 E2E, §14 step 2D). Earlier plans: `docs/superpowers/plans/2026-12-14-u-faq-2b-asking.md`, `docs/superpowers/plans/2026-12-15-u-faq-2c-question-desk.md`.

## Global Constraints

- Before writing code that touches Next.js APIs, read the relevant guide in `node_modules/next/dist/docs/`. Next 16: `params` and `searchParams` are promises.
- Write the failing test first, see it fail, then write the code.
- Feature boundaries: `src/shared` never imports `src/features`. Other code imports a feature only through `index.ts` (client-safe), `server.ts` (server-only), `worker.ts`, or a small public module. `src/features/articles` imports no other feature, and that stays so. The auth feature imports from questions only `@/features/questions/cleanup` (static) and `@/features/questions/staff-exit` (dynamic).
- Type scale: only `text-display/title/section/card/reading/body/note/tag/field`. No `<footer>` element. Every UI string is a message key with `th` and `en`; keys are globally unique.
- Mutating API routes: `assertSameOrigin(request, process.env.APP_URL ?? "")` first, then the session check, then zod, then the service.
- **An asker sees a question only through `getAskerQuestion`**: no staff name, no review note, no draft, no closing note they were not sent. A question that is not the caller's answers 404, the same as one that does not exist.
- **`transition()` is the one state rule**; a status change is a guarded `updateMany` with its `QuestionEvent` in the same transaction; emails after the commit.
- `canSeeQuestion` stays the one desk visibility rule; `canConvert` (new, same file) is the one convert rule.
- `answerHtml` passes `sanitizeHtml` before it is stored, shown, emailed or copied into an article. Nothing of the asker (body, name, address, attachments) is ever copied into an article.
- Never log emails, names, question text, answers or question links; a log line may carry ids.
- Database safety: never `prisma migrate reset`, never `prisma migrate dev`. No Docker. Ports: never use or stop 3000 or 3010; E2E on 3011.
- `next build` only with `NEXT_DIST_DIR=.next-e2e`. E2E: `rm -rf .next-e2e; caffeinate -dims npx playwright test > <log outside the worktree> 2>&1`. Never run `test:db` and E2E together. Never download a browser.
- Never commit `.superpowers/`, `.claude/`, `.env`, `.local-services/` or `.next-e2e/`. Never print `.env`.
- Checks: `npx tsc --noEmit`, `npx eslint src e2e tests`, `npx vitest run`, `npm run test:db`.
- Every commit message ends with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Work on branch `feat/2d-account-and-faq`, cut from `main`.

## Decisions

1. **Claiming needs a proven address.** `claimQuestions` binds questions only when the account's `emailVerified` is true (a magic link or Microsoft sign-in proves it; accounts an ADMIN creates are stored verified, which is the ADMIN's own statement about that address).
2. **Overruled by the final review: a claim binds and does not confirm; the owner presses the confirm button on their question page (spec §7 as amended).** Originally: **A claim confirms.** A claimed `PENDING_VERIFY` question becomes `OPEN` through `transition("verify")` with a `VERIFIED` event, and the desk and the asker are told as after a click on the link.
3. **Where a signed-in asker lands and what their emails link to.** After asking while signed in, the form goes to `/[locale]/account/questions/<id>`, and the API answers `{ status: "OPEN", id }` (no signed link). `question-received` links to that account page when the question is bound to an account at that moment (asked signed in, or just claimed). `question-answered` and `question-closed` keep the signed tracking link (spec §10 "ลิงก์ติดตาม"; spec §7: the link keeps working for a bound question).
4. **Deleting an account deletes every question of that proven address**: the bound ones, and the unbound ones whose `askerEmail` equals the account's address when `emailVerified` is true (the person may never have opened "คำถามของฉัน"). Articles made from them stay, with `sourceQuestionId` null (the relation is `SetNull`).
5. **Who may convert** (spec §2): a SUPERVISOR or ADMIN any `ANSWERED` question; a STAFF member only one whose `answeredById` is them. Anyone else who can see the question gets 403; a question they cannot see is 404; a question that is not `ANSWERED` is 409 `QUESTION_CONFLICT`; a question that already has an article is 409 `ALREADY_CONVERTED`.
6. **One article per question without a migration.** The article is created by `createArticle` with a server-only option; inside the same transaction the questions feature locks the question row (`SELECT … FOR UPDATE`), checks it is still `ANSWERED`, checks that exactly one article points at it (the new one), and writes the `CONVERTED` event. A second conversion at the same moment waits on the lock, sees two, and rolls back.
7. **The article is always a draft**: the convert route forces `th.status` and `en.status` to `DRAFT` whatever the form sends, and type `FAQ` is only the form's default (staff may change it).
8. **`sourceQuestionId` can only be set by the convert route.** `createArticleInput` (the generic article API) does not gain the field.
9. **The overview card is drawn by the questions feature** and passed into `DashboardView` as a slot; the dashboard feature does not import questions.
10. **Not in this plan:** an orphan sweep of `UPLOAD_DIR`; making the per-client limits a setting (README documents the constants); a `seen` token on save draft and submit.
11. **Carry-over from 2C fixed here:** typing while one's own save is in flight no longer makes the editor "behind".

## File Structure

| File | Responsibility |
|---|---|
| `src/features/questions/_internal/account.service.ts` | `claimQuestions`, `listMyQuestions`, `getMyQuestion`, `openMyAttachment` |
| `src/features/questions/_internal/convert.service.ts` | `getConvertSource`, `convertQuestion` |
| `src/features/questions/_internal/visibility.ts` | + `canConvert` |
| `src/features/questions/_internal/desk.service.ts` | + `article`, `can.convert` on `DeskQuestion`; `getDeskCounts` |
| `src/features/questions/components/portal/asker-question-view.tsx` | the one view of a question for its asker |
| `src/features/questions/components/portal/my-questions-list.tsx` | the list of "คำถามของฉัน" |
| `src/features/questions/components/admin/desk-overview-card.tsx` | the card on the admin home |
| `src/app/[locale]/account/questions/page.tsx`, `[id]/page.tsx` | the two account pages |
| `src/app/api/v1/account/questions/[id]/attachments/[attachmentId]/route.ts` | the owner's download |
| `src/app/api/v1/admin/questions/[id]/convert/route.ts` | create the draft article |
| `src/features/articles/_internal/article.service.ts` | `createArticle(userId, input, options?)` |
| `src/features/articles/components/admin/article-form.tsx` | `seed` prop |

---

### Task 1: The asker's account: claim, list, read, download, delete

**Files:**
- Create: `src/features/questions/_internal/account.service.ts`, `tests/db/questions-account.db.test.ts`
- Modify: `src/features/questions/_internal/ask.service.ts`, `notify.ts`, `cleanup.ts`, `src/features/questions/server.ts`, `src/app/api/v1/public/questions/route.ts`, `tests/db/questions-api.db.test.ts` and any test that reads `ref` from a signed-in ask

**Interfaces:**
- Consumes: `transition`, `getAskerQuestion`, `openAttachment`, `notifyQuestionOpen`, `refOfQuestion`, `askerUrl`, `deleteQuestions`.
- Produces, from `@/features/questions/server`:

```ts
export interface MyQuestionRow { id: string; number: number; title: string; locale: "th" | "en"; status: AskerStatus; createdAt: string; answeredAt: string | null }
export const MY_QUESTIONS_PAGE_SIZE = 20;
claimQuestions(user: { id: string }): Promise<{ bound: number; verified: number }>      // never throws for "nothing to do"
listMyQuestions(userId: string, page: number): Promise<{ data: MyQuestionRow[]; meta: { page: number; perPage: number; total: number; totalPages: number } }>
getMyQuestion(userId: string, id: string): Promise<AskerQuestion | null>               // null: not theirs, no such id, malformed id
openMyAttachment(userId: string, questionId: string, attachmentId: string): Promise<{ fileName; mimeType; size; stream } | null>
accountQuestionUrl(locale: Locale, id: string): string                                 // `${APP_URL}/${locale}/account/questions/${id}`
```
- Changes: `createQuestion` still returns `{ id, ref, status }`; `notifyQuestionOpen(question, url)` now takes the asker's URL (a string), not a `ref`; `deleteQuestionsOfUser(userId)` also deletes unbound questions of a verified address (Decision 4).

- [ ] **Step 1: Failing db tests** (`tests/db/questions-account.db.test.ts`; mock the email queue as `tests/db/questions-desk.db.test.ts` does, keeping `setEmailOutcomeHandler`). One `it` per line:

**claim**
1. binds every question whose `askerEmail` equals the account's address (stored lowercase; the account address in mixed case still matches) and whose `userId` is null; leaves questions of other addresses and questions already bound to another account untouched; answers `{ bound, verified }`.
2. a claimed `PENDING_VERIFY` question becomes `OPEN` with `verifiedAt` set and a `VERIFIED` event (actor null); the desk gets `question-new`; the asker gets `question-received` whose `url` is the account page `${APP_URL}/<question locale>/account/questions/<id>`.
3. a claimed question in any other status keeps its status; no event, no email.
4. calling it again changes nothing and sends nothing (`{ bound: 0, verified: 0 }`).
5. an account whose `emailVerified` is false claims nothing.
6. a `PENDING_VERIFY` question that was closed by a supervisor (status `CLOSED`) is bound but not reopened.
7. two claims at the same moment (`Promise.all`): one `VERIFIED` event and one pair of emails per question.

**list and read**
8. `listMyQuestions`: only the account's questions, newest first, 20 a page, `status` as the asker's four values (an `IN_REVIEW` question reads `RECEIVED`), `meta.totalPages` at least 1.
9. `getMyQuestion`: the owner gets the `AskerQuestion` (no answer while `IN_REVIEW`, the answer once `ANSWERED`); another account, an unknown id and a malformed id get null.
10. `openMyAttachment`: the owner gets the file; another account gets null; an attachment of another question gets null.

**asking while signed in**
11. `createQuestion` with an account: the `question-received` email's `url` is the account page, not a signed link.
12. the API `POST /api/v1/public/questions` for a signed-in caller answers 201 `{ status: "OPEN", id }` and no `ref`; for an anonymous caller still `{ status: "PENDING_VERIFY" }` only. Update the existing 2B assertions that read `ref`.

**deletion**
13. `deleteQuestionsOfUser`: deletes the bound questions with their files and events, and the unbound questions of the same address when the account is verified; leaves unbound questions of that address when the account is not verified; leaves other people's questions.
14. through the real account deletion flow (as `tests/db/account-api.db.test.ts` drives it): a USER with one bound and one unbound question of their address has neither afterwards; an article whose `sourceQuestionId` pointed at one of them still exists with `sourceQuestionId` null.

Run → FAIL.

- [ ] **Step 2: `account.service.ts`**

```ts
import "server-only";
// prisma, logger; transition; askerStatus + AskerQuestion + AskerStatus from ./asker-view; getAskerQuestion, openAttachment from ./ask.service;
// notifyQuestionOpen, accountQuestionUrl from ./notify; asLocale.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MY_QUESTIONS_PAGE_SIZE = 20;
```

- `claimQuestions(user)`: read the account (`email`, `emailVerified`); not found or not verified → `{ bound: 0, verified: 0 }`. `const address = email.toLowerCase()`.
  1. `bound = (await prisma.question.updateMany({ where: { userId: null, askerEmail: address }, data: { userId: user.id } })).count`.
  2. `pending = findMany({ where: { userId: user.id, status: "PENDING_VERIFY" }, select: { id, number, title, locale, askerEmail, status, assignedToId } })`. For each: `transition(row, "verify", null, { answerReview: false })` must be ok; then one transaction: `updateMany({ where: { id, status: "PENDING_VERIFY" }, data: { status: "OPEN", verifiedAt: new Date() } })`, and when `count === 1` the `VERIFIED` event. Only for the rows that changed: `await notifyQuestionOpen(row, accountQuestionUrl(row.locale, row.id))`.
  3. One `logger.info("questions claimed", { component: "questions", userId, bound, verified })` when either number is above zero.
- `listMyQuestions(userId, page)`: `where: { userId }`, `orderBy: [{ createdAt: "desc" }, { id: "desc" }]`, skip/take, `count` in parallel; map with `askerStatus`; `answeredAt` only when `ANSWERED`.
- `getMyQuestion(userId, id)`: malformed id → null; `findFirst({ where: { id, userId }, select: { id: true } })`; none → null; else `getAskerQuestion(id)`.
- `openMyAttachment(userId, questionId, attachmentId)`: both ids well formed, the question is the user's, then `openAttachment(questionId, attachmentId)`.

`notify.ts`: add `export const accountQuestionUrl = (locale: Locale, id: string) => `${appUrl()}/${locale}/account/questions/${id}``; `notifyQuestionOpen(question, url: string)` uses `url` directly. Callers: `createQuestion` passes `accountQuestionUrl(input.locale, question.id)` for an account and nothing changes for the anonymous path (it does not call it); `verifyQuestion` passes `askerUrl(question.locale, refOfQuestion(id))`.

`cleanup.ts` `deleteQuestionsOfUser(userId)`: read the account (`email`, `emailVerified`); `where: { OR: [{ userId }, ...(verified ? [{ userId: null, askerEmail: email.toLowerCase() }] : [])] }`. `cleanup.ts` still imports shared code only.

Route `POST /api/v1/public/questions`: `return ok(made.status === "OPEN" ? { status: made.status, id: made.id } : { status: made.status }, { status: 201 })`.

Exports in `server.ts`: the five functions, `MY_QUESTIONS_PAGE_SIZE`, `type MyQuestionRow`.

Run: `npx tsc --noEmit && npm run test:db` → green (the ask form still reads `ref` and is fixed in Task 2; tsc does not see it because the JSON is cast: leave a note in the report).

- [ ] **Step 3: Commit**

```bash
npx eslint src tests && npx vitest run
git add src tests
git commit -m "feat(2D): the asker's account: older questions are claimed and confirmed, list, read and download for the owner; deletion takes every question of a proven address

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The "คำถามของฉัน" pages

**Files:**
- Create: `src/features/questions/components/portal/asker-question-view.tsx`, `my-questions-list.tsx`, `src/app/[locale]/account/questions/page.tsx`, `src/app/[locale]/account/questions/[id]/page.tsx`, `src/app/api/v1/account/questions/[id]/attachments/[attachmentId]/route.ts`
- Modify: `src/app/[locale]/questions/[ref]/page.tsx` (uses the shared view), `src/features/questions/components/portal/ask-form.tsx`, `src/features/questions/server.ts` (exports the two server components), `src/features/auth/components/account-panel.tsx`, `src/shared/lib/i18n/messages/questions.ts`, `account.ts`, `tests/db/questions-account.db.test.ts` (the route), the portal key test of plan 2B

**Interfaces:**
- Consumes: Task 1.
- Produces: `AskerQuestionView({ question, locale, attachmentHref, verify? })` and `MyQuestionsList({ rows, locale })`, server components exported from `@/features/questions/server` (as `AskEntry` is).

- [ ] **Step 1: The shared view**

Move the markup of `src/app/[locale]/questions/[ref]/page.tsx` between `<div … data-testid="qtrack">` and its end into `AskerQuestionView`, unchanged (same classes, same `data-testid`s, same message keys), with:

```ts
interface Props {
  question: AskerQuestion;
  locale: Locale;
  /** the download URL of one attachment: the link page and the account page have different routes */
  attachmentHref: (attachmentId: string) => string;
  /** shown under a PENDING_VERIFY question: the link page passes its confirm button; the account page passes nothing */
  verify?: React.ReactNode;
}
```

The link page keeps its guard, limit, 404 and metadata and renders `<AskerQuestionView question={question} locale={locale} attachmentHref={(id) => `/api/v1/public/questions/${encodeURIComponent(decoded)}/attachments/${encodeURIComponent(id)}`} verify={<VerifyButton questionRef={decoded} />} />`. The E2E of plans 2B and 2C must pass unchanged. The component has no `"use client"`: a function prop from a server page to a server component is fine.

- [ ] **Step 2: Messages**

`questions.ts` (keys `myq.*`):

```ts
  "myq.title": { th: "คำถามของฉัน", en: "My questions" },
  "myq.sub": { th: "คำถามที่คุณส่งถึงเจ้าหน้าที่ด้วยบัญชีนี้ หรือด้วยอีเมลของบัญชีนี้", en: "Questions you sent to our staff with this account, or with this account's email address." },
  "myq.empty": { th: "คุณยังไม่เคยส่งคำถาม", en: "You have not sent a question yet." },
  "myq.ask": { th: "ถามเจ้าหน้าที่", en: "Ask our staff" },
  "myq.col.number": { th: "เลขอ้างอิง", en: "Ref." },
  "myq.col.title": { th: "หัวข้อ", en: "Subject" },
  "myq.col.status": { th: "สถานะ", en: "Status" },
  "myq.col.asked": { th: "ส่งเมื่อ", en: "Sent" },
  "myq.back": { th: "กลับไปคำถามของฉัน", en: "Back to my questions" },
  "myq.backAccount": { th: "กลับไปหน้าบัญชี", en: "Back to my account" },
  "myq.pager.label": { th: "หน้าของรายการคำถามของฉัน", en: "Pages of my questions" },
  "myq.pager.prev": { th: "ก่อนหน้า", en: "Previous" },
  "myq.pager.next": { th: "ถัดไป", en: "Next" },
  "myq.pager.at": { th: "หน้า {page} จาก {total}", en: "Page {page} of {total}" },
```

`account.ts`: `"account.questions.title": { th: "คำถามของฉัน", en: "My questions" }`, `"account.questions.body": { th: "ดูคำถามที่คุณส่งถึงเจ้าหน้าที่และคำตอบ", en: "See the questions you sent to our staff, and the answers." }`, `"account.questions.open": { th: "เปิดคำถามของฉัน", en: "Open my questions" }`. In the delete-account confirmation text of `account.ts`, add that the questions sent with this account or its address are deleted too (read the existing key and extend its sentence in both languages; if a test pins the text, update it).

- [ ] **Step 3: The pages**

`src/app/[locale]/account/questions/page.tsx` (`export const dynamic = "force-dynamic"`; metadata: title `myq.title | site`, `robots: { index: false, follow: false }`):
1. `isLocale` or `notFound()`; `getCurrentUser()`; none → `redirect(`/${locale}/login?callbackURL=${encodeURIComponent(`/${locale}/account/questions`)}`)`.
2. `await claimQuestions(user)` inside try/catch: a failure is logged (`logger.error("questions not claimed", { component: "questions", userId, err: name })`) and the list is still shown.
3. `page` from `searchParams` (`z.coerce.number().int().min(1).max(10_000).catch(1)`), `listMyQuestions(user.id, page)`.
4. `PortalHeader`, `<main className="page pb-16">`, `page-head` with `<h1>` `myq.title` and the sub text, a link back to the account page, then `MyQuestionsList` or the empty state with a link to `/${locale}/ask` shown only when `getQuestionSettings().questionMode !== "CLOSED"`; the pager when `totalPages > 1`; `PortalFooter` as the link page does.

`MyQuestionsList`: a `dt-wrap` / `dt` table: `#number`, the title as a link to `/${locale}/account/questions/${id}` (`lang={row.locale}`, `[overflow-wrap:anywhere]`, `data-testid="myq-row-<number>"`), the status chip (the same `TONE` map and `qtrack.status.*` keys as the view: export the map from the view's module), the date (`Asia/Bangkok`, locale's format).

`src/app/[locale]/account/questions/[id]/page.tsx`: same guard (callback to this page); `getMyQuestion(user.id, id)` → null → `notFound()`; metadata as the link page (never the question's title; `noindex`; `referrer: "no-referrer"`); renders `PortalHeader`, the heading `qtrack.title`, a back link `myq.back`, `<AskerQuestionView … attachmentHref={(fileId) => `/api/v1/account/questions/${id}/attachments/${fileId}`} />` with no `verify`, `PortalFooter`. No rate limit here: the caller is signed in.

Route `GET /api/v1/account/questions/[id]/attachments/[attachmentId]`: `const user = await requireRole([], request.headers)` (any signed-in account, 401 otherwise: the same call `src/app/api/v1/account/route.ts` makes); `openMyAttachment` → null → `errors.notFound()`; `fileDownloadResponse(file)`.

- [ ] **Step 4: The ask form and the account panel**

`ask-form.tsx`: the success branch reads `data.id`: `if (json.data?.status === "OPEN" && json.data.id) window.location.assign(`/${locale}/account/questions/${json.data.id}`)`; remove the `ref` branch and its type.

`account-panel.tsx`: a card above the danger zone, in the panel's existing card style: heading `account.questions.title`, text `account.questions.body`, a link `account.questions.open` to `/${locale}/account/questions` (`data-testid="account-questions"`). The auth feature imports nothing from questions for this.

- [ ] **Step 5: Tests**

- db (append to `tests/db/questions-account.db.test.ts`): the account attachment route answers 401 anonymous, 404 for another account's question, and for the owner the file with `Content-Disposition: attachment…` and `nosniff`.
- unit: extend plan 2B's portal key test so that every `myq.*` and `account.questions.*` key used in the new files exists.

Run: `npx tsc --noEmit && npx eslint src tests && npx vitest run && npm run test:db` → green.

- [ ] **Step 6: Commit**

```bash
git add src tests
git commit -m "feat(2D): the My questions pages, the owner's attachment download, one view of a question for its asker

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Convert an answered question into a draft FAQ

**Files:**
- Create: `src/features/questions/_internal/convert.service.ts`, `src/app/api/v1/admin/questions/[id]/convert/route.ts`, `tests/db/questions-convert.db.test.ts`
- Modify: `src/features/questions/_internal/visibility.ts` (+ test), `desk.types.ts`, `desk.service.ts`, `src/features/questions/server.ts`, `src/features/articles/_internal/article.service.ts`, `src/features/articles/components/admin/article-form.tsx`, `src/features/articles/_internal/form-state.ts` (+ test), `src/app/admin/articles/new/page.tsx`, `src/features/questions/components/admin/question-desk.tsx`, `desk-api.ts`, messages `questions.ts` and `content.ts`

**Interfaces:**
- Produces:

```ts
// visibility.ts
canConvert(user: { id: string; role: Role }, question: { status: QuestionStatus; answeredById: string | null }): boolean
// convert.service.ts (from @/features/questions/server)
export interface ConvertSource { questionId: string; number: number; title: string; categoryId: string | null; answerHtml: string }
getConvertSource(user: CurrentUser, id: string): Promise<ConvertSource>     // 404 / 403 / 409 QUESTION_CONFLICT / 409 ALREADY_CONVERTED
convertQuestion(user: CurrentUser, id: string, input: CreateArticleInput): Promise<SavedArticle>
// desk.types.ts: DeskQuestion gains
article: { id: string } | null;
can: { …; convert: boolean };
// articles: createArticle(userId, input, options?: { sourceQuestionId?: string; within?: (tx: Prisma.TransactionClient, articleId: string) => Promise<void> })
// ArticleForm gains
seed?: { title: string; content: string; categoryId: string | null; createPath: string; noticeKey: string }
```

- [ ] **Step 1: Failing tests**

`visibility.test.ts`: `canConvert`: SUPERVISOR and ADMIN on any `ANSWERED` question (also one whose `answeredById` is null); STAFF only when `answeredById` is them; nobody on a status other than `ANSWERED`; a USER never.

`tests/db/questions-convert.db.test.ts` (email queue mocked):
1. `getConvertSource`: for a supervisor returns the title, the category id, the sanitized answer (`<script>` stripped), the number; nothing of the body, the asker or the attachments is in the object (assert the keys are exactly `questionId, number, title, categoryId, answerHtml`).
2. a STAFF member who answered gets the source; a STAFF member assigned-but-not-answerer on an `ANSWERED` question (cannot happen by flow; build the row directly) gets 403; a STAFF member with no relation gets 404.
3. a question that is not `ANSWERED` → 409 `QUESTION_CONFLICT`; one that already has an article → 409 `ALREADY_CONVERTED`.
4. `convertQuestion`: creates the article with `sourceQuestionId`, `createdById` the user, Thai translation `DRAFT` even when the input says `PUBLISHED`, English forced to `DRAFT` too when present; writes one `CONVERTED` event with the user as actor; `getDeskQuestion` then has `article: { id }` and `can.convert` false.
5. two conversions at the same moment: exactly one article with that `sourceQuestionId` exists afterwards and one `CONVERTED` event; the loser got 409 `ALREADY_CONVERTED`.
6. the category of the question no longer exists or is inactive: the source's `categoryId` is null.
7. the route: 401 anonymous, 403 USER, 403 other Origin, 422 for a body that fails `createArticleInput`, 201 with the article for a supervisor; a body carrying `sourceQuestionId` for the generic `POST /api/v1/admin/articles` is ignored (the article has `sourceQuestionId` null).
8. deleting the asker's account afterwards leaves the article with `sourceQuestionId` null.

`form-state.test.ts`: `toFormState(null, seed)` gives type `FAQ`, the seed's category, Thai title and content from the seed, status `DRAFT`, English empty.

Run → FAIL.

- [ ] **Step 2: The articles side (no knowledge of questions)**

`createArticle(userId, input, options = {})`: `tx.article.create({ data: { …, sourceQuestionId: options.sourceQuestionId ?? null } })`; after the translations are written and before the transaction returns: `if (options.within) await options.within(tx, article.id)`. An error thrown there rolls everything back and passes through `writing()` unchanged (check `writing` does not swallow an `AppError`).

`toFormState(article, seed?)`: with `article === null` and a seed: `categoryId: seed.categoryId ?? ""`, `th: { title: seed.title, excerpt: "", content: seed.content, status: "DRAFT" }`.

`ArticleForm({ article, categories, seed })`: state starts from `toFormState(article, seed)`; when `seed` and not yet saved: a notice box above the fields with `t(seed.noticeKey)` (`role="note"`, `data-testid="article-seed-notice"`), and the create call goes to `seed.createPath` instead of `API`. After creation it replaces to `/admin/articles/<id>` as today. Nothing else changes.

- [ ] **Step 3: The questions side**

`canConvert` in `visibility.ts`: `question.status === "ANSWERED" && (isQuestionManager(user.role) || (STAFF_ROLES.includes(user.role) && question.answeredById === user.id))`.

`convert.service.ts`:
- a private `loadForConvert(user, id)`: malformed id → 404; row (`id, number, title, status, assignedToId, answeredById, answerHtml, categoryId, category: { select: { isActive } }, articles: { select: { id }, take: 1 }`); missing or `!canSeeQuestion` → 404; `status !== "ANSWERED"` → `conflict()` (export the 2C `conflict` helper from `desk.service.ts` or move it to a small `errors.ts` in `_internal`); `!canConvert` → 403; `articles.length > 0` → `AppError("ALREADY_CONVERTED", "คำถามนี้ถูกแปลงเป็นบทความแล้ว", 409)`. Order: 404, then 409 for status, then 403, then 409 already.
- `getConvertSource`: `{ questionId, number, title, categoryId: row.category?.isActive ? row.categoryId : null, answerHtml: sanitizeHtml(row.answerHtml ?? "") }`.
- `convertQuestion(user, id, input)`: `await loadForConvert`; `const draft = { ...input, th: { ...input.th, status: "DRAFT" }, en: input.en ? { ...input.en, status: "DRAFT" } : null }`; `createArticle(user.id, draft, { sourceQuestionId: id, within })` where `within(tx, articleId)`:
  1. `await tx.$queryRaw`SELECT id FROM questions WHERE id = ${id}::uuid FOR UPDATE`` (check the real table name in `prisma/schema.prisma`);
  2. the row's status read again inside the transaction must be `ANSWERED`, else `conflict()`;
  3. `await tx.article.count({ where: { sourceQuestionId: id } })` must be 1, else `ALREADY_CONVERTED`;
  4. `await tx.questionEvent.create({ data: { questionId: id, type: "CONVERTED", actorId: user.id } })`.
  Then `logger.info("question converted", { component: "questions", questionId: id, articleId, actorId })`.
- This file imports `createArticle` and `type CreateArticleInput`, `type SavedArticle` from `@/features/articles/server`. It is not imported by `worker.ts`'s chain.

`getDeskQuestion`: select `articles: { select: { id: true }, take: 1 }`; `article`; `can.convert = canConvert(user, row) && !article`.

Route `POST /api/v1/admin/questions/[id]/convert`: `assertSameOrigin` → `requireRole(STAFF_ROLES)` → `createArticleInput.parse(await readJson(request))` → `convertQuestion` → `enqueueIndexJobs(toIndex)` as the articles route does → `ok(article, { status: 201 })`.

- [ ] **Step 4: The pages**

`src/app/admin/articles/new/page.tsx`: reads `searchParams.fromQuestion`; when present: `getConvertSource(user, id)` in a try: an `AppError` 404 → `notFound()`; 403 → `forbidden()` if the app uses it elsewhere (see how `requireStaffPage` answers a USER) else `notFound()`; 409 → `redirect(`/admin/questions/${id}`)`. Then `<ArticleForm article={null} categories={…} seed={{ title: source.title, content: source.answerHtml, categoryId: source.categoryId, createPath: `/api/v1/admin/questions/${source.questionId}/convert`, noticeKey: "art.seed.notice" }} />`. The guard path is `/admin/articles/new`.

Messages: `content.ts`: `"art.seed.notice": { th: "ฟอร์มนี้เติมจากคำถามที่ตอบแล้ว: ก่อนบันทึก โปรดตรวจว่าชื่อเรื่องและเนื้อหาไม่มีข้อมูลส่วนบุคคลของผู้ถาม บทความจะถูกบันทึกเป็นฉบับร่าง", en: "This form was filled from an answered question. Before saving, check that the title and the content hold no personal data of the asker. The article is saved as a draft." }`, and `"content.error.alreadyConverted": { th: "คำถามนี้ถูกแปลงเป็นบทความแล้ว", en: "This question was already converted to an article." }` mapped from `ALREADY_CONVERTED` in the article form's error map, and `QUESTION_CONFLICT` → the existing save-conflict key.
`questions.ts`: `"desk.convert.title": { th: "บทความ FAQ", en: "FAQ article" }`, `"desk.convert.body": { th: "นำหัวข้อและคำตอบไปสร้างบทความ FAQ ฉบับร่าง รายละเอียดคำถาม ชื่อ อีเมล และไฟล์แนบของผู้ถามไม่ถูกคัดลอก", en: "Start a draft FAQ article from the subject and the answer. The question's details, the asker's name and email, and the attachments are not copied." }`, `"desk.convert.open": { th: "แปลงเป็น FAQ", en: "Convert to FAQ" }`, `"desk.convert.done": { th: "แปลงเป็นบทความแล้ว", en: "Converted to an article" }`, `"desk.convert.view": { th: "เปิดบทความ", en: "Open the article" }`.

`question-desk.tsx`: a panel `desk.convert.title` (status `ANSWERED` only): `question.article` → `desk.convert.done` and a link `desk.convert.view` to `/admin/articles/<id>`; else `question.can.convert` → `desk.convert.body` and a link styled as a button, `desk.convert.open`, to `/admin/articles/new?fromQuestion=<id>` (`data-testid="desk-convert"`); else nothing.

Run: `npx tsc --noEmit && npx eslint src tests && npx vitest run && npm run test:db` → green.

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "feat(2D): convert an answered question into a draft FAQ article, once, without the asker's data

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The overview card, and the editor's own save

**Files:**
- Create: `src/features/questions/components/admin/desk-overview-card.tsx`
- Modify: `src/features/questions/_internal/desk.service.ts`, `desk.types.ts`, `src/features/questions/server.ts`, `src/features/dashboard/components/dashboard-view.tsx`, `src/app/admin/page.tsx`, `src/features/questions/components/admin/desk-api.ts` (+ test), `question-desk.tsx`, messages `questions.ts`, `tests/db/questions-desk.db.test.ts`

**Interfaces:**
- Produces:

```ts
export interface DeskCounts { manager: boolean; open: number; answering: number; review: number; mine: number }
getDeskCounts(user: { id: string; role: Role }): Promise<DeskCounts | null>    // null when the numbers cannot be read; never throws
DeskOverviewCard({ counts, locale }: { counts: DeskCounts; locale: Locale })    // server component, from @/features/questions/server
// DashboardView gains an optional prop: questions?: React.ReactNode
```

- [ ] **Step 1: Failing tests**

db (`questions-desk.db.test.ts`): `getDeskCounts`: for a supervisor `open` = OPEN, `answering` = ASSIGNED (everyone's), `review` = IN_REVIEW, `mine` = ASSIGNED or IN_REVIEW assigned to them, `manager: true`; for STAFF `manager: false`, `mine` as above and the other three 0 (they are not shown); each number equals `listDeskQuestions` of the matching tab's `meta.total` (assert this equality in the test, for both roles); a USER gets `manager: false` and zeros.

unit (`desk-api.test.ts`): the editor state: after `saved(state, sentHtml)`, a server answer equal to `sentHtml` arriving while dirty (the person typed more during the save) is recorded as seen and moves `basedOn`, and does not set `behind`; a server answer different from both the last seen and the sent text while dirty still sets `behind`.

Run → FAIL.

- [ ] **Step 2: Code**

`getDeskCounts`: inside try/catch (log a warning with the error name, answer null). Use the same filters as the tabs: `deskTabWhere("open", user, false)` etc. for a manager; `deskTabWhere("mine", …)` for everyone in `STAFF_ROLES`. Four `count`s in one `Promise.all`.

`DeskOverviewCard`: in the dashboard's card style (read `src/features/dashboard/components/card.tsx` and `kpi-cards.tsx`; the dashboard's `Card` is not exported to other features: copy its outer classes, do not import across features). Heading `desk.card.title`; for a manager four linked numbers: `desk.tab.open` → `/admin/questions?tab=open`, `desk.tab.answering` → `?tab=answering`, `desk.tab.review` → `?tab=review`, `desk.tab.mine` → `?tab=mine`; for STAFF only "งานของฉัน". Numbers formatted with `Intl.NumberFormat` of the locale; each link's accessible name is "<label>: <n>". `data-testid="dash-questions"`, and `data-testid="dash-questions-<tab>"` on each number.

Message: `"desk.card.title": { th: "คำถาม", en: "Questions" }`.

`DashboardView`: `questions?: React.ReactNode`, rendered between `KpiCards` and `NeedsCard`. `src/app/admin/page.tsx`: `const counts = await getDeskCounts(user)`; pass `questions={counts ? <DeskOverviewCard counts={counts} locale={locale} /> : null}`; when the dashboard itself is unavailable (`DashboardUnavailable`), still show the card above it.

Editor (`desk-api.ts`): the state keeps `sent: string | null` (set by `saved(state, sentHtml)`, cleared when a server answer is adopted or the latest is loaded). In `seeServer`'s dirty branch: when the incoming server answer equals `state.sent` (or its sanitized echo is unknowable: compare by exact string only), treat it as the person's own: `lastSeenServer = server`, `basedOn = updatedAt`, `behind` unchanged. `question-desk.tsx` passes the html it sent to `saved`.

- [ ] **Step 3: Checks and commit**

Run: `npx tsc --noEmit && npx eslint src tests && npx vitest run && npm run test:db` → green.

```bash
git add src tests
git commit -m "feat(2D): the Questions card on the admin home; the editor knows its own save

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: E2E, README, the whole check

**Files:**
- Create: `e2e/my-questions.spec.ts`
- Modify: `e2e/question-desk.spec.ts`, `e2e/questions.spec.ts` (if it follows a signed-in ask to the link page), `e2e/global-setup.ts` (warm-up paths), `e2e/questions-helpers.ts`, `README.md`

- [ ] **Step 1: E2E**

`e2e/question-desk.spec.ts`, first test (spec §13 E2E 1), after the asker sees the answer: the staff member who answered opens the question: the panel "บทความ FAQ" shows "แปลงเป็น FAQ"; following it opens the new-article form with the notice, the title equal to the question's title and the editor holding the answer text; saving lands on `/admin/articles/<id>` with Thai status "ฉบับร่าง" (use the form's own status control to assert); back on the question page the panel shows "แปลงเป็นบทความแล้ว" and the link "เปิดบทความ", and no "แปลงเป็น FAQ". The supervisor's `/admin` shows the card "คำถาม" with a number in "รอมอบหมาย" (assert the element, and that its link leads to the tab).

`e2e/my-questions.spec.ts` (serial; `beforeAll`: `clearQuestionLimits()`, the supervisor and staff accounts as in the desk spec; `afterAll`: `setMode(browser, "CLOSED", false)`):

**Test "LOGIN mode, review before sending" (spec §13 E2E 2):**
1. `setMode(browser, "LOGIN", true)`. A visitor opens `/th/ask` signed out: the page asks to sign in (assert what plan 2B's page shows in LOGIN mode).
2. A new person signs in with a magic link (a fresh address `e2e-user-<timestamp>@example.com`, the way `e2e/auth.spec.ts` does it), opens `/th/ask`, sends a question: lands on `/th/account/questions/<id>` with status "เจ้าหน้าที่ได้รับแล้ว"; the inbox has the received email whose link is the account page (assert the path shape only).
3. The supervisor assigns to E2E Staff; the staff member sends for review; the supervisor returns it with a note; the staff member edits and resubmits; the supervisor approves (reuse the helpers of the desk spec; move the shared steps into `e2e/questions-helpers.ts` instead of copying them).
4. The person opens `/th/account`: the card "คำถามของฉัน" is there; following it lists the question with status "ตอบแล้ว"; opening it shows the corrected answer. While the answer was in review (between steps 3's submit and approval) the account page showed no answer: assert it once at that point.

**Test "an older question is claimed":**
1. `setMode(browser, "OPEN", false)`. Signed out, a visitor asks with a fresh address and does not confirm.
2. The same address signs in with a magic link and opens `/th/account/questions`: the question is listed with status "เจ้าหน้าที่ได้รับแล้ว" (it was confirmed by the claim), and the supervisor's inbox has the desk email for it.
3. Another signed-in account opening `/th/account/questions/<that id>` gets the 404 page.

Budget: these tests send two valid questions; call `clearQuestionLimits()` before each asker step as the desk spec does.

`WARM_UP_PATHS`: add `/th/account/questions`.

- [ ] **Step 2: README (final for spec 2)**

- "Questions": remove the sentence that the account pages and convert-to-FAQ come later. Describe: "คำถามของฉัน" (who sees what; older questions of the same proven address are bound and confirmed on opening the list); convert to FAQ (who may, that only the subject and the answer are copied, always a draft, once per question); the card on the admin home.
- "What the question system stores" (for the privacy policy the ADMIN writes): the question, the asker's name and address, the attachments, the answer, the history; the link between a question and an account; that deleting an account deletes every question sent with it or with its proven address, with attachments and history, at once; that an article made from a question stays.
- Before opening (keep the 2C checklist) and the per-client limits paragraph unchanged.
- The route list / project map sections, if the README has them: add the new pages and APIs.

- [ ] **Step 3: Every check, then E2E**

```bash
npx tsc --noEmit
npx eslint src e2e tests
npx vitest run
npm run test:db
rm -rf .next-e2e; caffeinate -dims npx playwright test > /private/tmp/ufaq-2d-e2e.log 2>&1; echo exit=$?; tail -8 /private/tmp/ufaq-2d-e2e.log
```

Expected: `exit=0`, 32 passed (30 before, plus two).

- [ ] **Step 4: Look at the pages**

With a temporary spec deleted before committing: full-page screenshots at 1440px and 390px, light and dark, of `/th/account/questions` (with rows and empty), `/th/account/questions/<id>` (answered), `/th/account` (the new card), `/admin` (the Questions card, supervisor and staff), `/admin/articles/new?fromQuestion=…` (the notice), and the question page's convert panel in both states. Fix what is wrong and re-run the affected spec.

- [ ] **Step 5: Commit and hand over**

```bash
git add src e2e README.md
git commit -m "test(2D): E2E for My questions, claiming and convert to FAQ; README for the whole question system

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Report: what was built, test counts, no migration, and that spec 2 is complete.
