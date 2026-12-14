# U-FAQ 2C: The Question Desk Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff answer questions in `/admin/questions`: a supervisor hands a question to a member of staff, the member writes and sends the answer (through a supervisor's review when that setting is on), a supervisor may close a question, and the asker is told by email.

**Architecture:** `src/features/questions` gains `visibility.ts` (who sees which question), `desk.service.ts` (every staff action: one conditional `UPDATE` plus its event in one transaction, after `transition()` has agreed), `email-status.ts` (what became of the email to the asker) and admin components. The shared email queue learns to report a job's final outcome to a handler the questions feature registers. Thin API routes under `/api/v1/admin/questions`.

**Tech Stack:** Next.js 16.4.6, Prisma 7.10.1, PostgreSQL 17, BullMQ on Redis, zod 4, TipTap (the article editor, reused), Vitest, Playwright. No new dependency, no migration.

**Spec:** `docs/superpowers/specs/2026-12-14-u-faq-2-questions-design.md` (§2 permissions, §5 states, §8 admin pages except "แปลงเป็น FAQ" and the overview card, §9 staff download, §10 emails and email status, §11 errors, §14 step 2C). Plans 2A and 2B: `docs/superpowers/plans/2026-12-14-u-faq-2a-roles-schema.md`, `docs/superpowers/plans/2026-12-14-u-faq-2b-asking.md`.

## Global Constraints

- Before writing code that touches Next.js APIs, read the relevant guide in `node_modules/next/dist/docs/`. Next 16: `params` and `searchParams` are promises.
- Write the failing test first, see it fail, then write the code.
- Feature boundaries: `src/shared` never imports `src/features`. Other code imports a feature only through `index.ts` (client-safe), `server.ts` (server-only), `worker.ts`, or a small public module (`features/auth/roles.ts`, `features/articles/draft.ts`, `features/questions/cleanup.ts`). The auth feature must not import `@/features/questions/server` at module load (it would make a cycle).
- Type scale: only `text-display/title/section/card/reading/body/note/tag/field`. No `<footer>` element. Every UI string is a key in `src/shared/lib/i18n/messages/*.ts` with `th` and `en`; keys are globally unique.
- Mutating API routes: `assertSameOrigin(request, process.env.APP_URL ?? "")` first, then `requireRole(STAFF_ROLES, request.headers)`, then zod, then the service; answer through `ok` / `handleApiError`. The service, not the route, decides who may do what to which question.
- **`canSeeQuestion(user, question)` is the one visibility rule** (spec §2). Every page, every API and the attachment download call it. A question a person may not see answers 404, never 403: its existence is not theirs to learn.
- **`transition()` is the one state rule.** A service calls it, then writes with `updateMany({ where: { id, status: <the status it read> , ... } })`; zero rows changed → `AppError("QUESTION_CONFLICT", …, 409)`. Every status change writes its `QuestionEvent` in the same transaction.
- `answerHtml` passes `sanitizeHtml` (from `@/features/articles/draft`) before it is stored, before it is shown and before it goes into an email. A question's `body` is plain text.
- Emails to staff carry the reference number, the title and the desk link only: no body, no asker name, no asker address. The return note is the one exception spec §10 names.
- Never log emails, names, question text, answers, notes or question links. A log line may carry the question `id` and user ids.
- Database safety: never `prisma migrate reset`, never `prisma migrate dev`. No Docker. Ports: never use or stop 3000 or 3010; E2E on 3011.
- `next build` only with `NEXT_DIST_DIR=.next-e2e`. E2E: `rm -rf .next-e2e; caffeinate -dims npx playwright test > <log outside the worktree> 2>&1`. Never run `test:db` and E2E at the same time. Never download a browser.
- Never commit `.superpowers/`, `.claude/`, `.env`, `.local-services/` or `.next-e2e/`. Never print `.env`.
- Checks: `npx tsc --noEmit`, `npx eslint src e2e tests`, `npx vitest run`, `npm run test:db`.
- Every commit message ends with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Work on branch `feat/2c-question-desk`, cut from `main`.

## Decisions

1. **404 for a question a person may not see, 403 for an action their role never has, 409 for a status that moved.** A STAFF member who calls `assign` on their own question gets 403; on someone else's, 404.
2. **`answeredById` is set when the assignee submits**, also when the answer then waits for review. The writer keeps seeing the question, and "ที่ฉันตอบแล้ว" lists it once it is `ANSWERED`. Approval does not change `answeredById`; the `ANSWERED` event carries the approver as actor.
3. **An answer must have text.** `submit` and `approve` refuse an answer whose plain text is empty (422 `ANSWER_REQUIRED`). A draft may be empty. `answerHtml` is at most 100,000 characters.
4. **A reassignment clears nothing**: the draft, `answeredById` and `reviewNote` stay (spec §5 "เก็บร่างคำตอบเดิมไว้"). A return sets `reviewNote`; a later submit keeps it until the next return overwrites it.
5. **The asker's email status covers the last email owed to the asker** (`question-answered`, or `question-closed` when the supervisor chose to tell). `PENDING` is written in the same transaction as the status change; the outcome arrives later from the queue. When the job cannot be queued at all, the status becomes `FAILED` at once with an `EMAIL_FAILED` event (spec §11).
6. **The shared email queue reports outcomes through one registered handler.** `SendEmailJob` gets an optional `questionId`; `setEmailOutcomeHandler(fn)` is called by `features/questions` (web and worker). The handler is told `"sent"` on completion and `"failed"` only after the last attempt. Other templates are unaffected (spec §15).
7. **The closing note reaches the asker's page only when the supervisor chose to tell the asker** (`answerEmailStatus` is not `NONE` on a `CLOSED` question). This settles decision 11 of plan 2B.
8. **A question that leaves its assignee** (account closed, lowered to `USER`, or deleted) goes back to `OPEN` with an `UNASSIGNED` event, and the desk gets `question-new` without a second `question-received` to the asker. The admin users route calls this after `updateUser`; account self-deletion calls it from `beforeDelete` through a dynamic import (no module-load cycle).
9. **A closed `PENDING_VERIFY` question stays** as a record of what was closed and why; the sweep deletes only unconfirmed questions that nobody closed.
10. **Staff and desk downloads are not rate limited** (they are signed in). The download response is built by one shared helper, used by the public route of plan 2B too.
11. **The limits of spec §11 (5 questions an hour per client address) are unchanged.** The README says that an institution whose users share one outgoing address should raise `QUESTION_LIMITS.askPerIp` before opening; making the number a setting is out of scope.
12. **"แปลงเป็น FAQ", the overview card and the account pages are plan 2D.** This plan's question page shows no convert button.
13. **Confirmation of irreversible actions uses `window.confirm`**, as every other admin form does (submit, approve, close).

## File Structure

| File | Responsibility |
|---|---|
| `src/shared/lib/http/download.ts` | the one attachment download response |
| `src/shared/lib/email/email.queue.ts` | + `questionId`, the outcome handler |
| `src/shared/lib/email/templates.ts` | + four templates, an HTML block |
| `src/features/articles/editor.ts` | public client module: the rich text editor |
| `src/features/questions/_internal/visibility.ts` | `canSeeQuestion`, list scopes and tabs |
| `src/features/questions/_internal/desk.validation.ts` | zod of every desk input |
| `src/features/questions/_internal/desk.types.ts` | what the desk pages receive |
| `src/features/questions/_internal/desk.service.ts` | list, read, assign, draft, submit, approve, return, close, resend, counts, assignees |
| `src/features/questions/_internal/email-status.ts` | `PENDING` → `SENT` / `FAILED`, the handler registration |
| `src/features/questions/_internal/release.ts` | questions of a member of staff who left go back to `OPEN` |
| `src/features/questions/staff-exit.ts` | public module for the auth feature and the users route |
| `src/features/questions/components/admin/*` | list table, question page panels, timeline |
| `src/app/admin/questions/page.tsx`, `[id]/page.tsx` | the two pages |
| `src/app/api/v1/admin/questions/**` | the routes |

---

### Task 1: Visibility, desk inputs, the shared download answer

**Files:**
- Create: `src/features/questions/_internal/visibility.ts`, `visibility.test.ts`, `desk.validation.ts`, `desk.validation.test.ts`, `src/shared/lib/http/download.ts`, `download.test.ts`
- Modify: `src/app/api/v1/public/questions/[ref]/attachments/[attachmentId]/route.ts`, `src/features/questions/index.ts`, `src/features/questions/server.ts`

**Interfaces:**
- Produces:
  - `canSeeQuestion(user: { id: string; role: Role }, question: { assignedToId: string | null; answeredById: string | null }): boolean`
  - `type DeskTab = "open" | "answering" | "review" | "answered" | "closed" | "mine" | "mineAnswered"`; `deskTabsFor(role: Role): DeskTab[]`; `defaultDeskTab(role: Role): DeskTab`
  - `deskTabWhere(tab: DeskTab, user: { id: string; role: Role }, unverified: boolean): Record<string, unknown> | null` (a Prisma `where`; null when the role does not have the tab)
  - `deskListQuery`, `assignInput`, `draftInput`, `submitInput`, `approveInput`, `returnInput`, `closeInput` (zod); `ANSWER_MAX = 100_000`, `NOTE_MAX = 1000`, `DESK_PAGE_SIZE = 20`
  - `fileDownloadResponse(file: { fileName: string; mimeType: string; size: number; stream: ReadableStream<Uint8Array> }): Response`

- [ ] **Step 1: Failing tests**

`src/features/questions/_internal/visibility.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { canSeeQuestion, defaultDeskTab, deskTabsFor, deskTabWhere } from "./visibility";

const me = (role: "USER" | "STAFF" | "SUPERVISOR" | "ADMIN") => ({ id: "me", role });
const question = (assignedToId: string | null, answeredById: string | null) => ({ assignedToId, answeredById });

describe("canSeeQuestion (spec 2 §2)", () => {
  it("lets a supervisor and an admin see every question", () => {
    for (const role of ["SUPERVISOR", "ADMIN"] as const) {
      expect(canSeeQuestion(me(role), question(null, null))).toBe(true);
      expect(canSeeQuestion(me(role), question("other", "other"))).toBe(true);
    }
  });

  it("lets a member of staff see what is assigned to them or what they answered, and nothing else", () => {
    expect(canSeeQuestion(me("STAFF"), question("me", null))).toBe(true);
    expect(canSeeQuestion(me("STAFF"), question("other", "me"))).toBe(true);
    expect(canSeeQuestion(me("STAFF"), question(null, null))).toBe(false);
    expect(canSeeQuestion(me("STAFF"), question("other", "other"))).toBe(false);
  });

  it("never lets a USER see a question through the desk, even their own assignment left over", () => {
    expect(canSeeQuestion(me("USER"), question("me", "me"))).toBe(false);
  });
});

describe("desk tabs (spec 2 §8)", () => {
  it("gives managers six tabs and staff two", () => {
    expect(deskTabsFor("SUPERVISOR")).toEqual(["open", "answering", "review", "answered", "closed", "mine"]);
    expect(deskTabsFor("ADMIN")).toEqual(deskTabsFor("SUPERVISOR"));
    expect(deskTabsFor("STAFF")).toEqual(["mine", "mineAnswered"]);
    expect(deskTabsFor("USER")).toEqual([]);
    expect(defaultDeskTab("SUPERVISOR")).toBe("open");
    expect(defaultDeskTab("STAFF")).toBe("mine");
  });

  it("turns a tab into a filter", () => {
    const boss = me("SUPERVISOR");
    expect(deskTabWhere("open", boss, false)).toEqual({ status: "OPEN" });
    expect(deskTabWhere("open", boss, true)).toEqual({ status: "PENDING_VERIFY" });
    expect(deskTabWhere("answering", boss, false)).toEqual({ status: "ASSIGNED" });
    expect(deskTabWhere("review", boss, false)).toEqual({ status: "IN_REVIEW" });
    expect(deskTabWhere("answered", boss, false)).toEqual({ status: "ANSWERED" });
    expect(deskTabWhere("closed", boss, false)).toEqual({ status: "CLOSED" });
    expect(deskTabWhere("mine", boss, false)).toEqual({ assignedToId: "me", status: { in: ["ASSIGNED", "IN_REVIEW"] } });
    expect(deskTabWhere("mineAnswered", me("STAFF"), false)).toEqual({ answeredById: "me", status: "ANSWERED" });
  });

  it("answers null for a tab the role does not have", () => {
    expect(deskTabWhere("open", me("STAFF"), false)).toBeNull();
    expect(deskTabWhere("closed", me("STAFF"), false)).toBeNull();
    expect(deskTabWhere("mineAnswered", me("SUPERVISOR"), false)).toBeNull();
    expect(deskTabWhere("mine", me("USER"), false)).toBeNull();
  });
});
```

`src/features/questions/_internal/desk.validation.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { approveInput, assignInput, closeInput, deskListQuery, draftInput, returnInput, submitInput } from "./desk.validation";

const ID = "0b0f6f0e-0000-4000-8000-000000000001";

describe("desk inputs", () => {
  it("reads the list query with defaults, and a number search with or without #", () => {
    expect(deskListQuery.parse({})).toEqual({ page: 1, unverified: false });
    expect(deskListQuery.parse({ tab: "review", q: " #12 ", page: "3", unverified: "1" })).toEqual({ tab: "review", q: "#12", page: 3, unverified: true });
    expect(deskListQuery.safeParse({ tab: "nope" }).success).toBe(false);
    expect(deskListQuery.safeParse({ page: "0" }).success).toBe(false);
  });

  it("takes an assignee as a uuid", () => {
    expect(assignInput.parse({ assigneeId: ID })).toEqual({ assigneeId: ID });
    expect(assignInput.safeParse({ assigneeId: "me" }).success).toBe(false);
  });

  it("takes an answer of up to 100,000 characters; a draft may be empty, approval may leave the answer out", () => {
    expect(draftInput.parse({ answerHtml: "" })).toEqual({ answerHtml: "" });
    expect(submitInput.parse({ answerHtml: "<p>a</p>" })).toEqual({ answerHtml: "<p>a</p>" });
    expect(submitInput.safeParse({ answerHtml: "x".repeat(100_001) }).success).toBe(false);
    expect(approveInput.parse({})).toEqual({});
    expect(approveInput.parse({ answerHtml: "<p>b</p>" })).toEqual({ answerHtml: "<p>b</p>" });
  });

  it("requires a note of 1 to 1,000 characters to return an answer", () => {
    expect(returnInput.parse({ note: " แก้ย่อหน้าแรก " })).toEqual({ note: "แก้ย่อหน้าแรก" });
    expect(returnInput.safeParse({ note: "  " }).success).toBe(false);
    expect(returnInput.safeParse({ note: "x".repeat(1001) }).success).toBe(false);
  });

  it("reads a close: a reason, an optional note, and whether to tell the asker", () => {
    expect(closeInput.parse({ reason: "SPAM", notify: false })).toEqual({ reason: "SPAM", notify: false });
    expect(closeInput.parse({ reason: "OTHER", note: " ติดต่อคณะ ", notify: true })).toEqual({ reason: "OTHER", note: "ติดต่อคณะ", notify: true });
    expect(closeInput.safeParse({ reason: "BORED", notify: true }).success).toBe(false);
    expect(closeInput.safeParse({ reason: "OTHER" }).success).toBe(false);
  });
});
```

`src/shared/lib/http/download.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { fileDownloadResponse } from "./download";

const stream = () => new Response(new Uint8Array([1, 2, 3])).body!;

describe("fileDownloadResponse (spec 2 §9)", () => {
  it("always answers a download that is never sniffed or cached", async () => {
    const res = fileDownloadResponse({ fileName: "ใบสมัคร.png", mimeType: "image/png", size: 3, stream: stream() });
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("content-length")).toBe("3");
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="_________.png"; filename*=UTF-8''${encodeURIComponent("ใบสมัคร.png")}`);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("encodes the characters RFC 5987 forbids and keeps quotes out of the plain name", () => {
    const header = fileDownloadResponse({ fileName: `it's "a" (b)*.pdf`, mimeType: "application/pdf", size: 1, stream: stream() }).headers.get("content-disposition")!;
    expect(header).toContain(`filename="it_s__a___b__.pdf"`);
    expect(header).toContain("filename*=UTF-8''it%27s%20%22a%22%20%28b%29%2A.pdf");
  });
});
```

The count of underscores in the first test is the number of UTF-16 units of `ใบสมัคร` (the existing `asciiFallback` replaces per unit); compute the expected string in the test with the same rule instead of counting by hand if it differs: `"ใบสมัคร.png".replace(/[^A-Za-z0-9._-]/g, "_")`.

Run: `npx vitest run src/features/questions src/shared/lib/http` → FAIL (modules missing).

- [ ] **Step 2: `visibility.ts`**

```ts
import { QUESTION_MANAGER_ROLES, STAFF_ROLES, type Role } from "@/features/auth/roles";

interface Viewer {
  id: string;
  role: Role;
}

/**
 * The one rule of who sees a question at the desk (spec 2 §2). Supervisors and admins see all; a member of staff
 * sees what is assigned to them and what they answered. Every page, API and attachment download asks here.
 */
export function canSeeQuestion(user: Viewer, question: { assignedToId: string | null; answeredById: string | null }): boolean {
  if (QUESTION_MANAGER_ROLES.includes(user.role)) return true;
  if (!STAFF_ROLES.includes(user.role)) return false;
  return question.assignedToId === user.id || question.answeredById === user.id;
}

export const isQuestionManager = (role: Role): boolean => QUESTION_MANAGER_ROLES.includes(role);

export type DeskTab = "open" | "answering" | "review" | "answered" | "closed" | "mine" | "mineAnswered";
export const DESK_TABS: readonly DeskTab[] = ["open", "answering", "review", "answered", "closed", "mine", "mineAnswered"];

const MANAGER_TABS: readonly DeskTab[] = ["open", "answering", "review", "answered", "closed", "mine"];
const STAFF_TABS: readonly DeskTab[] = ["mine", "mineAnswered"];

/** The tabs of /admin/questions for a role, in order (spec 2 §8). */
export function deskTabsFor(role: Role): DeskTab[] {
  if (isQuestionManager(role)) return [...MANAGER_TABS];
  return STAFF_ROLES.includes(role) ? [...STAFF_TABS] : [];
}

export function defaultDeskTab(role: Role): DeskTab {
  return isQuestionManager(role) ? "open" : "mine";
}

/**
 * The filter of a tab, as a Prisma `where`, or null when the role does not have that tab. `unverified` turns the
 * "open" tab into the list of questions whose email is not confirmed yet (spec 2 §8).
 */
export function deskTabWhere(tab: DeskTab, user: Viewer, unverified: boolean): Record<string, unknown> | null {
  if (!deskTabsFor(user.role).includes(tab)) return null;
  switch (tab) {
    case "open":
      return { status: unverified ? "PENDING_VERIFY" : "OPEN" };
    case "answering":
      return { status: "ASSIGNED" };
    case "review":
      return { status: "IN_REVIEW" };
    case "answered":
      return { status: "ANSWERED" };
    case "closed":
      return { status: "CLOSED" };
    case "mine":
      return { assignedToId: user.id, status: { in: ["ASSIGNED", "IN_REVIEW"] } };
    case "mineAnswered":
      return { answeredById: user.id, status: "ANSWERED" };
  }
}
```

- [ ] **Step 3: `desk.validation.ts`**

```ts
import { z } from "zod";
import { DESK_TABS } from "./visibility";

export const ANSWER_MAX = 100_000;
export const NOTE_MAX = 1000;
export const DESK_PAGE_SIZE = 20;
export const CLOSE_REASONS = ["SPAM", "DUPLICATE", "OUT_OF_SCOPE", "OTHER"] as const;
export type CloseReason = (typeof CLOSE_REASONS)[number];

const answerHtml = z.string().max(ANSWER_MAX);
const note = z.string().trim().min(1).max(NOTE_MAX);

/** `?tab=&q=&page=&unverified=1` of /admin/questions and of its API. */
export const deskListQuery = z.object({
  tab: z.enum(DESK_TABS).optional(),
  q: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  unverified: z
    .enum(["1", "0"])
    .default("0")
    .transform((value) => value === "1"),
});
export type DeskListQuery = z.infer<typeof deskListQuery>;

export const assignInput = z.object({ assigneeId: z.uuid() });
export const draftInput = z.object({ answerHtml });
export const submitInput = z.object({ answerHtml });
/** A supervisor may correct the answer while approving it (spec 2 §5). */
export const approveInput = z.object({ answerHtml: answerHtml.optional() });
export const returnInput = z.object({ note });
export const closeInput = z.object({ reason: z.enum(CLOSE_REASONS), note: note.optional(), notify: z.boolean() });
export type CloseInput = z.infer<typeof closeInput>;
```

If zod's output of `deskListQuery.parse({})` carries `tab: undefined` and `q: undefined` keys, `toEqual` ignores them; keep the test as written.

- [ ] **Step 4: `download.ts`, and the public route uses it**

`src/shared/lib/http/download.ts`:

```ts
/** RFC 5987 `filename*` value: encodeURIComponent leaves ' ( ) * as they are, and the RFC forbids them there. */
function rfc5987(name: string): string {
  return encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** The plain `filename` for clients that ignore `filename*`: ASCII letters, digits, dot, dash and underscore only. */
const asciiFallback = (name: string): string => name.replace(/[^A-Za-z0-9._-]/g, "_");

/**
 * The answer of every attachment download (spec 2 §9): always a download, with the type the server detected, never
 * cached, never sniffed. The caller has already decided that this person may have the file.
 */
export function fileDownloadResponse(file: { fileName: string; mimeType: string; size: number; stream: ReadableStream<Uint8Array> }): Response {
  return new Response(file.stream, {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(file.size),
      "Content-Disposition": `attachment; filename="${asciiFallback(file.fileName)}"; filename*=UTF-8''${rfc5987(file.fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
```

In `src/app/api/v1/public/questions/[ref]/attachments/[attachmentId]/route.ts` delete the two local helpers and return `fileDownloadResponse(file)`. Its db tests in `tests/db/questions-api.db.test.ts` must pass unchanged.

- [ ] **Step 5: Exports**

`src/features/questions/index.ts`, add:

```ts
export { canSeeQuestion, defaultDeskTab, deskTabsFor, isQuestionManager, type DeskTab } from "./_internal/visibility";
export { ANSWER_MAX, CLOSE_REASONS, NOTE_MAX, type CloseReason } from "./_internal/desk.validation";
```

`src/features/questions/server.ts`, add:

```ts
export { approveInput, assignInput, closeInput, deskListQuery, draftInput, returnInput, submitInput, DESK_PAGE_SIZE, type CloseInput, type DeskListQuery } from "./_internal/desk.validation";
export { canSeeQuestion, defaultDeskTab, deskTabsFor, deskTabWhere, isQuestionManager, type DeskTab } from "./_internal/visibility";
```

Run: `npx vitest run && npx tsc --noEmit && npx eslint src && npm run test:db` → all pass.

- [ ] **Step 6: Commit**

```bash
git add src
git commit -m "feat(2C): who sees a question, the desk inputs, one download answer for every attachment route

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Four emails and the outcome of an email job

**Files:**
- Modify: `src/shared/lib/email/templates.ts`, `templates.test.ts`, `src/shared/lib/email/email.queue.ts`, `email.queue.test.ts`, `src/shared/lib/i18n/messages/email.ts`

**Interfaces:**
- Produces four more members of `EmailSpec`:
  - `{ template: "question-assigned"; vars: { siteName: string; number: number; title: string; url: string; note: string | null } }`
  - `{ template: "question-review"; vars: { siteName: string; number: number; title: string; url: string } }`
  - `{ template: "question-answered"; vars: { siteName: string; number: number; title: string; url: string; answerHtml: string; answerText: string } }`
  - `{ template: "question-closed"; vars: { siteName: string; number: number; title: string; url: string; note: string | null } }`
- Produces: `SendEmailJob = EmailSpec & { to: string; locale: Locale; questionId?: string }`; `type EmailOutcome = "sent" | "failed"`; `setEmailOutcomeHandler(handler: ((job: SendEmailJob, outcome: EmailOutcome) => Promise<void> | void) | null): void`; `isFinalFailure(job: { attemptsMade: number; opts: { attempts?: number } } | undefined): boolean`

- [ ] **Step 1: Failing template tests**

Append inside `describe("renderEmail", ...)` in `templates.test.ts`:

```ts
  it("renders question-assigned with the note when there is one", () => {
    const vars = { siteName: "U-FAQ", number: 12, title: "ขอใบรับรอง", url: "http://localhost:3000/admin/questions/abc", note: "แก้ <ย่อหน้า> แรก" };
    const th = renderEmail({ template: "question-assigned", vars }, "th");
    expect(th.subject).toBe("คำถาม #12 ถูกมอบหมายให้คุณ");
    expect(th.text).toContain("ขอใบรับรอง");
    expect(th.text).toContain("แก้ <ย่อหน้า> แรก");
    expect(th.html).toContain("แก้ &lt;ย่อหน้า&gt; แรก");
    expect(th.text).toContain(vars.url);
    const plain = renderEmail({ template: "question-assigned", vars: { ...vars, note: null } }, "en");
    expect(plain.subject).toBe("Question #12 was assigned to you");
    expect(plain.text).not.toContain("Note");
  });

  it("renders question-review for supervisors", () => {
    const vars = { siteName: "U-FAQ", number: 12, title: "ขอใบรับรอง", url: "http://localhost:3000/admin/questions/abc" };
    expect(renderEmail({ template: "question-review", vars }, "th").subject).toBe("คำตอบของคำถาม #12 รอตรวจ");
    expect(renderEmail({ template: "question-review", vars }, "en").subject).toBe("The answer to question #12 is waiting for review");
  });

  it("renders question-answered with the answer as HTML in the html part and as text in the text part", () => {
    const vars = {
      siteName: "U-FAQ",
      number: 12,
      title: "ขอ <ใบรับรอง>",
      url: "http://localhost:3000/th/questions/abc.def",
      answerHtml: "<p>ติดต่อ <strong>ทะเบียน</strong></p>",
      answerText: "ติดต่อ ทะเบียน",
    };
    const th = renderEmail({ template: "question-answered", vars }, "th");
    expect(th.subject).toBe("คำถาม #12 ของคุณได้รับคำตอบแล้ว");
    expect(th.html).toContain("<p>ติดต่อ <strong>ทะเบียน</strong></p>");
    expect(th.html).toContain("ขอ &lt;ใบรับรอง&gt;");
    expect(th.text).toContain("ติดต่อ ทะเบียน");
    expect(th.text).not.toContain("<strong>");
    expect(th.text).toContain(vars.url);
    expect(renderEmail({ template: "question-answered", vars }, "en").subject).toBe("Your question #12 has been answered");
  });

  it("renders question-closed with or without a message from staff", () => {
    const vars = { siteName: "U-FAQ", number: 12, title: "ขอใบรับรอง", url: "http://localhost:3000/th/questions/abc.def", note: "กรุณาติดต่อคณะโดยตรง" };
    const th = renderEmail({ template: "question-closed", vars }, "th");
    expect(th.subject).toBe("คำถาม #12 ของคุณถูกปิดแล้ว");
    expect(th.text).toContain("กรุณาติดต่อคณะโดยตรง");
    const bare = renderEmail({ template: "question-closed", vars: { ...vars, note: null } }, "en");
    expect(bare.subject).toBe("Your question #12 was closed");
    expect(bare.text).not.toContain("Message from our staff");
  });
```

Run: `npx vitest run src/shared/lib/email` → FAIL.

- [ ] **Step 2: Messages**

Append to `MESSAGES` in `src/shared/lib/i18n/messages/email.ts`:

```ts
  "email.questionAssigned.subject": { th: "คำถาม #{number} ถูกมอบหมายให้คุณ", en: "Question #{number} was assigned to you" },
  "email.questionAssigned.intro": {
    th: "คุณได้รับมอบหมายให้ตอบคำถามใน {siteName}: \"{title}\" (#{number})",
    en: "You were assigned a question in {siteName}: \"{title}\" (#{number}).",
  },
  "email.questionAssigned.note": { th: "หมายเหตุจากหัวหน้างาน: {note}", en: "Note from the supervisor: {note}" },
  "email.questionAssigned.action": { th: "เปิดคำถาม", en: "Open the question" },
  "email.questionReview.subject": { th: "คำตอบของคำถาม #{number} รอตรวจ", en: "The answer to question #{number} is waiting for review" },
  "email.questionReview.intro": {
    th: "คำตอบของคำถาม \"{title}\" (#{number}) ใน {siteName} รอหัวหน้างานตรวจก่อนส่งถึงผู้ถาม",
    en: "The answer to \"{title}\" (#{number}) in {siteName} is waiting for a supervisor's review before it goes to the asker.",
  },
  "email.questionReview.action": { th: "เปิดเพื่อตรวจ", en: "Open to review" },
  "email.questionAnswered.subject": { th: "คำถาม #{number} ของคุณได้รับคำตอบแล้ว", en: "Your question #{number} has been answered" },
  "email.questionAnswered.intro": {
    th: "เจ้าหน้าที่ของ {siteName} ตอบคำถาม \"{title}\" แล้ว",
    en: "The staff of {siteName} answered your question \"{title}\".",
  },
  "email.questionAnswered.answer": { th: "คำตอบ:", en: "Answer:" },
  "email.questionAnswered.action": { th: "เปิดดูคำถามและคำตอบ", en: "Open the question and the answer" },
  "email.questionClosed.subject": { th: "คำถาม #{number} ของคุณถูกปิดแล้ว", en: "Your question #{number} was closed" },
  "email.questionClosed.intro": {
    th: "เจ้าหน้าที่ของ {siteName} ปิดคำถาม \"{title}\" โดยไม่มีคำตอบ",
    en: "The staff of {siteName} closed your question \"{title}\" without an answer.",
  },
  "email.questionClosed.note": { th: "ข้อความจากเจ้าหน้าที่: {note}", en: "Message from our staff: {note}" },
  "email.questionClosed.again": {
    th: "หากยังต้องการความช่วยเหลือ คุณส่งคำถามใหม่ได้",
    en: "If you still need help, you can send a new question.",
  },
  "email.questionClosed.action": { th: "เปิดดูคำถาม", en: "Open the question" },
```

- [ ] **Step 3: Templates and the HTML block**

In `templates.ts`, extend `EmailSpec` with the four members above. Give `compose` an optional fifth argument:

```ts
/** A block of HTML that was sanitized by the caller, with the plain text that stands for it in the text part. */
interface EmailRichBlock {
  html: string;
  text: string;
}
```

```ts
function compose(locale: Locale, subject: string, paragraphs: string[], action?: EmailAction, rich?: EmailRichBlock): RenderedEmail {
```

The rich block is placed after the last paragraph, in the html part as `<div style="margin:0 0 16px;padding:12px 16px;border-left:3px solid #BF2C64">${rich.html}</div>` (not escaped: the caller sanitized it) and in the text part as `rich.text`. Update the doc comment: "…`rich.html` is the one input that is not escaped here: the caller passes sanitized HTML only."

Cases:

```ts
    case "question-assigned": {
      const { siteName, number, title, url, note } = spec.vars;
      return compose(
        locale,
        t("email.questionAssigned.subject", { number }),
        [t("email.questionAssigned.intro", { siteName, title, number }), ...(note ? [t("email.questionAssigned.note", { note })] : [])],
        { label: t("email.questionAssigned.action"), url },
      );
    }
    case "question-review": {
      const { siteName, number, title, url } = spec.vars;
      return compose(locale, t("email.questionReview.subject", { number }), [t("email.questionReview.intro", { siteName, title, number })], {
        label: t("email.questionReview.action"),
        url,
      });
    }
    case "question-answered": {
      const { siteName, number, title, url, answerHtml, answerText } = spec.vars;
      return compose(
        locale,
        t("email.questionAnswered.subject", { number }),
        [t("email.questionAnswered.intro", { siteName, title }), t("email.questionAnswered.answer")],
        { label: t("email.questionAnswered.action"), url },
        { html: answerHtml, text: answerText },
      );
    }
    case "question-closed": {
      const { siteName, number, title, url, note } = spec.vars;
      return compose(
        locale,
        t("email.questionClosed.subject", { number }),
        [t("email.questionClosed.intro", { siteName, title }), ...(note ? [t("email.questionClosed.note", { note })] : []), t("email.questionClosed.again")],
        { label: t("email.questionClosed.action"), url },
      );
    }
```

Run: `npx vitest run src/shared/lib/email/templates.test.ts` → PASS.

- [ ] **Step 4: Failing queue tests**

Read `email.queue.test.ts` for how it mocks the mailer and the queue, then add:

```ts
describe("the outcome of a job", () => {
  it("knows the last failed attempt from the others", () => {
    expect(isFinalFailure({ attemptsMade: 1, opts: { attempts: 3 } })).toBe(false);
    expect(isFinalFailure({ attemptsMade: 3, opts: { attempts: 3 } })).toBe(true);
    expect(isFinalFailure({ attemptsMade: 1, opts: {} })).toBe(true);
    expect(isFinalFailure(undefined)).toBe(false);
  });

  it("tells the handler 'sent' or 'failed' for a job that names a question, and nothing for other jobs", async () => {
    const seen: Array<[string | undefined, string]> = [];
    setEmailOutcomeHandler((job, outcome) => void seen.push([job.questionId, outcome]));
    const answered = { to: "a@example.com", locale: "th" as const, template: "test" as const, vars: { siteName: "U" }, questionId: "q1" };
    await reportEmailOutcome(answered, "sent");
    await reportEmailOutcome(answered, "failed");
    await reportEmailOutcome({ ...answered, questionId: undefined }, "sent");
    expect(seen).toEqual([["q1", "sent"], ["q1", "failed"]]);
    setEmailOutcomeHandler(null);
  });

  it("never lets a throwing handler fail the caller", async () => {
    setEmailOutcomeHandler(() => {
      throw new Error("db down");
    });
    await expect(reportEmailOutcome({ to: "a@example.com", locale: "th", template: "test", vars: { siteName: "U" }, questionId: "q1" }, "sent")).resolves.toBeUndefined();
    setEmailOutcomeHandler(null);
  });
});
```

Run → FAIL.

- [ ] **Step 5: The outcome handler**

In `email.queue.ts`:

```ts
/** `questionId`: the email is the answer (or the closing notice) owed to that question's asker; its outcome is reported. */
export type SendEmailJob = EmailSpec & { to: string; locale: Locale; questionId?: string };

export type EmailOutcome = "sent" | "failed";
type OutcomeHandler = (job: SendEmailJob, outcome: EmailOutcome) => Promise<void> | void;

let outcomeHandler: OutcomeHandler | null = null;

/**
 * One listener for the final outcome of jobs that carry a `questionId` (spec 2 §10). The questions feature registers
 * it, in the web process and in the worker; shared code never imports a feature. Jobs without a `questionId` are
 * never reported, so every other email behaves as before.
 */
export function setEmailOutcomeHandler(handler: OutcomeHandler | null): void {
  outcomeHandler = handler;
}

/** Report one outcome. Never throws: the email was sent or was not, whatever the listener does with the news. */
export async function reportEmailOutcome(job: SendEmailJob, outcome: EmailOutcome): Promise<void> {
  if (!job.questionId || !outcomeHandler) return;
  try {
    await outcomeHandler(job, outcome);
  } catch (err) {
    logger.error("email outcome not recorded", { component: "email", template: job.template, questionId: job.questionId, err: err instanceof Error ? err.name : typeof err });
  }
}

/** BullMQ calls `failed` after every attempt; only the last one is final. */
export function isFinalFailure(job: { attemptsMade: number; opts: { attempts?: number } } | undefined): boolean {
  return job !== undefined && job.attemptsMade >= (job.opts.attempts ?? 1);
}
```

Wire it:

- `enqueueEmail` inline path (no Redis configured): `run: async () => { await processEmailJob(job); await reportEmailOutcome(job, "sent"); }` and in `onError`, after the log line, `void reportEmailOutcome(job, "failed")`.
- `startEmailWorker`: add `onCompleted: (job) => reportEmailOutcome(job.data, "sent")`, and in `onFailed`, after the log line, `if (job && isFinalFailure(job)) void reportEmailOutcome(job.data, "failed");`.

Run: `npx vitest run src/shared/lib/email && npx tsc --noEmit && npx eslint src && npm run test:db` → PASS (`tests/db/email.db.test.ts` unchanged and green).

- [ ] **Step 6: Commit**

```bash
git add src
git commit -m "feat(2C): four emails for the desk and the asker; the email queue reports the final outcome of a question's email

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: The desk service

**Files:**
- Create: `src/features/questions/_internal/desk.types.ts`, `desk.service.ts`, `email-status.ts`, `tests/db/questions-desk.db.test.ts`
- Modify: `src/features/questions/_internal/notify.ts`, `src/features/questions/server.ts`, `src/features/questions/worker.ts`

**Interfaces:**
- Consumes: Task 1, Task 2, `transition`, `assignable`, `getQuestionSettings`, `sanitizeHtml` and `toPlainText` from `@/features/articles/draft` (that module exports `sanitizeHtml` today; add `toPlainText` to its export line from `./_internal/html`).
- Produces, from `@/features/questions/server`:

```ts
export interface DeskListItem {
  id: string;
  number: number;
  title: string;
  status: QuestionStatus;
  categoryName: string | null;        // Thai name of the category (the desk reads Thai, like the article list)
  assignedTo: { id: string; name: string } | null;
  createdAt: string;
  /** the moment the question started waiting in its present state: createdAt, assignedAt, answeredAt or closedAt */
  since: string;
  emailFailed: boolean;               // answerEmailStatus === "FAILED"
}
export interface DeskQuestion extends DeskListItem {
  locale: "th" | "en";
  body: string;
  askerName: string;
  askerEmail: string;
  verifiedAt: string | null;
  attachments: Array<{ id: string; fileName: string; size: number }>;
  answerHtml: string | null;          // sanitized
  answeredBy: { id: string; name: string } | null;
  answeredAt: string | null;
  reviewNote: string | null;
  closedReason: CloseReason | null;
  closedNote: string | null;
  closedAt: string | null;
  answerEmailStatus: "NONE" | "PENDING" | "SENT" | "FAILED";
  events: Array<{ id: string; type: string; note: string | null; actorName: string | null; createdAt: string }>;
  /** what this viewer may do now, from transition(): the page draws only these */
  can: { assign: boolean; saveDraft: boolean; submit: boolean; approve: boolean; return: boolean; close: boolean; resend: boolean };
  /** "review": this viewer's submit goes to a supervisor first */
  submitGoesTo: "asker" | "review";
}
listDeskQuestions(user: CurrentUser, query: DeskListQuery): Promise<{ tab: DeskTab; data: DeskListItem[]; meta: { page: number; pageSize: number; total: number; totalPages: number } }>
getDeskQuestion(user: CurrentUser, id: string): Promise<DeskQuestion>                 // 404 when not visible
listAssignees(user: CurrentUser): Promise<Array<{ id: string; name: string; role: Role; open: number }>>   // managers only, else 403
assignQuestion(user, id, assigneeId): Promise<void>
saveDraft(user, id, answerHtml): Promise<void>
submitAnswer(user, id, answerHtml): Promise<{ status: "ANSWERED" | "IN_REVIEW" }>
approveAnswer(user, id, answerHtml?: string): Promise<void>
returnAnswer(user, id, note): Promise<void>
closeQuestion(user, id, input: CloseInput): Promise<void>
resendAnswerEmail(user, id): Promise<void>
countDeskWork(user: { id: string; role: Role }): Promise<number>                      // never throws: 0 on failure
openDeskAttachment(user: CurrentUser, questionId: string, attachmentId: string): Promise<{ fileName; mimeType; size; stream } | null>
recordAnswerEmail(questionId: string, outcome: "sent" | "failed"): Promise<void>
registerAnswerEmailStatus(): void
```

- [ ] **Step 1: Failing db tests**

Create `tests/db/questions-desk.db.test.ts`. Head (mocks, helpers):

```ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));
vi.mock("@/shared/lib/email/email.queue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/lib/email/email.queue")>()),
  enqueueEmail: vi.fn(() => Promise.resolve()),
}));

import {
  approveAnswer, assignQuestion, closeQuestion, countDeskWork, getAskerQuestion, getDeskQuestion, listAssignees, listDeskQuestions,
  openDeskAttachment, recordAnswerEmail, resendAnswerEmail, returnAnswer, saveDraft, submitAnswer,
} from "@/features/questions/server";
import { saveQuestionSettings } from "@/features/settings/server";
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";

const sent = vi.mocked(enqueueEmail);
type RoleName = "USER" | "STAFF" | "SUPERVISOR" | "ADMIN";
const person = async (name: string, role: RoleName, extra: { isActive?: boolean; locale?: "th" | "en" } = {}) => {
  const row = await prisma.user.create({ data: { email: `${name}@example.com`, name, role, emailVerified: true, ...extra } });
  return { id: row.id, name: row.name, email: row.email, role, locale: (extra.locale ?? "th") as "th" | "en" };
};
const question = (data: Partial<Parameters<typeof prisma.question.create>[0]["data"]> = {}) =>
  prisma.question.create({
    data: { status: "OPEN", locale: "th", title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้าง", askerName: "สมชาย", askerEmail: "asker@example.com", verifiedAt: new Date(), ...data } as never,
  });
const statusOf = async (id: string) => (await prisma.question.findUniqueOrThrow({ where: { id } })).status;
const eventsOf = async (id: string) => (await prisma.questionEvent.findMany({ where: { questionId: id }, orderBy: { createdAt: "asc" } })).map((e) => e.type);
const templatesTo = (address: string) => sent.mock.calls.filter(([job]) => job.to === address).map(([job]) => job.template);
const review = (answerReview: boolean) => saveQuestionSettings({ questionMode: "OPEN", answerReview });

beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
  await review(false);
  sent.mockReset();
  sent.mockImplementation(() => Promise.resolve());
});
afterAll(async () => {
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});
```

Write one `it` for each line below (the name is the line; assert exactly what it says):

**assign**
1. a supervisor assigns an OPEN question: status `ASSIGNED`, `assignedToId`, `assignedById`, `assignedAt` set, event `ASSIGNED` with the supervisor as actor, the assignee gets `question-assigned` in the assignee's own language with `url` `${APP_URL}/admin/questions/<id>` and `note: null`.
2. a supervisor who assigns to themself gets no email.
3. reassigning an `IN_REVIEW` question keeps `answerHtml`, `answeredById` and `reviewNote`, and sets `ASSIGNED`.
4. refuses an assignee who is a USER, is inactive, or does not exist: 422 `ASSIGNEE_INVALID`, nothing changes.
5. a STAFF member cannot assign: 404 for a question that is not theirs, 403 for one assigned to them.
6. refuses to assign an `ANSWERED` or `CLOSED` question: 409 `QUESTION_CONFLICT`.
7. of two assignments at the same moment (`Promise.allSettled`) to different people, both may succeed in turn but the row ends consistent: `assignedToId` equals the actor's choice recorded in the last `ASSIGNED` event; no error other than `QUESTION_CONFLICT`.

**draft and submit**
8. the assignee saves a draft: `answerHtml` is stored sanitized (`<p onclick="x()">a</p><script>1</script>` → `<p>a</p>`), status stays, no event, no email.
9. nobody else saves a draft: another STAFF gets 404, a supervisor who is not the assignee gets 403.
10. with review off, a STAFF assignee's submit: status `ANSWERED`, `answeredById` the assignee, `answeredAt` set, `answerEmailStatus` `PENDING`, event `ANSWERED`, the asker gets `question-answered` in the question's language carrying `questionId`, sanitized `answerHtml`, its plain text, and the asker link `${APP_URL}/th/questions/<id>.<sig>`.
11. with review on, a STAFF assignee's submit: status `IN_REVIEW`, `answeredById` set, `answeredAt` null, `answerEmailStatus` `NONE`, event `SUBMITTED`, every active supervisor gets `question-review`, the asker gets nothing.
12. with review on, a SUPERVISOR assignee's submit goes straight to `ANSWERED`.
13. refuses an answer without text (`<p> </p>`, `""`): 422 `ANSWER_REQUIRED`, status unchanged.
14. of two submits at the same moment, one succeeds and one gets 409; exactly one `ANSWERED` event and one email.
15. when the answer email cannot be queued (`sent.mockRejectedValueOnce`), the question is still `ANSWERED`, `answerEmailStatus` is `FAILED`, and an `EMAIL_FAILED` event is written.

**review**
16. approve: status `ANSWERED`, `answeredById` unchanged (the writer), `answeredAt` set, event `ANSWERED` with the supervisor as actor, the asker gets `question-answered`; with `answerHtml` passed, the stored answer is the corrected, sanitized one.
17. return: status `ASSIGNED`, `reviewNote` set, event `RETURNED` with the note, the assignee gets `question-assigned` with the note; the asker gets nothing.
18. a STAFF member cannot approve or return their own question in review: 403.
19. approve and return at the same moment: one wins, the other gets 409.

**close**
20. close an OPEN question with `notify: true` and a note: status `CLOSED`, `closedReason`, `closedNote`, `closedById`, `closedAt`, `answerEmailStatus` `PENDING`, event `CLOSED`, the asker gets `question-closed` with the note and `questionId`.
21. close with `notify: false`: no email, `answerEmailStatus` `NONE`.
22. closing a `PENDING_VERIFY` question never emails, even with `notify: true` (`answerEmailStatus` `NONE`).
23. an `ANSWERED` question cannot be closed: 409. A STAFF member cannot close: 403 on their own, 404 on another.
24. the asker's page (`getAskerQuestion`) shows `closedNote` only when the asker was told: after 20 → the note; after 21 → null.

**email status**
25. `recordAnswerEmail(id, "sent")` turns `PENDING` into `SENT`; `"failed"` turns `PENDING` into `FAILED` and writes `EMAIL_FAILED`; neither touches a question whose status is `NONE` or already `SENT`.
26. resend: only when `FAILED` (else 409 `QUESTION_CONFLICT`), only a manager (STAFF: 403 on their own answered question), sets `PENDING`, writes `EMAIL_RESENT`, queues `question-answered` for an `ANSWERED` question and `question-closed` for a `CLOSED` one.

**reading**
27. `getDeskQuestion`: a supervisor sees the asker's name and address, the body, attachments, events with actor names, `can` flags matching the state (OPEN → only `assign` and `close` for a supervisor); a STAFF member gets 404 for a question that is not theirs and for an id that does not exist or is not a uuid; `submitGoesTo` is `"review"` for STAFF when review is on.
28. `listDeskQuestions`: each manager tab lists its status; `mine` lists ASSIGNED and IN_REVIEW of the viewer; STAFF asking for `open` gets their default tab `mine`; `q` finds by a part of the title (case-insensitive) and by `#<number>` or `<number>`; 20 per page, oldest first in waiting tabs (`open`, `answering`, `review`, `mine`), newest first in `answered`, `closed`, `mineAnswered`; `unverified` lists `PENDING_VERIFY` in the open tab; `PENDING_VERIFY` appears in no other list.
29. `countDeskWork`: supervisor = OPEN + IN_REVIEW + ASSIGNED to self; STAFF = ASSIGNED to self; USER = 0.
30. `listAssignees`: active STAFF, SUPERVISOR and ADMIN with the number of ASSIGNED questions each holds, sorted by that number then name; a STAFF caller gets 403.
31. `openDeskAttachment`: a supervisor gets the file; a STAFF member who is not on the question gets null; an attachment of another question gets null.

For 31 create the attachment through `createQuestion` from plan 2B (anonymous, one PNG upload), then set the status by `prisma.question.update`.

Run: `npx tsc --noEmit` → FAIL (service missing).

- [ ] **Step 2: `desk.types.ts`**

The two interfaces of the Interfaces block above, verbatim, importing `QuestionStatus` from `./transitions` and `CloseReason` from `./desk.validation`.

- [ ] **Step 3: `notify.ts` gains the desk and asker emails**

Refactor without changing what plan 2B's tests see:

```ts
/** Tell the desk (supervisors, else admins) about a question with one of the two desk templates. Never throws. */
export async function notifyDesk(template: "question-new" | "question-review", question: { id: string; number: number; title: string }): Promise<void>

/** `question-assigned` to the new assignee (also after a return, with the note). Never throws. Not sent to `skipUserId` (who assigned to themself). */
export async function notifyAssignee(question: { id: string; number: number; title: string }, assigneeId: string, note: string | null, skipUserId: string | null): Promise<void>

/**
 * The email owed to the asker: the answer, or the closing notice. Throws when it cannot be queued (the caller marks
 * the question FAILED). Carries `questionId`, so the queue reports its outcome.
 */
export async function sendAskerResult(question: {
  id: string; number: number; title: string; locale: Locale; askerEmail: string;
  status: "ANSWERED" | "CLOSED"; answerHtml: string | null; closedNote: string | null;
}, ref: string): Promise<void>
```

`notifyQuestionOpen` keeps its signature and now calls `notifyDesk("question-new", …)` for the desk half. `sendAskerResult` builds `question-answered` with `answerHtml: sanitizeHtml(question.answerHtml ?? "")` and `answerText: toPlainText(...)`, or `question-closed` with `note: question.closedNote`. All emails use `siteNameOf(await getSettings(), <recipient's locale>)`. Log failures with the question id and the error name only.

- [ ] **Step 4: `email-status.ts`**

```ts
import "server-only";
import { setEmailOutcomeHandler } from "@/shared/lib/email/email.queue";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";

/**
 * What became of the email owed to the asker (spec 2 §10). Only a PENDING status moves: a resend that was queued
 * after an old job's late report is not overwritten by it.
 */
export async function recordAnswerEmail(questionId: string, outcome: "sent" | "failed"): Promise<void> {
  if (outcome === "sent") {
    await prisma.question.updateMany({ where: { id: questionId, answerEmailStatus: "PENDING" }, data: { answerEmailStatus: "SENT" } });
    return;
  }
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.question.updateMany({ where: { id: questionId, answerEmailStatus: "PENDING" }, data: { answerEmailStatus: "FAILED" } });
    if (count === 1) await tx.questionEvent.create({ data: { questionId, type: "EMAIL_FAILED" } });
  });
  logger.warn("asker email failed", { component: "questions", questionId });
}

let registered = false;

/** Listen for the outcome of asker emails. Called by the desk service (web) and by the worker; safe to call again. */
export function registerAnswerEmailStatus(): void {
  if (registered) return;
  registered = true;
  setEmailOutcomeHandler((job, outcome) => (job.questionId ? recordAnswerEmail(job.questionId, outcome) : undefined));
}
```

`src/features/questions/worker.ts`: export `registerAnswerEmailStatus` too, and in the root `worker.ts` call it before `startEmailWorker()`:

```ts
  const { registerAnswerEmailStatus, startQuestionSweep } = await import("@/features/questions/worker");
  registerAnswerEmailStatus();
```

`email-status.ts` imports only shared code, so the worker's import chain stays free of Portal components.

- [ ] **Step 5: `desk.service.ts`**

Structure (write it in full; the rules are fixed here):

```ts
import "server-only";
// imports: sanitizeHtml, toPlainText from "@/features/articles/draft"; CurrentUser type from "@/features/auth/server";
// Role from "@/features/auth/roles"; getQuestionSettings from "@/features/settings/server"; prisma, logger, AppError, errors;
// getFileStore; transition, assignable, QuestionAction; canSeeQuestion, deskTabWhere, defaultDeskTab, isQuestionManager;
// notifyDesk, notifyAssignee, sendAskerResult; refOfQuestion from "./ask.service"; registerAnswerEmailStatus.

registerAnswerEmailStatus();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const conflict = () => new AppError("QUESTION_CONFLICT", "มีผู้ดำเนินการกับคำถามนี้ไปแล้ว กรุณาโหลดหน้าใหม่", 409);

/** The row every action starts from. 404 when it does not exist or this person may not see it. */
async function load(user: CurrentUser, id: string) {
  if (!UUID.test(id)) throw errors.notFound();
  const row = await prisma.question.findUnique({ where: { id }, select: { id: true, number: true, title: true, locale: true, askerEmail: true, status: true, assignedToId: true, answeredById: true, answerHtml: true, answerEmailStatus: true, closedNote: true } });
  if (!row || !canSeeQuestion(user, row)) throw errors.notFound();
  return row;
}

/** transition() decides; a refusal becomes 403 or 409. */
function next(row: { status: QuestionStatus; assignedToId: string | null }, action: QuestionAction, user: CurrentUser, answerReview: boolean): QuestionStatus {
  const result = transition(row, action, { id: user.id, role: user.role }, { answerReview });
  if (result.ok) return result.next;
  throw result.reason === "forbidden" ? errors.forbidden() : conflict();
}
```

Every mutating function follows the same five steps: `load` → `next` → one `prisma.$transaction` with `updateMany({ where: { id, status: row.status, ...(guard) }, data })` and, when `count === 1`, the `questionEvent.create`; `count !== 1` → `throw conflict()` → after the transaction, emails (never inside it) → one `logger.info("question <action>", { component: "questions", questionId, actorId })`.

The guard adds `assignedToId: row.assignedToId` for `saveDraft`, `submit`, `approve` and `return`, so a reassignment that slipped in between also makes a conflict.

Per action:

- `assignQuestion`: the assignee is read first (`id`, `role`, `isActive`); `!assignable(...)` or not found → `AppError("ASSIGNEE_INVALID", "ผู้ตอบที่เลือกไม่พร้อมรับงาน", 422)`. Data: `status: "ASSIGNED", assignedToId, assignedById: user.id, assignedAt: now`. Event `ASSIGNED`, actor the user. Then `notifyAssignee(row, assigneeId, null, user.id)`.
- `saveDraft`: `next(row, "saveDraft", …)`; data `{ answerHtml: sanitizeHtml(html) }`; no event.
- `submitAnswer`: `const html = sanitizeHtml(input)`; `toPlainText(html).trim() === ""` → `AppError("ANSWER_REQUIRED", "กรุณาเขียนคำตอบก่อนส่ง", 422)`. `const to = next(row, "submit", user, settings.answerReview)`. If `to === "ANSWERED"`: data `{ status, answerHtml: html, answeredById: user.id, answeredAt: now, answerEmailStatus: "PENDING" }`, event `ANSWERED`; then `deliver(question)`. If `IN_REVIEW`: data `{ status, answerHtml: html, answeredById: user.id }`, event `SUBMITTED`; then `notifyDesk("question-review", row)`.
- `approveAnswer`: html is `sanitizeHtml(input ?? row.answerHtml ?? "")`, same emptiness check; data `{ status: "ANSWERED", answerHtml: html, answeredAt: now, answerEmailStatus: "PENDING" }`; event `ANSWERED`; then `deliver`.
- `returnAnswer`: data `{ status: "ASSIGNED", reviewNote: note }`; event `RETURNED` with `note`; then `notifyAssignee(row, row.assignedToId, note, null)` when there is an assignee.
- `closeQuestion`: `const tell = input.notify && row.status !== "PENDING_VERIFY"`; data `{ status: "CLOSED", closedReason, closedNote: input.note ?? null, closedById: user.id, closedAt: now, answerEmailStatus: tell ? "PENDING" : "NONE" }`; event `CLOSED` with `note: input.reason`; then `if (tell) deliver(...)`.
- `resendAnswerEmail`: `load`; not a manager → 403; `updateMany({ where: { id, answerEmailStatus: "FAILED", status: { in: ["ANSWERED", "CLOSED"] } }, data: { answerEmailStatus: "PENDING" } })` + event `EMAIL_RESENT` in one transaction; zero rows → `conflict()`; then `deliver`.
- `deliver(id)`: reads the fresh row (`id, number, title, locale, askerEmail, status, answerHtml, closedNote`), calls `sendAskerResult(row, refOfQuestion(id))` in a try; on any error: `recordAnswerEmail(id, "failed")` (which writes `FAILED` and the event) and one `logger.error` with the question id and the error name. `deliver` never throws: the answer is stored whatever the mail queue does (spec §10, §11).

Reading:

- `getDeskQuestion`: `load`-like read with everything `DeskQuestion` needs (category Thai name, `assignedTo`/`answeredBy` `{id,name}`, attachments ordered by `createdAt`, events ordered by `createdAt` with `actor: { select: { name: true } }`). `answerHtml` is returned sanitized. `can.*` come from `transition(row, action, user, settings).ok` for `assign`, `saveDraft`, `submit`, `approve`, `return`, `close`; `can.resend = isQuestionManager(user.role) && answerEmailStatus === "FAILED"`. `submitGoesTo` is `"review"` when `transition(row, "submit", …)` is ok with `next === "IN_REVIEW"`, and also, for a question the viewer cannot submit, when `settings.answerReview && user.role === "STAFF"`.
- `listDeskQuestions`: `const tab = query.tab && deskTabWhere(query.tab, user, query.unverified) ? query.tab : defaultDeskTab(user.role)`; a role without tabs → `errors.forbidden()`. `where = { AND: [deskTabWhere(tab, user, query.unverified), search] }`. Search: `q` stripped of a leading `#`; when what is left is all digits and fits an int → `{ OR: [{ number }, { title: { contains: q, mode: "insensitive" } }] }`, else `{ title: { contains, mode: "insensitive" } }`. Order: `createdAt asc` for `open`, `answering`, `review`, `mine`; `answeredAt desc` for `answered`, `mineAnswered`; `closedAt desc` for `closed`. `since`: `closedAt ?? answeredAt ?? assignedAt ?? createdAt` chosen by status (`OPEN`/`PENDING_VERIFY` → `createdAt`; `ASSIGNED`/`IN_REVIEW` → `assignedAt ?? createdAt`; `ANSWERED` → `answeredAt`; `CLOSED` → `closedAt`). `count` and `findMany` run together; `pageSize` is `DESK_PAGE_SIZE`.
- `countDeskWork`: inside try/catch (log a warning, answer 0, like `countAiDrafts`). Manager: `count({ where: { OR: [{ status: { in: ["OPEN", "IN_REVIEW"] } }, { status: "ASSIGNED", assignedToId: user.id }] } })`. STAFF: `count({ where: { status: "ASSIGNED", assignedToId: user.id } })`. Others: 0.
- `listAssignees`: not a manager → `errors.forbidden()`. Users with `isActive` and role in STAFF, SUPERVISOR, ADMIN; `open` from one `groupBy({ by: ["assignedToId"], where: { status: "ASSIGNED" }, _count: true })`; sorted by `open` ascending, then name.
- `openDeskAttachment`: uuid checks → null; question read with `assignedToId`, `answeredById`; `!canSeeQuestion` → null; then the same lookup as `openAskerAttachment` of plan 2B (extract the shared part of that function into a private `openAttachment(questionId, attachmentId)` in `ask.service.ts` and call it from both).

`getAskerQuestion` (plan 2B, `ask.service.ts`) gains `closedNote: string | null` on `AskerQuestion`: the stored note when `status === "CLOSED"` and `answerEmailStatus !== "NONE"`, else null.

`src/features/questions/server.ts`, add the exports of the Interfaces block (functions from `desk.service`, `recordAnswerEmail` and `registerAnswerEmailStatus` from `email-status`, the two types).

Run: `npx tsc --noEmit && npm run test:db` → the 31 new tests pass, everything else stays green.

- [ ] **Step 6: Commit**

```bash
npx eslint src tests && npx vitest run
git add src tests worker.ts
git commit -m "feat(2C): the desk service: assign, draft, submit, review, close, resend, with one conditional update and one event each

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The desk API, and questions of staff who leave

**Files:**
- Create: `src/app/api/v1/admin/questions/route.ts` (GET list), `[id]/route.ts` (GET one), `[id]/assign/route.ts`, `[id]/draft/route.ts`, `[id]/submit/route.ts`, `[id]/approve/route.ts`, `[id]/return/route.ts`, `[id]/close/route.ts`, `[id]/resend-email/route.ts`, `[id]/attachments/[attachmentId]/route.ts`, `assignees/route.ts`, `src/features/questions/_internal/release.ts`, `src/features/questions/staff-exit.ts`, `tests/db/questions-desk-api.db.test.ts`, `tests/db/questions-release.db.test.ts`
- Modify: `src/app/api/v1/admin/users/[id]/route.ts`, `src/features/auth/_internal/auth.ts`

**Interfaces:**
- Consumes: Task 3.
- Produces: `releaseQuestionsOf(userId: string): Promise<number>` from `@/features/questions/staff-exit` (the number of questions returned to `OPEN`).

| Method and path | Body | Service | Answer |
|---|---|---|---|
| `GET /api/v1/admin/questions?tab=&q=&page=&unverified=` | | `listDeskQuestions` | `okList(data, { ...meta, tab })` |
| `GET /api/v1/admin/questions/[id]` | | `getDeskQuestion` | `ok(question)` |
| `GET /api/v1/admin/questions/assignees` | | `listAssignees` | `ok({ assignees })` |
| `POST …/[id]/assign` | `assignInput` | `assignQuestion` | `okEmpty()` |
| `PUT …/[id]/draft` | `draftInput` | `saveDraft` | `okEmpty()` |
| `POST …/[id]/submit` | `submitInput` | `submitAnswer` | `ok({ status })` |
| `POST …/[id]/approve` | `approveInput` | `approveAnswer` | `okEmpty()` |
| `POST …/[id]/return` | `returnInput` | `returnAnswer` | `okEmpty()` |
| `POST …/[id]/close` | `closeInput` | `closeQuestion` | `okEmpty()` |
| `POST …/[id]/resend-email` | none | `resendAnswerEmail` | `okEmpty()` |
| `GET …/[id]/attachments/[attachmentId]` | | `openDeskAttachment` | `fileDownloadResponse` or 404 |

Every route: `requireRole(STAFF_ROLES, request.headers)`; the mutating ones call `assertSameOrigin` first and read the body with `readJson` (`resend-email` reads no body). GET list parses `deskListQuery.parse(cleanQuery(searchParams))` (`cleanQuery` from `@/features/articles/server`, as the search route does).

- [ ] **Step 1: Failing API tests**

`tests/db/questions-desk-api.db.test.ts`, with `signedIn(role)` and `apiRequest` / `ctx` from `tests/db/content-helpers.ts` (the email queue mocked as in Task 3). Cases, one `it` each:

1. every route answers 401 without a session and 403 to a signed-in USER (loop over the table; a GET list for USER is 403).
2. every mutating route answers 403 for another Origin and for none.
3. a STAFF member: list → only their tabs' data; GET of another's question → 404; `assign` on their own question → 403; `close` on their own → 403; `assignees` → 403; `draft`, `submit` on their own ASSIGNED question → 200.
4. a supervisor walks one question through the API: assign to a STAFF member → that member saves a draft, submits (review on) → `{ status: "IN_REVIEW" }` → supervisor returns with a note → member submits again → supervisor approves → GET shows `ANSWERED`, the events in order `ASSIGNED, SUBMITTED, RETURNED, SUBMITTED, ANSWERED`.
5. bad bodies answer 422: `assign` without `assigneeId`, `return` with an empty note, `close` with an unknown reason, `submit` with `answerHtml` over 100,000 characters; malformed JSON answers 400.
6. the second of two `submit` calls answers 409 with code `QUESTION_CONFLICT`.
7. the attachment route serves the file to a supervisor with `Content-Disposition: attachment…` and `nosniff`; a STAFF member who is not on the question gets 404; an anonymous caller gets 401.
8. an unknown id and a malformed id both answer 404 on every `[id]` route.

Run → FAIL.

- [ ] **Step 2: The routes**

Each file is this shape (here `submit`):

```ts
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { submitAnswer, submitInput } from "@/features/questions/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

/** Spec 2 §5: the assignee sends the answer; with review on, a STAFF member's answer waits for a supervisor. */
export async function POST(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    const { answerHtml } = submitInput.parse(await readJson(request));
    return ok(await submitAnswer(user, id, answerHtml));
  } catch (error) {
    return handleApiError(error);
  }
}
```

The attachment route:

```ts
export async function GET(request: Request, { params }: Ctx) {
  try {
    const user = await requireRole(STAFF_ROLES, request.headers);
    const { id, attachmentId } = await params;
    const file = await openDeskAttachment(user, id, attachmentId);
    if (!file) throw errors.notFound();
    return fileDownloadResponse(file);
  } catch (error) {
    return handleApiError(error);
  }
}
```

`assignees/route.ts` is a static segment beside `[id]`: Next prefers the static one. Check `handleApiError` answers an `AppError` with its own status and code (`QUESTION_CONFLICT` → 409, `ASSIGNEE_INVALID` → 422).

Run: the API tests pass.

- [ ] **Step 3: Failing tests for staff who leave**

`tests/db/questions-release.db.test.ts` (email queue mocked):

1. `releaseQuestionsOf(userId)`: the member's `ASSIGNED` questions become `OPEN` with `assignedToId`, `assignedById`, `assignedAt` null and an `UNASSIGNED` event (actor null); their draft stays; their `IN_REVIEW`, `ANSWERED` and `CLOSED` questions are untouched; answers the number released; the desk gets one `question-new` per released question and the asker gets nothing.
2. calling it again releases nothing and sends nothing.
3. through the admin users API (`PATCH /api/v1/admin/users/[id]`): closing the account (`isActive: false`) releases; lowering to `USER` releases; raising STAFF to SUPERVISOR, or reopening, releases nothing.
4. deleting one's own account as a STAFF member (the better-auth `deleteUser` flow as `tests/db/account-api.db.test.ts` drives it): the member's ASSIGNED questions are `OPEN` afterwards with an `UNASSIGNED` event, not `ASSIGNED` with a null assignee.

Run → FAIL.

- [ ] **Step 4: `release.ts` and `staff-exit.ts`**

`_internal/release.ts`:

```ts
import "server-only";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { notifyDesk } from "./notify";

/**
 * A member of staff left the desk (account closed, lowered to USER, or about to be deleted): what they were answering
 * goes back to OPEN for a supervisor to hand out again (spec 2 §5). The draft stays. Questions in review stay where
 * they are: a supervisor already has them. The desk is told; the asker is not.
 */
export async function releaseQuestionsOf(userId: string): Promise<number> {
  const released = await prisma.$transaction(async (tx) => {
    const rows = await tx.question.findMany({ where: { assignedToId: userId, status: "ASSIGNED" }, select: { id: true, number: true, title: true } });
    const done: typeof rows = [];
    for (const row of rows) {
      const { count } = await tx.question.updateMany({
        where: { id: row.id, status: "ASSIGNED", assignedToId: userId },
        data: { status: "OPEN", assignedToId: null, assignedById: null, assignedAt: null },
      });
      if (count === 1) {
        await tx.questionEvent.create({ data: { questionId: row.id, type: "UNASSIGNED" } });
        done.push(row);
      }
    }
    return done;
  });
  for (const question of released) await notifyDesk("question-new", question);
  if (released.length > 0) logger.info("questions released", { component: "questions", userId, released: released.length });
  return released.length;
}
```

`src/features/questions/staff-exit.ts`:

```ts
import "server-only";

/**
 * A small public module for the two places an account leaves the staff: the admin users route, and account deletion
 * in the auth feature (which imports it dynamically, inside the function, so that no module-load cycle forms:
 * this module reaches the settings feature through notify.ts).
 */
export { releaseQuestionsOf } from "./_internal/release";
```

- `src/app/api/v1/admin/users/[id]/route.ts`: after `const user = await updateUser(...)`, `if (!user.isActive || user.role === "USER") await releaseQuestionsOf(user.id);` then `return ok(user)`. Import from `@/features/questions/staff-exit`.
- `src/features/auth/_internal/auth.ts`, in `beforeDelete`, after `closeAdminBeforeDelete(user.id)` and before `deleteQuestionsOfUser(user.id)`:

```ts
          // What this person was answering goes back to the desk before the row is gone (spec 2 §5); a dynamic import,
          // because the questions feature's notifier reaches features that import auth.
          const { releaseQuestionsOf } = await import("@/features/questions/staff-exit");
          await releaseQuestionsOf(user.id);
```

Check with `npx tsc --noEmit` and by running the whole db suite that no import cycle breaks module loading (a cycle shows as `undefined is not a function` at import time).

Run: `npx tsc --noEmit && npm run test:db` → all green.

- [ ] **Step 5: Commit**

```bash
npx eslint src tests && npx vitest run
git add src tests
git commit -m "feat(2C): the desk API; questions of staff who leave go back to the desk

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The menu entry and the question list

**Files:**
- Create: `src/app/admin/questions/page.tsx`, `src/features/questions/components/admin/question-status-chip.tsx`
- Modify: `src/features/auth/_internal/admin-nav.ts`, `admin-nav.test.ts`, `src/features/auth/components/admin/admin-nav-list.tsx`, `admin-frame.tsx`, `src/app/admin/layout.tsx`, `src/shared/lib/i18n/messages/admin.ts`, `src/shared/lib/i18n/messages/questions.ts`, `src/features/questions/index.ts`

- [ ] **Step 1: The menu (test first)**

`admin-nav.test.ts`: add that the content group lists `/admin/articles`, `/admin/questions`, `/admin/categories` in that order, that the questions entry has `badge: "questions"` and icon `"questions"`, and that STAFF sees it.

`admin-nav.ts`: `AdminNavIcon` gains `"questions"`; `badge?: "aiDrafts" | "questions"`; the entry `{ href: "/admin/questions", key: "admin.nav.questions", icon: "questions", badge: "questions" }` after articles.

`admin-nav-list.tsx`: takes `questionCount: number` beside `aiDrafts`; maps the icon `"questions"` to lucide `MessageCircleQuestion`; draws the badge for `item.badge === "questions"` with `badgeText(questionCount)` and a screen-reader text `t("admin.nav.questionsWaiting", { n: questionCount })`, in the same markup as the AI-draft badge. `AdminFrame` takes `questionCount` and passes it to both places it renders `AdminNavList`.

`src/app/admin/layout.tsx`: `const questionCount = staff.ok ? await countDeskWork(staff.user) : 0;` (import from `@/features/questions/server`) and pass it. Extend the layout's comment: the count is as fresh as the last full load or `router.refresh()`.

Messages in `admin.ts`: `"admin.nav.questions": { th: "คำถาม", en: "Questions" }`, `"admin.nav.questionsWaiting": { th: "{n} คำถามรอคุณดำเนินการ", en: "{n} questions waiting for you" }`.

- [ ] **Step 2: Messages of the list**

Append to `questions.ts` (keys `desk.*`):

```ts
  "desk.title": { th: "คำถาม", en: "Questions" },
  "desk.tabs.label": { th: "กลุ่มคำถาม", en: "Question groups" },
  "desk.tab.open": { th: "รอมอบหมาย", en: "To assign" },
  "desk.tab.answering": { th: "กำลังตอบ", en: "Being answered" },
  "desk.tab.review": { th: "รอตรวจ", en: "To review" },
  "desk.tab.answered": { th: "ตอบแล้ว", en: "Answered" },
  "desk.tab.closed": { th: "ปิดแล้ว", en: "Closed" },
  "desk.tab.mine": { th: "งานของฉัน", en: "My work" },
  "desk.tab.mineAnswered": { th: "ที่ฉันตอบแล้ว", en: "Answered by me" },
  "desk.search.label": { th: "ค้นหาคำถาม", en: "Search questions" },
  "desk.search.placeholder": { th: "หัวข้อ หรือเลขอ้างอิง เช่น #12", en: "Subject, or a reference such as #12" },
  "desk.search.submit": { th: "ค้นหา", en: "Search" },
  "desk.filter.unverified": { th: "ยังไม่ยืนยันอีเมล", en: "Email not confirmed" },
  "desk.filter.verified": { th: "ยืนยันอีเมลแล้ว", en: "Email confirmed" },
  "desk.col.number": { th: "เลขอ้างอิง", en: "Ref." },
  "desk.col.title": { th: "หัวข้อ", en: "Subject" },
  "desk.col.category": { th: "หมวดหมู่", en: "Category" },
  "desk.col.assignee": { th: "ผู้ตอบ", en: "Assignee" },
  "desk.col.since": { th: "ตั้งแต่", en: "Since" },
  "desk.noCategory": { th: "ไม่ระบุ", en: "None" },
  "desk.noAssignee": { th: "ยังไม่มอบหมาย", en: "Not assigned" },
  "desk.emailFailed": { th: "อีเมลถึงผู้ถามล้มเหลว", en: "Email to the asker failed" },
  "desk.empty": { th: "ไม่มีคำถามในกลุ่มนี้", en: "No questions in this group." },
  "desk.pager.label": { th: "หน้าของรายการคำถาม", en: "Pages of the question list" },
  "desk.pager.prev": { th: "ก่อนหน้า", en: "Previous" },
  "desk.pager.next": { th: "ถัดไป", en: "Next" },
  "desk.pager.at": { th: "หน้า {page} จาก {total}", en: "Page {page} of {total}" },
  "desk.status.PENDING_VERIFY": { th: "รอยืนยันอีเมล", en: "Email not confirmed" },
  "desk.status.OPEN": { th: "รอมอบหมาย", en: "To assign" },
  "desk.status.ASSIGNED": { th: "กำลังตอบ", en: "Being answered" },
  "desk.status.IN_REVIEW": { th: "รอตรวจ", en: "In review" },
  "desk.status.ANSWERED": { th: "ตอบแล้ว", en: "Answered" },
  "desk.status.CLOSED": { th: "ปิดแล้ว", en: "Closed" },
```

- [ ] **Step 3: The status chip and the page**

`question-status-chip.tsx` (a plain component, no `"use client"`): `<span className={CLASS[status]}>{label}</span>` with `PENDING_VERIFY: "st off"`, `OPEN: "st warn"`, `ASSIGNED: "st info"`, `IN_REVIEW: "st warn"`, `ANSWERED: "st ok"`, `CLOSED: "st off"`. Export from `index.ts`.

`src/app/admin/questions/page.tsx` follows `src/app/admin/articles/page.tsx` (read it first; same classes `dt-tools`, `dt-wrap`, `dt`, `pager`, `btn-sm`, `field`, `input`):

- `const user = await requireStaffPage("/admin/questions");` then `listDeskQuestions(user, query)` with `deskListQuery.safeParse(cleanQuery(await searchParams))`, falling back to `deskListQuery.parse({})` on a bad query.
- Tabs: `<nav className="tabs" aria-label={t("desk.tabs.label")}>` with one `<Link className={tab === current ? "tab on" : "tab"} aria-current={tab === current ? "page" : undefined} href="/admin/questions?tab=…">` per `deskTabsFor(user.role)`.
- Tools row: a GET form with a hidden `tab`, the search input (`name="q"`, labelled by `desk.search.label`, placeholder) and a submit button; in the `open` tab also a link that toggles `unverified=1` (`desk.filter.unverified` / `desk.filter.verified`, `aria-pressed` is not for links: render it as a link whose text names where it leads).
- Table columns: reference (`#{number}`, a link to `/admin/questions/<id>` with `data-testid="question-row-<number>"`), subject (with the `QuestionStatusChip` below it only in the `mine` tab, where two statuses mix, and an `st bad` chip `desk.emailFailed` when `emailFailed`), category, assignee, since (date and time, `Asia/Bangkok`, like the article list).
- Empty state row `desk.empty`; pager like the article list, keeping `tab`, `q` and `unverified` in the links.
- `export const dynamic = "force-dynamic"` is not needed: the page reads cookies through the guard.

- [ ] **Step 4: Checks and commit**

Run: `npx tsc --noEmit && npx eslint src && npx vitest run` → clean (nav test, message test, type-scale test).

```bash
git add src
git commit -m "feat(2C): the Questions menu entry with its count, and the question list with tabs and search

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: The question page

**Files:**
- Create: `src/app/admin/questions/[id]/page.tsx`, `src/features/articles/editor.ts`, `src/features/questions/components/admin/question-desk.tsx` (client: the action panels), `question-timeline.tsx`, `desk-api.ts`, `desk-api.test.ts`
- Modify: `src/shared/lib/i18n/messages/questions.ts`, `src/features/questions/index.ts`, `src/app/[locale]/questions/[ref]/page.tsx` (the closing note)

**Interfaces:**
- Consumes: `DeskQuestion` (Task 3), the routes (Task 4), `RichTextEditor` (articles).
- Produces: `QuestionDesk`, `QuestionTimeline` from `@/features/questions`.

- [ ] **Step 1: The editor as a public module**

`src/features/articles/editor.ts`:

```ts
"use client";

/**
 * The rich text editor, for other features that let staff write HTML (the answer to a question, spec 2 §8). A module
 * of its own, so that importing it does not pull the articles barrel, and so that callers can load it lazily.
 */
export { RichTextEditor } from "./components/admin/rich-text-editor";
```

- [ ] **Step 2: The client's error map (test first)**

`desk-api.test.ts`: `deskErrorKey(new ApiCallError("QUESTION_CONFLICT", 409))` is `"desk.error.conflict"`; `ASSIGNEE_INVALID` → `"desk.error.assignee"`; `ANSWER_REQUIRED` → `"desk.error.answerRequired"`; `VALIDATION_ERROR` → `"desk.error.validation"`; `FORBIDDEN` and `UNAUTHORIZED` → `"desk.error.forbidden"`; `NOT_FOUND` → `"desk.error.notFound"`; `NETWORK` → `"desk.error.network"`; anything else → `"desk.error.generic"`. Add a test like plan 2B's `portal-keys.test.ts` that every `desk.*` key used in `src/features/questions/components/admin/*.tsx`, in the two admin pages and in the map exists in the messages.

`desk-api.ts`: `export { adminFetch } from "@/shared/lib/http/admin-fetch";`, the map, `deskErrorKey(error)`, and `const API = "/api/v1/admin/questions"`.

- [ ] **Step 3: Messages of the page**

Append to `questions.ts`:

```ts
  "desk.back": { th: "กลับไปรายการคำถาม", en: "Back to the questions" },
  "desk.q.title": { th: "คำถาม #{number}", en: "Question #{number}" },
  "desk.q.asker": { th: "ผู้ถาม", en: "Asker" },
  "desk.q.asked": { th: "ส่งเมื่อ", en: "Sent" },
  "desk.q.unverified": { th: "ผู้ถามยังไม่ยืนยันอีเมล", en: "The asker has not confirmed the email address." },
  "desk.q.category": { th: "หมวดหมู่", en: "Category" },
  "desk.q.assignee": { th: "ผู้ตอบ", en: "Assignee" },
  "desk.q.body": { th: "รายละเอียด", en: "Details" },
  "desk.q.files": { th: "ไฟล์แนบ", en: "Attachments" },
  "desk.q.language": { th: "ภาษาที่ผู้ถามใช้", en: "The asker's language" },
  "desk.q.privacy": { th: "ข้อมูลของผู้ถามใช้เพื่อตอบคำถามนี้เท่านั้น", en: "The asker's data is for answering this question only." },
  "desk.assign.title": { th: "มอบหมาย", en: "Assign" },
  "desk.assign.label": { th: "ผู้ตอบ", en: "Assignee" },
  "desk.assign.choose": { th: "เลือกผู้ตอบ", en: "Choose an assignee" },
  "desk.assign.option": { th: "{name} ({role}) · งานค้าง {open}", en: "{name} ({role}) · {open} open" },
  "desk.assign.me": { th: "{name} (ตัวฉันเอง) · งานค้าง {open}", en: "{name} (me) · {open} open" },
  "desk.assign.submit": { th: "มอบหมาย", en: "Assign" },
  "desk.assign.change": { th: "เปลี่ยนผู้ตอบ", en: "Change the assignee" },
  "desk.assign.done": { th: "มอบหมายแล้ว", en: "Assigned." },
  "desk.answer.title": { th: "คำตอบ", en: "Answer" },
  "desk.answer.editor": { th: "เนื้อหาคำตอบ", en: "The answer" },
  "desk.answer.returned": { th: "หัวหน้างานส่งกลับพร้อมหมายเหตุ", en: "A supervisor returned this with a note" },
  "desk.answer.saveDraft": { th: "บันทึกร่าง", en: "Save draft" },
  "desk.answer.saved": { th: "บันทึกร่างแล้ว", en: "Draft saved." },
  "desk.answer.submit": { th: "ส่งคำตอบ", en: "Send answer" },
  "desk.answer.submitReview": { th: "ส่งให้หัวหน้างานตรวจ", en: "Send to a supervisor for review" },
  "desk.answer.submitConfirm": { th: "ส่งคำตอบนี้ถึงผู้ถามทางอีเมล? ส่งแล้วแก้ไม่ได้", en: "Send this answer to the asker by email? It cannot be changed afterwards." },
  "desk.answer.submitReviewConfirm": { th: "ส่งคำตอบนี้ให้หัวหน้างานตรวจ?", en: "Send this answer to a supervisor for review?" },
  "desk.answer.sent": { th: "ส่งคำตอบแล้ว", en: "Answer sent." },
  "desk.answer.sentReview": { th: "ส่งให้หัวหน้างานตรวจแล้ว", en: "Sent for review." },
  "desk.answer.waiting": { th: "คำตอบนี้รอหัวหน้างานตรวจ", en: "This answer is waiting for a supervisor's review." },
  "desk.answer.none": { th: "ยังไม่มีคำตอบ", en: "No answer yet." },
  "desk.answer.by": { th: "ตอบโดย {name} เมื่อ {date}", en: "Answered by {name}, {date}" },
  "desk.answer.byUnknown": { th: "ตอบเมื่อ {date}", en: "Answered {date}" },
  "desk.review.title": { th: "ตรวจคำตอบ", en: "Review the answer" },
  "desk.review.approve": { th: "อนุมัติและส่ง", en: "Approve and send" },
  "desk.review.approveConfirm": { th: "อนุมัติและส่งคำตอบนี้ถึงผู้ถาม? ส่งแล้วแก้ไม่ได้", en: "Approve and send this answer to the asker? It cannot be changed afterwards." },
  "desk.review.approved": { th: "อนุมัติและส่งแล้ว", en: "Approved and sent." },
  "desk.review.note": { th: "หมายเหตุถึงผู้ตอบ", en: "Note to the assignee" },
  "desk.review.return": { th: "ส่งกลับ", en: "Return" },
  "desk.review.returned": { th: "ส่งกลับแล้ว", en: "Returned." },
  "desk.review.noteRequired": { th: "กรุณาเขียนหมายเหตุก่อนส่งกลับ", en: "Please write a note before returning." },
  "desk.close.title": { th: "ปิดคำถามโดยไม่ตอบ", en: "Close without an answer" },
  "desk.close.reason": { th: "เหตุผล", en: "Reason" },
  "desk.close.reason.SPAM": { th: "สแปม", en: "Spam" },
  "desk.close.reason.DUPLICATE": { th: "คำถามซ้ำ", en: "Duplicate" },
  "desk.close.reason.OUT_OF_SCOPE": { th: "อยู่นอกขอบเขตงาน", en: "Out of scope" },
  "desk.close.reason.OTHER": { th: "อื่นๆ", en: "Other" },
  "desk.close.note": { th: "ข้อความถึงผู้ถาม (ไม่บังคับ)", en: "Message to the asker (optional)" },
  "desk.close.notify": { th: "แจ้งผู้ถามทางอีเมล", en: "Tell the asker by email" },
  "desk.close.notifyUnverified": { th: "ผู้ถามยังไม่ยืนยันอีเมล ระบบจึงไม่ส่งอีเมลแจ้ง", en: "The asker has not confirmed the address, so no email is sent." },
  "desk.close.submit": { th: "ปิดคำถาม", en: "Close question" },
  "desk.close.confirm": { th: "ปิดคำถามนี้โดยไม่ตอบ? ปิดแล้วเปิดใหม่ไม่ได้", en: "Close this question without an answer? It cannot be reopened." },
  "desk.close.done": { th: "ปิดคำถามแล้ว", en: "Question closed." },
  "desk.close.closedAs": { th: "ปิดด้วยเหตุผล: {reason}", en: "Closed as: {reason}" },
  "desk.close.noteSent": { th: "ข้อความถึงผู้ถาม", en: "Message to the asker" },
  "desk.email.title": { th: "อีเมลถึงผู้ถาม", en: "Email to the asker" },
  "desk.email.NONE": { th: "ไม่มีอีเมลที่ต้องส่ง", en: "No email to send" },
  "desk.email.PENDING": { th: "กำลังส่ง", en: "Sending" },
  "desk.email.SENT": { th: "ส่งแล้ว", en: "Sent" },
  "desk.email.FAILED": { th: "ส่งไม่สำเร็จ ผู้ถามยังไม่ได้รับอีเมล", en: "Not sent: the asker has not received the email" },
  "desk.email.resend": { th: "ส่งอีเมลอีกครั้ง", en: "Send the email again" },
  "desk.email.resent": { th: "ส่งเข้าคิวอีกครั้งแล้ว", en: "Queued again." },
  "desk.timeline.title": { th: "ประวัติ", en: "History" },
  "desk.event.CREATED": { th: "ผู้ถามส่งคำถาม", en: "The asker sent the question" },
  "desk.event.VERIFIED": { th: "ผู้ถามยืนยันอีเมล", en: "The asker confirmed the email address" },
  "desk.event.ASSIGNED": { th: "มอบหมายผู้ตอบ", en: "Assigned" },
  "desk.event.SUBMITTED": { th: "ส่งคำตอบให้ตรวจ", en: "Sent for review" },
  "desk.event.RETURNED": { th: "ส่งกลับให้แก้", en: "Returned" },
  "desk.event.ANSWERED": { th: "ส่งคำตอบถึงผู้ถาม", en: "Answer sent to the asker" },
  "desk.event.CLOSED": { th: "ปิดคำถาม", en: "Closed" },
  "desk.event.UNASSIGNED": { th: "ผู้ตอบออกจากงาน คำถามกลับไปรอมอบหมาย", en: "The assignee left; back to be assigned" },
  "desk.event.EMAIL_FAILED": { th: "อีเมลถึงผู้ถามส่งไม่สำเร็จ", en: "The email to the asker failed" },
  "desk.event.EMAIL_RESENT": { th: "ส่งอีเมลถึงผู้ถามอีกครั้ง", en: "The email to the asker was queued again" },
  "desk.event.CONVERTED": { th: "แปลงเป็นบทความ", en: "Converted to an article" },
  "desk.event.by": { th: "โดย {name}", en: "by {name}" },
  "desk.error.conflict": { th: "มีผู้ดำเนินการกับคำถามนี้ไปแล้ว หน้านี้โหลดข้อมูลล่าสุดให้แล้ว", en: "Someone else acted on this question. The page now shows the latest state." },
  "desk.error.assignee": { th: "ผู้ตอบที่เลือกไม่พร้อมรับงาน", en: "That person cannot take questions." },
  "desk.error.answerRequired": { th: "กรุณาเขียนคำตอบก่อนส่ง", en: "Please write the answer first." },
  "desk.error.validation": { th: "ข้อมูลไม่ถูกต้อง กรุณาตรวจอีกครั้ง", en: "Please check what you entered." },
  "desk.error.forbidden": { th: "คุณไม่มีสิทธิ์ดำเนินการนี้", en: "You may not do this." },
  "desk.error.notFound": { th: "ไม่พบคำถามนี้", en: "This question was not found." },
  "desk.error.network": { th: "เชื่อมต่อไม่ได้ กรุณาลองใหม่", en: "Could not connect. Please try again." },
  "desk.error.generic": { th: "ดำเนินการไม่สำเร็จ กรุณาลองใหม่", en: "That did not work. Please try again." },
  "qtrack.closed.note": { th: "ข้อความจากเจ้าหน้าที่", en: "Message from our staff" },
```

- [ ] **Step 4: The page (server)**

`src/app/admin/questions/[id]/page.tsx`:

- `const user = await requireStaffPage(`/admin/questions/${id}`)`; `getDeskQuestion(user, id)` in a try: an `AppError` with status 404 → `notFound()`.
- `const assignees = question.can.assign ? await listAssignees(user) : []`.
- Layout: a back link (`desk.back`); `<h1 className="text-title font-bold">` with `desk.q.title`; the status chip; then a two-column grid from `lg` (`lg:grid-cols-[minmax(0,1fr)_360px]`).
  - Left: the question card: `<h2 lang={question.locale}>` title; a definition list with asker name, asker email (plain text, `[overflow-wrap:anywhere]`), sent time, category, assignee, the asker's language; `desk.q.unverified` as a `st off` chip when `verifiedAt` is null; the body in `<p className="whitespace-pre-wrap text-reading" lang={question.locale}>` (text, never HTML); attachments as links to `/api/v1/admin/questions/<id>/attachments/<attachmentId>` with sizes; the note `desk.q.privacy`. Below it `<QuestionDesk question={question} assignees={assignees} me={{ id: user.id }} />`.
  - Right: `<QuestionTimeline events={question.events} locale={locale} />`.
- Cards use the class string the settings page uses for its cards (read `src/app/admin/(admin-only)/settings/page.tsx` and the `QuestionSettingsCard`; reuse the same constant or classes).

`question-timeline.tsx` (no `"use client"`): an ordered list, oldest first; each item: `desk.event.<type>`, then `desk.event.by` when `actorName`, the time, and the note for `RETURNED` (the note text) and `CLOSED` (the note is the reason code: show `desk.close.reason.<code>`).

- [ ] **Step 5: `question-desk.tsx` (client)**

One component, panels drawn from `question.can`. State: `answer` (starts as `question.answerHtml ?? ""`), `busy`, `problem` (a message key), `done` (a message key). Every action:

```ts
const act = async (run: () => Promise<unknown>, doneKey: string) => {
  setBusy(true); setProblem(null); setDone(null);
  try {
    await run();
    setDone(doneKey);
    router.refresh();
  } catch (error) {
    setProblem(deskErrorKey(error));
    if (error instanceof ApiCallError && error.status === 409) router.refresh(); // show what the other person did
  } finally {
    setBusy(false);
  }
};
```

The server page passes a fresh `question` after `router.refresh()`; key the component by `question.status + question.assignedTo?.id` in the page so that a status change remounts it with the new answer.

Panels:

- **Answer** (always, when status is not `PENDING_VERIFY` or `OPEN`, or when there is an answer):
  - `can.saveDraft || can.submit || can.approve`: the editor, loaded lazily: `const RichTextEditor = dynamic(() => import("@/features/articles/editor").then((m) => m.RichTextEditor), { ssr: false, loading: … })` with `label={t("desk.answer.editor")}`. Above it, when `question.reviewNote` and `can.submit`: a note box titled `desk.answer.returned` with the note as text.
  - `can.saveDraft`: button `desk.answer.saveDraft` → `PUT /draft`.
  - `can.submit`: primary button, `desk.answer.submit` or `desk.answer.submitReview` by `question.submitGoesTo`; `window.confirm` with the matching confirm key; `POST /submit`.
  - `can.approve`: primary `desk.review.approve` (confirm `desk.review.approveConfirm`; `POST /approve` with the edited `answerHtml`); a textarea `desk.review.note` (`maxLength={NOTE_MAX}`) and a secondary button `desk.review.return` (an empty note → `desk.review.noteRequired` with focus on the textarea; `POST /return`).
  - otherwise read-only: the sanitized answer in `<div className="article-content" dangerouslySetInnerHTML=…>` (it was sanitized by `getDeskQuestion`), with `desk.answer.by` / `desk.answer.byUnknown`, or `desk.answer.waiting` for the assignee of an `IN_REVIEW` question, or `desk.answer.none`.
- **Assign** (`can.assign`): a `<select>` of `assignees` (`desk.assign.me` for the viewer's own row, else `desk.assign.option` with the role's name from the existing `account.role.*` keys), preselected to the current assignee; button `desk.assign.submit` (or `desk.assign.change` when already assigned); `POST /assign`.
- **Close** (`can.close`): inside `<details>` (summary `desk.close.title`) so it does not invite a click: reason select, note textarea, checkbox `desk.close.notify`. The checkbox default follows the reason: unchecked for `SPAM`, checked otherwise, until the person changes it by hand; for a `PENDING_VERIFY` question it is disabled and unchecked, with `desk.close.notifyUnverified`. Confirm `desk.close.confirm`; `POST /close`.
- **Closed** (status `CLOSED`): `desk.close.closedAs` with the reason's name, and the note under `desk.close.noteSent` when there is one.
- **Email** (status `ANSWERED`, or `CLOSED` with a status other than `NONE`): `desk.email.title` and the status text with a chip (`SENT` → `st ok`, `PENDING` → `st info`, `FAILED` → `st bad`); `can.resend`: button `desk.email.resend` → `POST /resend-email`.

Messages: `problem` in `<p role="alert">`, `done` in `<p role="status">`. Buttons are disabled while `busy`. Every control has a label; the panels are `<section aria-labelledby>`.

- [ ] **Step 6: The asker's page shows the closing note**

`src/app/[locale]/questions/[ref]/page.tsx`: when `question.status === "CLOSED" && question.closedNote`, under the closed text: `<h3>` `qtrack.closed.note` and the note in `<p className="whitespace-pre-wrap">` (text).

- [ ] **Step 7: Checks and commit**

Run: `npx tsc --noEmit && npx eslint src && npx vitest run && npm run test:db` → clean.

```bash
git add src
git commit -m "feat(2C): the question page of the desk: assign, answer, review, close, resend, history

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: E2E, README, the whole check

**Files:**
- Create: `e2e/question-desk.spec.ts`, `e2e/questions-helpers.ts`
- Modify: `e2e/questions.spec.ts` (use the shared helpers), `e2e/global-setup.ts` (warm-up paths, a supervisor account), `e2e/staff.ts`, `e2e/mailpit.ts`, `README.md`

- [ ] **Step 1: Helpers**

- `e2e/staff.ts`: `E2E_SUPERVISOR` (`e2e-supervisor@example.com`, its own password constant in the style of the two existing accounts, name "E2E Supervisor"); `e2e/global-setup.ts` creates it in the same loop as `E2E_ADMIN` and `E2E_STAFF` (the script makes every account an ADMIN); add `makeSupervisor(adminPage)` beside `lowerStaffAccount` (same lookup, `PATCH` with `{ role: "SUPERVISOR", isActive: true }`) and call it, with `lowerStaffAccount`, in the desk spec's `beforeAll`. Once a SUPERVISOR exists, `question-new` goes to supervisors and no longer to admins: if `e2e/questions.spec.ts` waits for desk mail at the admin's address, make it independent of the order of spec files (wait at whichever address `deskRecipients` would choose: call `makeSupervisor` in its `beforeAll` too and wait at the supervisor's address).
- `e2e/questions-helpers.ts`: move `setMode(browser, mode, answerReview = false)` here from `e2e/questions.spec.ts` (it now also sets `answerReview`), and add `clearQuestionLimits()` (the SCAN+DEL of `rl:ask-*` in the E2E Redis database that `global-setup.ts` already has: export it from one place and call it from both), and `askAnonymously(page, { title, email })` which fills and sends the form and returns the question link from Mailpit after pressing "ยืนยันคำถาม".
- `e2e/mailpit.ts`: `waitForMail` already takes a pattern; add `waitForDeskLink(to)` → `/https?:\/\/\S+\/admin\/questions\/[0-9a-f-]{36}/`.
- `e2e/global-setup.ts` `WARM_UP_PATHS`: add `/admin/questions`.

- [ ] **Step 2: The spec**

`e2e/question-desk.spec.ts`, `test.describe.configure({ mode: "serial" })`, `test.beforeAll` → `clearQuestionLimits()`, `test.afterAll` → `setMode(browser, "CLOSED", false)`.

**Test 1, "open mode, sent at once"** (spec §13 E2E 1 without the convert step):
1. `setMode(browser, "OPEN", false)`; a visitor asks with a PNG and confirms from the email (`askAnonymously`); the supervisor's inbox gets a desk link (`waitForDeskLink(E2E_SUPERVISOR.email)`).
2. The supervisor signs in, opens `/admin/questions`: the tab "รอมอบหมาย" lists the title; the menu entry "คำถาม" shows a count. Opens the question: the asker's name and the attachment link are visible; downloads the attachment (`suggestedFilename`).
3. Chooses E2E Staff in "ผู้ตอบ", presses "มอบหมาย": status chip "กำลังตอบ"; history shows "มอบหมายผู้ตอบ".
4. In a second context the staff member signs in: `/admin/questions` opens on "งานของฉัน" with the question; the tab "รอมอบหมาย" is absent; opening the question shows no "มอบหมาย" and no "ปิดคำถามโดยไม่ตอบ" panel.
5. The staff member types an answer in the editor (`page.getByRole("textbox", { name: "เนื้อหาคำตอบ" })`), presses "บันทึกร่าง" → "บันทึกร่างแล้ว"; presses "ส่งคำตอบ" and accepts the dialog (`page.once("dialog", (d) => d.accept())`) → status "ตอบแล้ว".
6. The asker's inbox gets the answer email; the asker opens the question link: status "ตอบแล้ว" and the answer text are visible.
7. Back as supervisor: the question is in the tab "ตอบแล้ว"; its page shows "อีเมลถึงผู้ถาม" "ส่งแล้ว" (poll with `expect.poll` and a reload, the worker reports asynchronously).

**Test 2, "review before sending"** (spec §13 E2E 2 without the account page):
1. `setMode(browser, "OPEN", true)`; a visitor asks and confirms; the supervisor assigns to E2E Staff.
2. The staff member writes an answer; the button reads "ส่งให้หัวหน้างานตรวจ"; after sending, the status is "รอตรวจ" and the page says "คำตอบนี้รอหัวหน้างานตรวจ".
3. The supervisor opens the tab "รอตรวจ", opens the question, writes a note, presses "ส่งกลับ": status "กำลังตอบ".
4. The staff member reloads: the note is shown above the editor; edits the answer and sends for review again.
5. The supervisor presses "อนุมัติและส่ง" and accepts: status "ตอบแล้ว". The asker's link page shows the corrected answer.

**Test 3, "close without an answer"**: a visitor asks and confirms; the supervisor opens "ปิดคำถามโดยไม่ตอบ", chooses "อยู่นอกขอบเขตงาน", writes a message, leaves "แจ้งผู้ถามทางอีเมล" checked, closes and accepts: status "ปิดแล้ว". The asker's link page shows "ปิดแล้ว" and the message.

Each test asserts the presence of what it later asserts absent, as plan 2B's review demanded.

- [ ] **Step 3: README**

- Section "Questions": replace the 2B sentence about keeping the mode `CLOSED` until 2C with: the question system can be opened once at least one active SUPERVISOR (or ADMIN) exists and outgoing email works; the account pages and "convert to FAQ" come with step 2D.
- Add: the desk (`/admin/questions`), who sees what (the §2 table in two sentences), what `answerReview` does, the email status of an answer and the "ส่งอีเมลอีกครั้ง" button, that closing or lowering a staff account returns that person's open work to the desk.
- Add under the limits: the client-address limit (5 an hour) counts every asker behind one shared outgoing address as one client; an institution that sends all users through one address should raise `QUESTION_LIMITS.askPerIp` in `src/features/questions/_internal/constants.ts` before opening.
- Add to "what the question system stores": the answer, who answered, the history of actions with staff account ids.

- [ ] **Step 4: Every check, then E2E**

```bash
npx tsc --noEmit
npx eslint src e2e tests
npx vitest run
npm run test:db
```

Then, with the db tests finished:

```bash
rm -rf .next-e2e; caffeinate -dims npx playwright test > /private/tmp/ufaq-2c-e2e.log 2>&1; echo exit=$?; tail -8 /private/tmp/ufaq-2c-e2e.log
```

Expected: `exit=0`, 30 passed (27 before, plus three).

- [ ] **Step 5: Look at the pages**

With a temporary spec that is deleted before committing, take full-page screenshots at 1440px and 390px, light and dark, of: `/admin/questions` (supervisor, with rows), the question page as supervisor for an `OPEN` question (assign and close panels) and for an `IN_REVIEW` question (editor, approve, return), and as staff for an `ASSIGNED` question. Check: the two-column layout stacks under `lg`; the table scrolls inside its wrapper on 390px; chips are readable in both themes; the editor toolbar does not overflow; the history list aligns. Fix what is wrong and re-run the desk spec.

- [ ] **Step 6: Commit and hand over**

```bash
git add src e2e README.md
git commit -m "test(2C): E2E for the desk: answer at once, review before sending, close; README for the desk

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Report: what was built, test counts, and: no migration; a running worker must be restarted (it now records the outcome of answer emails); next is plan 2D.
