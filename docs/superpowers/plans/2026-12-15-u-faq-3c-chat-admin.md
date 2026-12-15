# U-FAQ 3C: the chatbot's admin side and upkeep — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Supervisors and admins read what people asked the chatbot and what it could not answer, turn an unanswered question into a draft article, see the chatbot's numbers on the admin home, and conversations older than 90 days are deleted every day.

**Architecture:** One service file in the chat feature (`admin.service.ts`) holds every query staff run; pages under `/admin/chat` render it on the server and three thin GET routes expose the same data (spec §11). A second file (`retention.ts`) is the 90-day delete, scheduled from the worker like the question sweep. The admin home composes the chat card the way it composes the question card: the page passes it into the dashboard as a slot. No migration.

**Tech Stack:** Next.js 16.4 server components, Prisma 7 (typed queries, one raw SQL for the overview), BullMQ through the project's `defineSchedule`, Vitest (unit and db), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-15-u-faq-3-chatbot-design.md` §9 (admin), §10 (deletion), §2 (roles), §11 (the three admin routes). Plans 3A and 3B are merged.

## Global Constraints

- Next.js 16: read the relevant guide in `node_modules/next/dist/docs/` before writing code that touches a Next API.
- Feature boundaries: `src/shared` never imports `src/features`; a feature is imported only through `index.ts`, `server.ts`, `worker.ts` or a small public module. The dashboard feature does not import chat: the page composes them. The articles feature does not import chat: the page passes a seed.
- **No staff screen, API answer or log line says whose conversation it is.** No admin query selects `userId` or `tokenHash`; whether a conversation belongs to an account is not shown either.
- Everything a visitor or the model wrote (`question`, `standaloneQuery`, `answer`, source titles) is shown as text: no `dangerouslySetInnerHTML`, no Markdown, no auto-linking. A link is a source link built by the server from the database.
- Only SUPERVISOR and ADMIN reach `/admin/chat`, its routes and the chat card; STAFF gets 403, someone not signed in is sent to sign in (pages) or gets 401 (routes).
- Never log a message, a rewritten question or an answer; a log line may carry ids, counts, an error name.
- Type scale classes only. No `<footer>` element. Every UI string is a message key with `th` and `en`.
- Database: no migration. Never `prisma migrate reset`, never `prisma migrate dev`. No Docker.
- Ports: never use or stop 3000. Dev is 3010 (leave it running). E2E is 3011, only in Task 4, after removing `.next-e2e`, under `caffeinate -dims`, log outside the worktree. Never `npm run test:db` and E2E at once. Never download browsers.
- Never commit `.superpowers/`, `.claude/`, `.env`, `.local-services/`, `.next-e2e/`. Never `git stash`.
- Checks before every commit: `npx tsc --noEmit`, `npx eslint src e2e tests`, `npx vitest run`, `npm run test:db`.
- Commits end with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Decisions

1. **The pages read the services directly**, as `/admin/questions` does; the three GET routes of spec §11 exist too and return the same shapes, for a later client and for tests of the role rule.
2. **The unanswered report lists turns, the other tab lists conversations.** A row of the report shows `standaloneQuery` (what was searched) and falls back to `question`; an empty text shows "(ว่าง)".
3. **Date filter in Bangkok days.** `from` and `to` are `YYYY-MM-DD`, both inclusive, read as days in `Asia/Bangkok`; an unreadable value is ignored. No default range: rows live at most 90 days.
4. **Flags are computed per page of conversations**, from the turns of the 50 rows on the page (`outcome`, `feedback` only). The filter by flag is a relation filter in the query.
5. **`fromChat` seeds a title only.** The article form opens with the unanswered question as the Thai title, an empty body and no category; its save is the ordinary `POST /api/v1/admin/articles` (nothing links the article back to the turn: turns are deleted after 90 days and an FK would not survive). Only SUPERVISOR and ADMIN may open `?fromChat=`; a turn that is not `NO_ANSWER` or does not exist is 404.
6. **The sweep deletes by `last_message_at`**, older than 90 days, once a day and once at worker start; children go by the FK cascade. It logs the number deleted.
7. **The overview card** shows questions today against the budget, the share answered in the last 7 days and the number unanswered in the last 7 days, each of the last two a link into `/admin/chat`. It is not rendered for STAFF, and not when its query fails. While the chatbot is off and there is no turn in 7 days, the card is not rendered.
8. **Not in this plan:** a cap on the model's output tokens (final review of 3A, M1) needs a real `GEMINI_API_KEY` to tune, because the provider's thinking tokens count against it; it is written down in the README's "known limits" and left for a session that has the key. Paging the turns of one conversation: a conversation holds 20 questions plus error turns bounded by the hourly limit.

## File Structure

| File | Responsibility |
|---|---|
| `src/features/chat/_internal/retention.ts` (new) | `sweepOldConversations` |
| `src/features/chat/_internal/sweep.ts`, `src/features/chat/worker.ts` (new) | the daily schedule |
| `worker.ts` (modify) | starts it |
| `src/features/chat/_internal/admin.service.ts` (new) | `listUnanswered`, `listConversations`, `getConversationForStaff`, `getChatOverview`, `getChatDraftSource` |
| `src/features/chat/_internal/admin-query.ts` (new) | the zod of the two lists' queries (pure) |
| `src/features/chat/components/admin/chat-overview-card.tsx`, `staff-turn.tsx` (new) | the card; one turn as staff see it |
| `src/features/auth/_internal/page-guard.ts`, `admin-nav.ts`, `components/admin/admin-nav-list.tsx`, `server.ts` (modify) | `requireManagerPage`; the menu entry for managers |
| `src/app/admin/chat/page.tsx`, `src/app/admin/chat/[id]/page.tsx` (new) | the two tabs; one conversation |
| `src/app/api/v1/admin/chat/unanswered/route.ts`, `conversations/route.ts`, `conversations/[id]/route.ts` (new) | the GET routes |
| `src/app/admin/articles/new/page.tsx` (modify) | `?fromChat=` |
| `src/app/admin/page.tsx`, `src/features/dashboard/components/dashboard-view.tsx` (modify) | the chat card's slot |
| `src/shared/lib/i18n/messages/chat.ts`, `admin.ts`, `content.ts` (modify) | `achat.*`, the menu label, the seed notice |
| `README.md` (modify) | the "Chatbot" section |
| `tests/db/chat-retention.db.test.ts`, `chat-admin.db.test.ts`, `e2e/chat-admin.spec.ts` (new) | tests |

---

### Task 1: Conversations older than 90 days are deleted

**Files:**
- Create: `src/features/chat/_internal/retention.ts`, `src/features/chat/_internal/sweep.ts`, `src/features/chat/worker.ts`
- Modify: `src/features/chat/_internal/constants.ts`, `worker.ts`
- Test: `tests/db/chat-retention.db.test.ts`

**Interfaces:**
- Consumes: `prisma`; `defineSchedule` from `@/shared/lib/infra/queue/define-queue`; `logger`.
- Produces: `RETENTION_DAYS = 90`, `SWEEP_CHAT_EVERY_MS` (constants); `sweepOldConversations(now?: Date): Promise<number>`; `startChatSweep(): void` from `@/features/chat/worker`.

- [ ] **Step 1: Write the failing test**

Create `tests/db/chat-retention.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sweepOldConversations } from "@/features/chat/_internal/retention";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";

const DAY = 24 * 60 * 60_000;
const NOW = new Date("2026-12-15T05:00:00Z");
const conversation = (lastMessageAt: Date) => prisma.chatConversation.create({ data: { locale: "th", tokenHash: "a".repeat(64), lastMessageAt } });

beforeEach(resetContent);
afterAll(() => prisma.$disconnect());

describe("sweepOldConversations (spec 3 §10)", () => {
  it("deletes a conversation whose last message is older than 90 days, with its turns and sources, and no other", async () => {
    const author = await prisma.user.create({ data: { email: "author@example.com", name: "author", emailVerified: true } });
    const article = await prisma.article.create({ data: { createdById: author.id } });
    const old = await conversation(new Date(NOW.getTime() - 90 * DAY - 60_000));
    const turn = await prisma.chatTurn.create({ data: { conversationId: old.id, question: "ก", outcome: "ANSWERED", answer: "ข" } });
    await prisma.chatTurnSource.create({ data: { turnId: turn.id, articleId: article.id, locale: "th", title: "ค", position: 1 } });
    const edge = await conversation(new Date(NOW.getTime() - 90 * DAY + 60_000));
    const fresh = await conversation(NOW);
    await prisma.chatTurn.create({ data: { conversationId: fresh.id, question: "ง", outcome: "NO_ANSWER" } });

    expect(await sweepOldConversations(NOW)).toBe(1);
    expect((await prisma.chatConversation.findMany({ select: { id: true } })).map((row) => row.id).sort()).toEqual([edge.id, fresh.id].sort());
    expect(await prisma.chatTurn.count()).toBe(1);
    expect(await prisma.chatTurnSource.count()).toBe(0);
    expect(await prisma.article.count()).toBe(1);
  });

  it("counts from the last message, not from when the conversation began", async () => {
    const started = await conversation(new Date(NOW.getTime() - DAY));
    await prisma.chatConversation.update({ where: { id: started.id }, data: { createdAt: new Date(NOW.getTime() - 200 * DAY) } });
    expect(await sweepOldConversations(NOW)).toBe(0);
    expect(await prisma.chatConversation.count()).toBe(1);
  });

  it("is 0 when there is nothing to delete", async () => {
    expect(await sweepOldConversations(NOW)).toBe(0);
  });
});
```

Adapt the article fixture to what `prisma.article.create` needs in this schema (see `tests/db/chat-schema.db.test.ts`, which already makes one).

Run: `npm run test:db -- chat-retention`
Expected: FAIL (module not found).

- [ ] **Step 2: Implement**

`src/features/chat/_internal/constants.ts`: add

```ts
/** A conversation is deleted this many days after its last message (spec 3 §10). */
export const RETENTION_DAYS = 90;
/** How often the worker deletes old conversations. */
export const SWEEP_CHAT_EVERY_MS = 24 * 60 * 60_000;
```

Create `src/features/chat/_internal/retention.ts`:

```ts
import "server-only";
import { prisma } from "@/shared/lib/infra/prisma";
import { RETENTION_DAYS } from "./constants";

/**
 * Spec 3 §10: delete every conversation whose last message is older than 90 days. Turns and their sources go with it
 * by the foreign keys. Returns how many conversations were deleted.
 */
export async function sweepOldConversations(now: Date = new Date()): Promise<number> {
  const before = new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60_000);
  const { count } = await prisma.chatConversation.deleteMany({ where: { lastMessageAt: { lt: before } } });
  return count;
}
```

Create `src/features/chat/_internal/sweep.ts` (the shape of `src/features/questions/_internal/sweep.ts`):

```ts
import "server-only";
import { logger } from "@/shared/lib/infra/logger";
import { defineSchedule } from "@/shared/lib/infra/queue/define-queue";
import { SWEEP_CHAT_EVERY_MS } from "./constants";
import { sweepOldConversations } from "./retention";

async function run(): Promise<void> {
  const deleted = await sweepOldConversations();
  if (deleted > 0) logger.info("sweep-chat-conversations", { component: "chat", deleted });
}

const sweep = defineSchedule({
  name: "sweep-chat-conversations",
  everyMs: SWEEP_CHAT_EVERY_MS,
  tickJobId: "sweep-chat-conversations",
  keep: 10,
  shutdownName: "chat-sweep",
  component: "chat",
  label: "sweep-chat-conversations",
  run,
});

/** Once a day, plus one run now: what expired while the worker was down is removed at start (spec 3 §10). */
export function startChatSweep(): void {
  sweep.start();
  void run().catch((err: unknown) => logger.error("sweep-chat-conversations failed", { component: "chat", err: err instanceof Error ? err.name : typeof err }));
}
```

Create `src/features/chat/worker.ts`:

```ts
import "server-only";

/** What worker.ts starts for the chatbot: a module of its own, so the worker never loads the Portal components. */
export { startChatSweep } from "./_internal/sweep";
```

`worker.ts` (repository root): `const { startChatSweep } = await import("@/features/chat/worker");` next to the other imports, and `startChatSweep();` after `startQuestionSweep();`.

- [ ] **Step 3: Run the tests and the worker once**

Run: `npm run test:db -- chat-retention && npx tsc --noEmit && npx eslint src tests worker.ts`
Expected: PASS.

Start the worker for a few seconds (`npm run worker`, then Ctrl-C): it prints "worker ready" and no error about `sweep-chat-conversations`. Do not leave it running.

- [ ] **Step 4: Commit**

```bash
git add src/features/chat worker.ts tests/db/chat-retention.db.test.ts
git commit -m "feat(3C): conversations are deleted 90 days after their last message, by a daily job of the worker

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: What staff read: the services, the routes, the pages

**Files:**
- Create: `src/features/chat/_internal/admin-query.ts`, `admin.service.ts`, `src/features/chat/components/admin/staff-turn.tsx`
- Create: `src/app/admin/chat/page.tsx`, `src/app/admin/chat/[id]/page.tsx`, the three route files
- Modify: `src/features/chat/_internal/types.ts`, `src/features/chat/server.ts`, `src/features/chat/index.ts`, `src/features/auth/_internal/page-guard.ts`, `admin-nav.ts`, `admin-nav.test.ts`, `components/admin/admin-nav-list.tsx`, `src/features/auth/server.ts`, `src/shared/lib/i18n/messages/chat.ts`, `admin.ts`
- Test: `src/features/chat/_internal/admin-query.test.ts`, `tests/db/chat-admin.db.test.ts`

**Interfaces:**
- Consumes: `TURN_SELECT`, `toTurnViews` (`turn-view.ts`); `QUESTION_MANAGER_ROLES`, `requireRole` from `@/features/auth/server`; `buildPaginationMeta`, `PaginationMeta` from `@/shared/types`; `okList`, `ok`.
- Produces, from `@/features/chat/server`:

```ts
export const ADMIN_CHAT_PAGE_SIZE = 50;
export type ChatFlag = "down" | "noAnswer" | "error";
export interface UnansweredRow { turnId: string; conversationId: string; query: string; locale: Locale; createdAt: string }
export interface StaffConversationRow { id: string; title: string; turns: number; locale: Locale; lastMessageAt: string; flags: Record<ChatFlag, boolean> }
export interface StaffTurnView extends TurnView { standaloneQuery: string | null }
export interface StaffConversationView { id: string; locale: Locale; createdAt: string; lastMessageAt: string; turns: StaffTurnView[] }
export const unansweredQuery: z.ZodType<{ from?: string; to?: string; page: number }>;   // from admin-query.ts
export const conversationsQuery: z.ZodType<{ flag?: ChatFlag; page: number }>;
export function dayRange(from?: string, to?: string): { gte?: Date; lt?: Date };         // Bangkok days, `to` inclusive
export function listUnanswered(query: { from?: string; to?: string; page: number }): Promise<{ data: UnansweredRow[]; meta: PaginationMeta }>;
export function listConversations(query: { flag?: ChatFlag; page: number }): Promise<{ data: StaffConversationRow[]; meta: PaginationMeta }>;
export function getConversationForStaff(id: string): Promise<StaffConversationView | null>;
```

- Produces, from `@/features/auth/server`: `requireManagerPage(returnTo: string): Promise<CurrentUser>` (SUPERVISOR and ADMIN; others 403).

- [ ] **Step 1: Write the failing tests**

Create `src/features/chat/_internal/admin-query.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { conversationsQuery, dayRange, unansweredQuery } from "./admin-query";

describe("the queries of /admin/chat (spec 3 §9)", () => {
  it("reads a page and two days, and ignores what it cannot read", () => {
    expect(unansweredQuery.parse({})).toEqual({ page: 1 });
    expect(unansweredQuery.parse({ page: "3", from: "2026-12-01", to: "2026-12-15" })).toEqual({ page: 3, from: "2026-12-01", to: "2026-12-15" });
    expect(unansweredQuery.parse({ page: "0", from: "yesterday", to: "2026-13-40" })).toEqual({ page: 1 });
    expect(unansweredQuery.parse({ page: "abc" })).toEqual({ page: 1 });
  });

  it("reads a flag, and ignores an unknown one", () => {
    expect(conversationsQuery.parse({ flag: "down", page: "2" })).toEqual({ flag: "down", page: 2 });
    expect(conversationsQuery.parse({ flag: "noAnswer" })).toEqual({ flag: "noAnswer", page: 1 });
    expect(conversationsQuery.parse({ flag: "drop table" })).toEqual({ page: 1 });
  });

  it("turns two Bangkok days into instants, the last day included", () => {
    expect(dayRange("2026-12-01", "2026-12-01")).toEqual({ gte: new Date("2026-11-30T17:00:00.000Z"), lt: new Date("2026-12-01T17:00:00.000Z") });
    expect(dayRange("2026-12-01")).toEqual({ gte: new Date("2026-11-30T17:00:00.000Z") });
    expect(dayRange(undefined, "2026-12-31")).toEqual({ lt: new Date("2026-12-31T17:00:00.000Z") });
    expect(dayRange()).toEqual({});
  });
});
```

Create `tests/db/chat-admin.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as conversationRoute } from "@/app/api/v1/admin/chat/conversations/[id]/route";
import { GET as conversationsRoute } from "@/app/api/v1/admin/chat/conversations/route";
import { GET as unansweredRoute } from "@/app/api/v1/admin/chat/unanswered/route";
import { getConversationForStaff, listConversations, listUnanswered } from "@/features/chat/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";

const BASE_API = "/api/v1/admin/chat";
const MISSING = "0b0f6f0e-0000-4000-8000-00000000dead";
const at = (iso: string) => new Date(iso);
const body = async <T>(res: Response) => (await res.json()) as { data: T; meta?: { total: number; page: number; perPage: number; totalPages: number } };

const conversation = (data: Record<string, unknown> = {}) => prisma.chatConversation.create({ data: { locale: "th", tokenHash: "a".repeat(64), ...data } as never });
const turn = (conversationId: string, data: Record<string, unknown> = {}) =>
  prisma.chatTurn.create({ data: { conversationId, question: "ลงทะเบียนอย่างไร", outcome: "ANSWERED", answer: "ทำที่เว็บทะเบียน", ...data } as never });

beforeEach(resetContent);
afterAll(() => prisma.$disconnect());

describe("listUnanswered (spec 3 §9)", () => {
  it("lists NO_ANSWER turns, newest first, by what was searched, within the Bangkok days asked for", async () => {
    const c = await conversation({ locale: "en" });
    await turn(c.id);
    await turn(c.id, { outcome: "ERROR", answer: null });
    const older = await turn(c.id, { outcome: "NO_ANSWER", answer: null, question: "แล้วที่จอดรถล่ะ", standaloneQuery: "ที่จอดรถนิสิตอยู่ที่ไหน", createdAt: at("2026-12-01T16:59:00Z") });
    const newer = await turn(c.id, { outcome: "NO_ANSWER", answer: null, question: "หอพักเปิดเมื่อไร", standaloneQuery: null, createdAt: at("2026-12-01T17:01:00Z") });

    const all = await listUnanswered({ page: 1 });
    expect(all.meta).toEqual({ page: 1, perPage: 50, total: 2, totalPages: 1 });
    expect(all.data).toEqual([
      { turnId: newer.id, conversationId: c.id, query: "หอพักเปิดเมื่อไร", locale: "en", createdAt: "2026-12-01T17:01:00.000Z" },
      { turnId: older.id, conversationId: c.id, query: "ที่จอดรถนิสิตอยู่ที่ไหน", locale: "en", createdAt: "2026-12-01T16:59:00.000Z" },
    ]);
    // 17:00Z is midnight in Bangkok: the first row is 1 December there, the second 2 December.
    expect((await listUnanswered({ page: 1, from: "2026-12-02" })).data.map((row) => row.turnId)).toEqual([newer.id]);
    expect((await listUnanswered({ page: 1, to: "2026-12-01" })).data.map((row) => row.turnId)).toEqual([older.id]);
    expect((await listUnanswered({ page: 2 })).data).toEqual([]);
  });
});

describe("listConversations and getConversationForStaff (spec 3 §9)", () => {
  it("lists every conversation, newest message first, with its first question, its size and its flags", async () => {
    const owner = await prisma.user.create({ data: { email: "owner@example.com", name: "owner", emailVerified: true } });
    const quiet = await conversation({ lastMessageAt: at("2026-12-10T03:00:00Z") });
    await turn(quiet.id, { question: "ค่าเทอมเท่าไร", feedback: "UP" });
    const noisy = await conversation({ userId: owner.id, tokenHash: null, locale: "en", lastMessageAt: at("2026-12-12T03:00:00Z") });
    await turn(noisy.id, { question: "How do I register?", createdAt: at("2026-12-12T01:00:00Z"), feedback: "DOWN" });
    await turn(noisy.id, { outcome: "NO_ANSWER", answer: null, createdAt: at("2026-12-12T02:00:00Z") });
    await turn(noisy.id, { outcome: "ERROR", answer: null, createdAt: at("2026-12-12T03:00:00Z") });

    const list = await listConversations({ page: 1 });
    expect(list.meta.total).toBe(2);
    expect(list.data).toEqual([
      { id: noisy.id, title: "How do I register?", turns: 3, locale: "en", lastMessageAt: "2026-12-12T03:00:00.000Z", flags: { down: true, noAnswer: true, error: true } },
      { id: quiet.id, title: "ค่าเทอมเท่าไร", turns: 1, locale: "th", lastMessageAt: "2026-12-10T03:00:00.000Z", flags: { down: false, noAnswer: false, error: false } },
    ]);
    for (const flag of ["down", "noAnswer", "error"] as const) expect((await listConversations({ page: 1, flag })).data.map((row) => row.id), flag).toEqual([noisy.id]);
    expect(JSON.stringify(list)).not.toMatch(/userId|tokenHash|owner@example|"owner"/);
  });

  it("shows a conversation turn by turn with what was searched, and never whose it is", async () => {
    const owner = await prisma.user.create({ data: { email: "owner@example.com", name: "owner", emailVerified: true } });
    const c = await conversation({ userId: owner.id, tokenHash: null });
    const first = await turn(c.id, { standaloneQuery: "ลงทะเบียนเรียนอย่างไร", createdAt: at("2026-12-12T01:00:00Z"), feedback: "DOWN" });
    await prisma.chatTurnSource.create({ data: { turnId: first.id, articleId: (await prisma.article.create({ data: { createdById: owner.id } })).id, locale: "th", title: "การลงทะเบียนเรียน", position: 1 } });
    await turn(c.id, { outcome: "NO_ANSWER", answer: null, question: "ที่จอดรถ", createdAt: at("2026-12-12T02:00:00Z") });

    const view = (await getConversationForStaff(c.id))!;
    expect(view).toMatchObject({ id: c.id, locale: "th" });
    expect(view.turns.map((t) => [t.question, t.outcome, t.standaloneQuery, t.feedback])).toEqual([
      ["ลงทะเบียนอย่างไร", "ANSWERED", "ลงทะเบียนเรียนอย่างไร", "DOWN"],
      ["ที่จอดรถ", "NO_ANSWER", null, null],
    ]);
    // The article of the source has no published translation: the title stays, the link does not.
    expect(view.turns[0].sources).toEqual([{ title: "การลงทะเบียนเรียน", url: null }]);
    expect(JSON.stringify(view)).not.toMatch(/userId|tokenHash|owner@example|"owner"/);
    expect(await getConversationForStaff(MISSING)).toBeNull();
    expect(await getConversationForStaff("not-an-id")).toBeNull();
  });
});

describe("GET /api/v1/admin/chat/* (spec 3 §2, §11)", () => {
  const routes = (id: string) =>
    [
      ["unanswered", (cookie?: string) => unansweredRoute(apiRequest("GET", `${BASE_API}/unanswered`, { cookie }))],
      ["conversations", (cookie?: string) => conversationsRoute(apiRequest("GET", `${BASE_API}/conversations`, { cookie }))],
      ["conversation", (cookie?: string) => conversationRoute(apiRequest("GET", `${BASE_API}/conversations/${id}`, { cookie }), ctx({ id }))],
    ] as const;

  it("answers 401 without a session and 403 to USER and STAFF", async () => {
    const c = await conversation();
    await turn(c.id);
    for (const [name, call] of routes(c.id)) {
      expect((await call()).status, name).toBe(401);
      for (const role of ["USER", "STAFF"] as const) expect((await call((await signedIn(role)).cookie)).status, `${name} ${role}`).toBe(403);
    }
  });

  it("answers SUPERVISOR and ADMIN, with the shapes of the services and no owner", async () => {
    const c = await conversation();
    await turn(c.id, { outcome: "NO_ANSWER", answer: null });
    for (const role of ["SUPERVISOR", "ADMIN"] as const) {
      const { cookie } = await signedIn(role);
      const [unanswered, conversations, one] = await Promise.all(routes(c.id).map(([, call]) => call(cookie)));
      expect([unanswered.status, conversations.status, one.status]).toEqual([200, 200, 200]);
      expect((await body<unknown[]>(unanswered)).meta).toMatchObject({ total: 1, perPage: 50 });
      expect((await body<Array<{ id: string }>>(conversations)).data[0].id).toBe(c.id);
      const view = await body<{ id: string; turns: unknown[] }>(one);
      expect(view.data.turns).toHaveLength(1);
      expect(JSON.stringify(view)).not.toMatch(/userId|tokenHash/);
    }
  });

  it("answers 404 for a conversation that does not exist, also to an ADMIN", async () => {
    const { cookie } = await signedIn("ADMIN");
    expect((await conversationRoute(apiRequest("GET", `${BASE_API}/conversations/${MISSING}`, { cookie }), ctx({ id: MISSING }))).status).toBe(404);
  });
});
```

Adapt `apiRequest`'s option names and the article fixture to the real helpers (`tests/db/content-helpers.ts`, `tests/db/chat-schema.db.test.ts`).

Run: `npx vitest run src/features/chat/_internal/admin-query.test.ts`; `npx tsc --noEmit`
Expected: FAIL (modules not found).

- [ ] **Step 2: The queries' shape**

Create `src/features/chat/_internal/admin-query.ts`:

```ts
import { z } from "zod";

/** Rows on a page of the two staff lists (spec 3 §9). */
export const ADMIN_CHAT_PAGE_SIZE = 50;

/** The marks a conversation can carry in the staff list. */
export const CHAT_FLAGS = ["down", "noAnswer", "error"] as const;
export type ChatFlag = (typeof CHAT_FLAGS)[number];

const page = z.coerce.number().int().min(1).max(10_000).catch(1);
/** A calendar day `YYYY-MM-DD` that exists; anything else is ignored (a hand-typed URL never breaks the page). */
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00+07:00`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value))
  .optional()
  .catch(undefined);

const drop = <T extends Record<string, unknown>>(value: T) => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

/** `?from=&to=&page=` of the unanswered report. */
export const unansweredQuery = z.object({ from: day, to: day, page }).transform(drop);
/** `?flag=&page=` of the conversation list. */
export const conversationsQuery = z.object({ flag: z.enum(CHAT_FLAGS).optional().catch(undefined), page }).transform(drop);

const DAY_MS = 24 * 60 * 60_000;

/** Two days in Asia/Bangkok (UTC+7, no daylight saving) as instants: from the start of `from` to the end of `to`. */
export function dayRange(from?: string, to?: string): { gte?: Date; lt?: Date } {
  return {
    ...(from ? { gte: new Date(`${from}T00:00:00+07:00`) } : {}),
    ...(to ? { lt: new Date(new Date(`${to}T00:00:00+07:00`).getTime() + DAY_MS) } : {}),
  };
}
```

- [ ] **Step 3: The services**

`src/features/chat/_internal/types.ts`: add the four staff types of the Interfaces block (`UnansweredRow`, `StaffConversationRow`, `StaffTurnView`, `StaffConversationView`; import `ChatFlag` as a type from `./admin-query`).

Create `src/features/chat/_internal/admin.service.ts`:

```ts
import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma";
import { prisma } from "@/shared/lib/infra/prisma";
import { buildPaginationMeta, type PaginationMeta } from "@/shared/types";
import { ADMIN_CHAT_PAGE_SIZE, dayRange, type ChatFlag } from "./admin-query";
import { toTurnViews, TURN_SELECT } from "./turn-view";
import type { StaffConversationRow, StaffConversationView, UnansweredRow } from "./types";

/**
 * Everything staff read about the chatbot (spec 3 §9). Nothing here selects `userId` or `tokenHash`: staff never learn
 * whose conversation it is (spec 3 §2).
 */

const FLAG_WHERE: Record<ChatFlag, Prisma.ChatTurnWhereInput> = {
  down: { feedback: "DOWN" },
  noAnswer: { outcome: "NO_ANSWER" },
  error: { outcome: "ERROR" },
};

/** The questions the chatbot found nothing for, newest first: what an article is missing for. */
export async function listUnanswered(query: { from?: string; to?: string; page: number }): Promise<{ data: UnansweredRow[]; meta: PaginationMeta }> {
  const range = dayRange(query.from, query.to);
  const where: Prisma.ChatTurnWhereInput = { outcome: "NO_ANSWER", ...(range.gte || range.lt ? { createdAt: range } : {}) };
  const [total, rows] = await Promise.all([
    prisma.chatTurn.count({ where }),
    prisma.chatTurn.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * ADMIN_CHAT_PAGE_SIZE,
      take: ADMIN_CHAT_PAGE_SIZE,
      select: { id: true, conversationId: true, question: true, standaloneQuery: true, createdAt: true, conversation: { select: { locale: true } } },
    }),
  ]);
  return {
    data: rows.map((row) => ({ turnId: row.id, conversationId: row.conversationId, query: row.standaloneQuery ?? row.question, locale: row.conversation.locale, createdAt: row.createdAt.toISOString() })),
    meta: buildPaginationMeta(query.page, ADMIN_CHAT_PAGE_SIZE, total),
  };
}

/** Every conversation, the one with the newest message first, optionally only those carrying a flag. */
export async function listConversations(query: { flag?: ChatFlag; page: number }): Promise<{ data: StaffConversationRow[]; meta: PaginationMeta }> {
  const where: Prisma.ChatConversationWhereInput = query.flag ? { turns: { some: FLAG_WHERE[query.flag] } } : {};
  const [total, rows] = await Promise.all([
    prisma.chatConversation.count({ where }),
    prisma.chatConversation.findMany({
      where,
      orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
      skip: (query.page - 1) * ADMIN_CHAT_PAGE_SIZE,
      take: ADMIN_CHAT_PAGE_SIZE,
      select: { id: true, locale: true, lastMessageAt: true, turns: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { question: true, outcome: true, feedback: true } } },
    }),
  ]);
  return {
    data: rows.map((row) => ({
      id: row.id,
      title: row.turns[0]?.question ?? "",
      turns: row.turns.length,
      locale: row.locale,
      lastMessageAt: row.lastMessageAt.toISOString(),
      flags: {
        down: row.turns.some((turn) => turn.feedback === "DOWN"),
        noAnswer: row.turns.some((turn) => turn.outcome === "NO_ANSWER"),
        error: row.turns.some((turn) => turn.outcome === "ERROR"),
      },
    })),
    meta: buildPaginationMeta(query.page, ADMIN_CHAT_PAGE_SIZE, total),
  };
}

const STAFF_TURN_SELECT = { ...TURN_SELECT, standaloneQuery: true } satisfies Prisma.ChatTurnSelect;

/** One conversation as staff read it: every turn with what was searched; null when it does not exist. */
export async function getConversationForStaff(id: string): Promise<StaffConversationView | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const found = await prisma.chatConversation.findUnique({
    where: { id },
    select: { id: true, locale: true, createdAt: true, lastMessageAt: true, turns: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: STAFF_TURN_SELECT } },
  });
  if (!found) return null;
  const views = await toTurnViews(found.turns, found.locale);
  return {
    id: found.id,
    locale: found.locale,
    createdAt: found.createdAt.toISOString(),
    lastMessageAt: found.lastMessageAt.toISOString(),
    turns: views.map((view, index) => ({ ...view, standaloneQuery: found.turns[index].standaloneQuery })),
  };
}
```

`src/features/chat/server.ts`: export the three functions, `unansweredQuery`, `conversationsQuery`, `dayRange`, `ADMIN_CHAT_PAGE_SIZE`, `CHAT_FLAGS`, `type ChatFlag` and the four staff types. `src/features/chat/index.ts`: export the types and `CHAT_FLAGS` (client-safe).

- [ ] **Step 4: The guard, the menu, the routes**

`src/features/auth/_internal/page-guard.ts`: import `QUESTION_MANAGER_ROLES` and add

```ts
/** The first statement of a page for supervisors and admins only: the chatbot's conversations (spec 3 §2). */
export async function requireManagerPage(returnTo: string): Promise<CurrentUser> {
  return requirePage(QUESTION_MANAGER_ROLES, returnTo);
}
```

Export it from `src/features/auth/server.ts`.

`src/features/auth/_internal/admin-nav.ts`: add `"chat"` to `AdminNavIcon`; add to `AdminNavItem`

```ts
  /** true: only a SUPERVISOR or an ADMIN sees the entry (the page itself checks with requireManagerPage) */
  managerOnly?: boolean;
```

add the entry after questions in the `content` group: `{ href: "/admin/chat", key: "admin.nav.chat", icon: "chat", managerOnly: true },` and change `navFor`:

```ts
export function navFor(role: Role, items: ReadonlyArray<AdminNavItem> = ADMIN_NAV): AdminNavItem[] {
  return items.filter((item) => (!item.adminOnly || role === "ADMIN") && (!item.managerOnly || role === "ADMIN" || role === "SUPERVISOR"));
}
```

`admin-nav.test.ts`: update the expected lists (STAFF does not see `/admin/chat`; SUPERVISOR and ADMIN do, between questions and categories) and add one case for `managerOnly`. `components/admin/admin-nav-list.tsx`: `chat: MessagesSquare` (lucide-react) in `ICONS`. `messages/admin.ts`: `"admin.nav.chat": { th: "Chatbot", en: "Chatbot" }`.

Create the routes, each `requireRole(QUESTION_MANAGER_ROLES, request.headers)` first:

```ts
// src/app/api/v1/admin/chat/unanswered/route.ts
import { requireRole, QUESTION_MANAGER_ROLES } from "@/features/auth/server";
import { listUnanswered, unansweredQuery } from "@/features/chat/server";
import { okList } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Spec 3 §9: the questions the chatbot found nothing for. SUPERVISOR and ADMIN. */
export async function GET(request: Request) {
  try {
    await requireRole(QUESTION_MANAGER_ROLES, request.headers);
    const { data, meta } = await listUnanswered(unansweredQuery.parse(Object.fromEntries(new URL(request.url).searchParams)));
    return okList(data, meta);
  } catch (error) {
    return handleApiError(error);
  }
}
```

`conversations/route.ts` is the same with `listConversations` and `conversationsQuery`. `conversations/[id]/route.ts`:

```ts
import { requireRole, QUESTION_MANAGER_ROLES } from "@/features/auth/server";
import { getConversationForStaff } from "@/features/chat/server";
import { ok } from "@/shared/lib/utils/api-response";
import { errors, handleApiError } from "@/shared/lib/utils/errors";

type Context = { params: Promise<{ id: string }> };

/** Spec 3 §9: one conversation, read-only, without its owner. SUPERVISOR and ADMIN. */
export async function GET(request: Request, { params }: Context) {
  try {
    await requireRole(QUESTION_MANAGER_ROLES, request.headers);
    const view = await getConversationForStaff((await params).id);
    if (!view) throw errors.notFound();
    return ok(view);
  } catch (error) {
    return handleApiError(error);
  }
}
```

Wrap every answer of these three routes (success and error) in `noStore(...)` from `@/features/chat/server`, as the public chat routes do, and assert the header in the route tests.

Run: `npm run test:db -- chat-admin && npx vitest run src/features/auth src/features/chat`
Expected: PASS.

- [ ] **Step 5: The messages**

Add to `src/shared/lib/i18n/messages/chat.ts`:

```ts
  "achat.title": { th: "Chatbot", en: "Chatbot" },
  "achat.sub": { th: "สิ่งที่ผู้ใช้ถามผู้ช่วยอัตโนมัติ ระบบไม่แสดงว่าเป็นบทสนทนาของใคร และลบบทสนทนาหลัง 90 วัน", en: "What people asked the assistant. Whose conversation it is is never shown, and a conversation is deleted after 90 days." },
  "achat.tabs.label": { th: "มุมมองของ chatbot", en: "Views of the chatbot" },
  "achat.tab.unanswered": { th: "คำถามที่ตอบไม่ได้", en: "Unanswered questions" },
  "achat.tab.conversations": { th: "บทสนทนา", en: "Conversations" },
  "achat.col.query": { th: "คำถาม", en: "Question" },
  "achat.col.locale": { th: "ภาษา", en: "Language" },
  "achat.col.when": { th: "เวลา", en: "When" },
  "achat.col.actions": { th: "การทำงาน", en: "Actions" },
  "achat.col.first": { th: "คำถามแรก", en: "First question" },
  "achat.col.turns": { th: "จำนวนคำถาม", en: "Questions" },
  "achat.col.last": { th: "ข้อความล่าสุด", en: "Last message" },
  "achat.col.flags": { th: "ป้าย", en: "Flags" },
  "achat.locale.th": { th: "ไทย", en: "Thai" },
  "achat.locale.en": { th: "อังกฤษ", en: "English" },
  "achat.empty": { th: "(ว่าง)", en: "(empty)" },
  "achat.open": { th: "เปิดบทสนทนา", en: "Open the conversation" },
  "achat.open.of": { th: "เปิดบทสนทนาของคำถาม: {query}", en: "Open the conversation of the question: {query}" },
  "achat.write": { th: "เขียนบทความ", en: "Write an article" },
  "achat.write.of": { th: "เขียนบทความจากคำถาม: {query}", en: "Write an article from the question: {query}" },
  "achat.filter.from": { th: "ตั้งแต่วันที่", en: "From" },
  "achat.filter.to": { th: "ถึงวันที่", en: "To" },
  "achat.filter.apply": { th: "กรอง", en: "Filter" },
  "achat.filter.clear": { th: "ล้างตัวกรอง", en: "Clear the filter" },
  "achat.flags.label": { th: "กรองตามป้าย", en: "Filter by flag" },
  "achat.flag.all": { th: "ทั้งหมด", en: "All" },
  "achat.flag.down": { th: "มี 👎", en: "Has 👎" },
  "achat.flag.noAnswer": { th: "ตอบไม่ได้", en: "No answer" },
  "achat.flag.error": { th: "ข้อผิดพลาด", en: "Error" },
  "achat.none.unanswered": { th: "ไม่มีคำถามที่ตอบไม่ได้ในช่วงนี้", en: "No unanswered questions in this range." },
  "achat.none.conversations": { th: "ยังไม่มีบทสนทนา", en: "No conversations yet." },
  "achat.pager.label": { th: "หน้าของรายการ", en: "Pages of the list" },
  "achat.pager.prev": { th: "ก่อนหน้า", en: "Previous" },
  "achat.pager.next": { th: "ถัดไป", en: "Next" },
  "achat.pager.at": { th: "หน้า {page} จาก {total}", en: "Page {page} of {total}" },
  "achat.back": { th: "กลับไปรายการบทสนทนา", en: "Back to the conversations" },
  "achat.one.title": { th: "บทสนทนา", en: "Conversation" },
  "achat.one.meta": { th: "เริ่ม {started} · ข้อความล่าสุด {last} · {count} คำถาม", en: "Started {started} · last message {last} · {count} questions" },
  "achat.turn.question": { th: "คำถาม", en: "Question" },
  "achat.turn.searched": { th: "ที่ใช้ค้น", en: "Searched as" },
  "achat.turn.answer": { th: "คำตอบ", en: "Answer" },
  "achat.turn.sources": { th: "บทความที่อ้าง", en: "Articles cited" },
  "achat.turn.source.gone": { th: "(ไม่เผยแพร่แล้ว)", en: "(no longer published)" },
  "achat.outcome.ANSWERED": { th: "ตอบแล้ว", en: "Answered" },
  "achat.outcome.NO_ANSWER": { th: "ตอบไม่ได้", en: "No answer" },
  "achat.outcome.ERROR": { th: "ข้อผิดพลาด", en: "Error" },
  "achat.feedback.UP": { th: "ผู้ถามให้ 👍", en: "Marked 👍" },
  "achat.feedback.DOWN": { th: "ผู้ถามให้ 👎", en: "Marked 👎" },
```

- [ ] **Step 6: One turn as staff see it**

Create `src/features/chat/components/admin/staff-turn.tsx`:

```tsx
import Link from "next/link";
import { FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import type { StaffTurnView } from "../../_internal/types";

const TONE: Record<StaffTurnView["outcome"], string> = { ANSWERED: "chip", NO_ANSWER: "chip", ERROR: "chip" };

/**
 * One question of a conversation as a supervisor reads it (spec 3 §9): the person's words, what was searched, the
 * outcome, the answer as plain text, the cited articles and the mark. Read-only. Everything here is text a visitor or
 * the model wrote: it is never rendered as HTML.
 */
export function StaffTurn({ turn, locale, when }: { turn: StaffTurnView; locale: Locale; when: string }) {
  const t = makeT(locale);
  return (
    <li className="flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-4" data-testid={`achat-turn-${turn.id}`}>
      <div className="flex flex-wrap items-center gap-2 text-note text-ink-muted">
        <span className={TONE[turn.outcome]}>{t(`achat.outcome.${turn.outcome}`)}</span>
        {turn.feedback ? <span className="chip">{t(`achat.feedback.${turn.feedback}`)}</span> : null}
        <span>{when}</span>
      </div>
      <dl className="flex flex-col gap-2 text-body">
        <div>
          <dt className="text-note font-semibold text-ink-muted">{t("achat.turn.question")}</dt>
          <dd className="whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{turn.question}</dd>
        </div>
        {turn.standaloneQuery && turn.standaloneQuery !== turn.question ? (
          <div>
            <dt className="text-note font-semibold text-ink-muted">{t("achat.turn.searched")}</dt>
            <dd className="text-ink-2 [overflow-wrap:anywhere]">{turn.standaloneQuery}</dd>
          </div>
        ) : null}
        {turn.answer ? (
          <div>
            <dt className="text-note font-semibold text-ink-muted">{t("achat.turn.answer")}</dt>
            <dd className="whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{turn.answer}</dd>
          </div>
        ) : null}
        {turn.sources.length > 0 ? (
          <div>
            <dt className="text-note font-semibold text-ink-muted">{t("achat.turn.sources")}</dt>
            <dd>
              <ul className="flex flex-col gap-0.5">
                {turn.sources.map((source, index) => (
                  <li key={index}>
                    {source.url ? (
                      <Link href={source.url} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
                        {source.title}
                      </Link>
                    ) : (
                      <span className="text-ink-muted">
                        {source.title} {t("achat.turn.source.gone")}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ) : null}
      </dl>
    </li>
  );
}
```

Use the project's status-chip classes with a tone per outcome (see `question-status-chip.tsx` of the questions feature for the class names: green for ANSWERED, amber for NO_ANSWER, red for ERROR) instead of the plain `chip` in `TONE`. Add a `renderToStaticMarkup` test `staff-turn.test.tsx`: an answer `<img src=x onerror=alert(1)>` is escaped; a source without a URL has no `<a`; `standaloneQuery` equal to the question is not repeated. Export `StaffTurn` from `src/features/chat/server.ts` (a server component, as `MyQuestionsList` is exported from the questions feature's `server.ts`).

- [ ] **Step 7: The pages**

Create `src/app/admin/chat/page.tsx`:

```tsx
import Link from "next/link";
import { cleanQuery } from "@/features/articles/server";
import { requireManagerPage } from "@/features/auth/server";
import { CHAT_FLAGS, conversationsQuery, listConversations, listUnanswered, unansweredQuery } from "@/features/chat/server";
import { FOCUS_RING } from "@/shared/components/ui";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { makeT } from "@/shared/lib/i18n/translate";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const TABS = ["unanswered", "conversations"] as const;
type Tab = (typeof TABS)[number];

/**
 * /admin/chat (spec 3 §9), for supervisors and admins: the questions the chatbot found nothing for, and every
 * conversation. `?tab=unanswered&from=&to=&page=` or `?tab=conversations&flag=&page=`. Read-only; no owner anywhere.
 */
export default async function AdminChatPage({ searchParams }: Props) {
  await requireManagerPage("/admin/chat");
  const locale = await getCookieLocale();
  const t = makeT(locale);
  const raw = cleanQuery(await searchParams);
  const tab: Tab = raw.tab === "conversations" ? "conversations" : "unanswered";
  const when = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
  const LINK = `font-semibold text-brand-ink [overflow-wrap:anywhere] hover:underline ${FOCUS_RING}`;

  const unanswered = tab === "unanswered" ? unansweredQuery.parse(raw) : null;
  const conversations = tab === "conversations" ? conversationsQuery.parse(raw) : null;
  const report = unanswered ? await listUnanswered(unanswered) : null;
  const list = conversations ? await listConversations(conversations) : null;
  const meta = (report ?? list)!.meta;

  const href = (changes: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams({ tab });
    const current: Record<string, string | number | undefined> = unanswered ? { from: unanswered.from, to: unanswered.to } : { flag: conversations?.flag };
    for (const [key, value] of Object.entries({ ...current, ...changes })) if (value !== undefined && value !== "" && !(key === "page" && value === 1)) params.set(key, String(value));
    return `/admin/chat?${params.toString()}`;
  };

  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-title font-bold">{t("achat.title")}</h1>
        <p className="text-body text-ink-2">{t("achat.sub")}</p>
      </div>

      <nav className="tabs" aria-label={t("achat.tabs.label")}>
        {TABS.map((name) => (
          <Link key={name} href={`/admin/chat?tab=${name}`} className={`${name === tab ? "tab on" : "tab"} ${FOCUS_RING}`} aria-current={name === tab ? "page" : undefined}>
            {t(`achat.tab.${name}`)}
          </Link>
        ))}
      </nav>

      {unanswered && report ? (
        <>
          <form method="get" action="/admin/chat" className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="tab" value="unanswered" />
            <label className="flex flex-col gap-1 text-body font-semibold text-ink">
              {t("achat.filter.from")}
              <input type="date" name="from" defaultValue={unanswered.from ?? ""} className="input" />
            </label>
            <label className="flex flex-col gap-1 text-body font-semibold text-ink">
              {t("achat.filter.to")}
              <input type="date" name="to" defaultValue={unanswered.to ?? ""} className="input" />
            </label>
            <button type="submit" className={`btn-sm ${FOCUS_RING}`}>
              {t("achat.filter.apply")}
            </button>
            {unanswered.from || unanswered.to ? (
              <Link href="/admin/chat?tab=unanswered" className={LINK}>
                {t("achat.filter.clear")}
              </Link>
            ) : null}
          </form>
          {report.data.length === 0 ? (
            <p className="text-body text-ink-2" data-testid="achat-none">
              {t("achat.none.unanswered")}
            </p>
          ) : (
            <div className="dt-wrap" data-testid="achat-unanswered">
              <div className="scroll">
                <table className="dt">
                  <thead>
                    <tr>
                      <th scope="col">{t("achat.col.query")}</th>
                      <th scope="col">{t("achat.col.locale")}</th>
                      <th scope="col">{t("achat.col.when")}</th>
                      <th scope="col">{t("achat.col.actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.data.map((row) => {
                      const query = row.query.trim() === "" ? t("achat.empty") : row.query;
                      return (
                        <tr key={row.turnId}>
                          <td className="min-w-[16rem] [overflow-wrap:break-word]" lang={row.locale}>
                            {query}
                          </td>
                          <td className="nowrap">{t(`achat.locale.${row.locale}`)}</td>
                          <td className="muted nowrap">{when.format(new Date(row.createdAt))}</td>
                          <td className="nowrap">
                            <span className="flex flex-wrap gap-3">
                              <Link href={`/admin/chat/${row.conversationId}`} className={LINK} aria-label={t("achat.open.of", { query })}>
                                {t("achat.open")}
                              </Link>
                              <Link href={`/admin/articles/new?fromChat=${row.turnId}`} className={LINK} aria-label={t("achat.write.of", { query })}>
                                {t("achat.write")}
                              </Link>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : null}

      {conversations && list ? (
        <>
          <nav className="chips" aria-label={t("achat.flags.label")}>
            <Link href="/admin/chat?tab=conversations" className={`${conversations.flag ? "chip" : "chip on"} ${FOCUS_RING}`} aria-current={conversations.flag ? undefined : "true"}>
              {t("achat.flag.all")}
            </Link>
            {CHAT_FLAGS.map((flag) => (
              <Link key={flag} href={`/admin/chat?tab=conversations&flag=${flag}`} className={`${conversations.flag === flag ? "chip on" : "chip"} ${FOCUS_RING}`} aria-current={conversations.flag === flag ? "true" : undefined}>
                {t(`achat.flag.${flag}`)}
              </Link>
            ))}
          </nav>
          {list.data.length === 0 ? (
            <p className="text-body text-ink-2" data-testid="achat-none">
              {t("achat.none.conversations")}
            </p>
          ) : (
            <div className="dt-wrap" data-testid="achat-conversations">
              <div className="scroll">
                <table className="dt">
                  <thead>
                    <tr>
                      <th scope="col">{t("achat.col.first")}</th>
                      <th scope="col">{t("achat.col.turns")}</th>
                      <th scope="col">{t("achat.col.locale")}</th>
                      <th scope="col">{t("achat.col.last")}</th>
                      <th scope="col">{t("achat.col.flags")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.data.map((row) => (
                      <tr key={row.id}>
                        <td className="min-w-[16rem]">
                          <Link href={`/admin/chat/${row.id}`} className={LINK} lang={row.locale}>
                            {row.title.trim() === "" ? t("achat.empty") : row.title}
                          </Link>
                        </td>
                        <td className="nowrap">{row.turns}</td>
                        <td className="nowrap">{t(`achat.locale.${row.locale}`)}</td>
                        <td className="muted nowrap">{when.format(new Date(row.lastMessageAt))}</td>
                        <td>
                          <span className="flex flex-wrap gap-1.5">
                            {CHAT_FLAGS.filter((flag) => row.flags[flag]).map((flag) => (
                              <span key={flag} className="chip">
                                {t(`achat.flag.${flag}`)}
                              </span>
                            ))}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : null}

      {meta.totalPages > 1 ? (
        <nav className="pager" aria-label={t("achat.pager.label")}>
          {meta.page > 1 ? (
            <Link href={href({ page: meta.page - 1 })} className={`btn-sm ${FOCUS_RING}`}>
              {t("achat.pager.prev")}
            </Link>
          ) : null}
          <span className="at">{t("achat.pager.at", { page: meta.page, total: meta.totalPages })}</span>
          {meta.page < meta.totalPages ? (
            <Link href={href({ page: meta.page + 1 })} className={`btn-sm ${FOCUS_RING}`}>
              {t("achat.pager.next")}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}
```

Check what `cleanQuery` returns (it is used by `/admin/questions` for the same purpose) and how `.tabs`, `.chips`/`.chip on`, `.dt`, `.pager` are used on existing admin pages; follow those pages where this markup differs.

Create `src/app/admin/chat/[id]/page.tsx`:

```tsx
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireManagerPage } from "@/features/auth/server";
import { getConversationForStaff, StaffTurn } from "@/features/chat/server";
import { FOCUS_RING } from "@/shared/components/ui";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { makeT } from "@/shared/lib/i18n/translate";

type Props = { params: Promise<{ id: string }> };

/** /admin/chat/<id> (spec 3 §9): one conversation, every turn, read-only, for supervisors and admins. */
export default async function AdminConversationPage({ params }: Props) {
  const { id } = await params;
  await requireManagerPage(`/admin/chat/${id}`);
  const view = await getConversationForStaff(id);
  if (!view) notFound();
  const locale = await getCookieLocale();
  const t = makeT(locale);
  const when = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });

  return (
    <section className="flex flex-col gap-6">
      <Link href="/admin/chat?tab=conversations" className={`inline-flex items-center gap-1.5 self-start text-body font-semibold text-ink-2 hover:text-ink ${FOCUS_RING}`}>
        <ArrowLeft aria-hidden className="size-4" />
        {t("achat.back")}
      </Link>
      <div>
        <h1 className="text-title font-bold">{t("achat.one.title")}</h1>
        <p className="text-body text-ink-2">
          {t("achat.one.meta", { started: when.format(new Date(view.createdAt)), last: when.format(new Date(view.lastMessageAt)), count: view.turns.length })}
        </p>
      </div>
      <ol className="flex max-w-[900px] flex-col gap-3" lang={view.locale}>
        {view.turns.map((turn) => (
          <StaffTurn key={turn.id} turn={turn} locale={locale} when={when.format(new Date(turn.createdAt))} />
        ))}
      </ol>
    </section>
  );
}
```

- [ ] **Step 8: Run every check, then look at it**

Run: `npx vitest run && npx tsc --noEmit && npx eslint src e2e tests && npm run test:db`
Expected: all pass.

In the dev server as the dev ADMIN: the side menu has "Chatbot"; `/admin/chat` shows the two tabs; the conversations made by earlier manual tests are listed without any name; a conversation opens read-only. Narrow the window to 375px: the tables scroll sideways inside their frame.

- [ ] **Step 9: Commit**

```bash
git add src/features/chat src/features/auth src/app/admin/chat src/app/api/v1/admin/chat src/shared/lib/i18n/messages tests/db/chat-admin.db.test.ts
git commit -m "feat(3C): supervisors and admins read the chatbot's conversations and its unanswered questions, without their owner

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: From an unanswered question to a draft article, and the numbers on the admin home

**Files:**
- Modify: `src/features/chat/_internal/admin.service.ts`, `src/features/chat/server.ts`, `src/app/admin/articles/new/page.tsx`, `src/app/admin/page.tsx`, `src/features/dashboard/components/dashboard-view.tsx`, `src/shared/lib/i18n/messages/chat.ts`, `content.ts`
- Create: `src/features/chat/components/admin/chat-overview-card.tsx`
- Test: `tests/db/chat-admin.db.test.ts` (extend), `src/features/chat/components/admin/chat-overview-card.test.tsx`

**Interfaces:**
- Consumes: `turnsToday` (`limits.ts`); `getChatSettings` from `@/features/settings/server`; `ArticleFormSeed` of the articles feature.
- Produces, from `@/features/chat/server`:

```ts
export interface ChatOverview { enabled: boolean; today: number; dailyLimit: number; week: { total: number; answered: number; noAnswer: number } }
export function getChatOverview(): Promise<ChatOverview | null>;                 // null when it cannot be read; never throws
export function getChatDraftSource(turnId: string): Promise<{ turnId: string; title: string } | null>;  // a NO_ANSWER turn, else null
export function ChatOverviewCard(props: { overview: ChatOverview; locale: Locale }): JSX.Element;
```

- [ ] **Step 1: Write the failing tests**

Add to `tests/db/chat-admin.db.test.ts` (imports: `getChatDraftSource`, `getChatOverview` from `@/features/chat/server`, `saveChatSettings` from `@/features/settings/server`; clear `prisma.setting` in `beforeEach` as `tests/db/chat-answer.db.test.ts` does):

```ts
describe("getChatDraftSource (plan 3C decision 5)", () => {
  it("gives the searched question of a NO_ANSWER turn as one line, and nothing for any other turn", async () => {
    const c = await conversation();
    const searched = await turn(c.id, { outcome: "NO_ANSWER", answer: null, question: "แล้วที่จอดรถล่ะ", standaloneQuery: "ที่จอดรถนิสิต  อยู่ที่ไหน" });
    const asked = await turn(c.id, { outcome: "NO_ANSWER", answer: null, question: "หอพัก\nเปิดเมื่อไร", standaloneQuery: null });
    const answered = await turn(c.id);
    expect(await getChatDraftSource(searched.id)).toEqual({ turnId: searched.id, title: "ที่จอดรถนิสิต อยู่ที่ไหน" });
    expect(await getChatDraftSource(asked.id)).toEqual({ turnId: asked.id, title: "หอพัก เปิดเมื่อไร" });
    expect(await getChatDraftSource(answered.id)).toBeNull();
    expect(await getChatDraftSource(MISSING)).toBeNull();
    expect(await getChatDraftSource("not-an-id")).toBeNull();
  });
});

describe("getChatOverview (spec 3 §9)", () => {
  it("counts today against the budget and the last 7 days by outcome", async () => {
    await saveChatSettings({ chatEnabled: true, chatDailyLimit: 500 });
    const c = await conversation();
    const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60_000);
    await turn(c.id);
    await turn(c.id, { outcome: "NO_ANSWER", answer: null });
    await turn(c.id, { outcome: "ERROR", answer: null });
    await turn(c.id, { createdAt: daysAgo(3) });
    await turn(c.id, { outcome: "NO_ANSWER", answer: null, createdAt: daysAgo(6) });
    await turn(c.id, { createdAt: daysAgo(8) });
    expect(await getChatOverview()).toEqual({ enabled: true, today: 3, dailyLimit: 500, week: { total: 5, answered: 2, noAnswer: 2 } });
  });

  it("reads zeros when nothing was asked, with the default budget while the chatbot is off", async () => {
    expect(await getChatOverview()).toEqual({ enabled: false, today: 0, dailyLimit: 2000, week: { total: 0, answered: 0, noAnswer: 0 } });
  });
});
```

(`today: 3` holds unless the test runs in the first seconds after midnight in Bangkok with the three "now" rows on both sides of it; the rows are created together, so they are on one side.)

Create `src/features/chat/components/admin/chat-overview-card.test.tsx`:

```tsx
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChatOverviewCard } from "./chat-overview-card";

const render = (week = { total: 40, answered: 30, noAnswer: 8 }, locale: "th" | "en" = "th") =>
  renderToStaticMarkup(<ChatOverviewCard overview={{ enabled: true, today: 120, dailyLimit: 2000, week }} locale={locale} />);

describe("the Chatbot card of the admin home (spec 3 §9)", () => {
  it("shows today against the budget, the share answered and the unanswered count, with links into /admin/chat", () => {
    const html = render();
    expect(html).toContain("120 / 2,000");
    expect(html).toContain("75%");
    expect(html).toContain('href="/admin/chat?tab=unanswered"');
    expect(html).toContain('href="/admin/chat?tab=conversations"');
    expect(html).toMatch(/data-testid="dash-chat-noAnswer"[^>]*>8</);
  });

  it("shows a dash for the share when nothing was asked in 7 days", () => {
    expect(render({ total: 0, answered: 0, noAnswer: 0 })).toContain("–");
  });

  it("says that the chatbot is off", () => {
    const html = renderToStaticMarkup(<ChatOverviewCard overview={{ enabled: false, today: 0, dailyLimit: 2000, week: { total: 3, answered: 1, noAnswer: 2 } }} locale="th" />);
    expect(html).toContain("ปิดอยู่");
  });
});
```

Run: `npx vitest run src/features/chat/components/admin`; `npx tsc --noEmit`
Expected: FAIL.

- [ ] **Step 2: The services**

Add to `src/features/chat/_internal/admin.service.ts` (imports: `getChatSettings` from `@/features/settings/server`, `logger`, `turnsToday` from `./limits`, `ChatOverview` type added to `types.ts`):

```ts
/** The longest title the article form takes (the articles feature's limit). */
const ARTICLE_TITLE_MAX = 500;

/**
 * What /admin/articles/new?fromChat= starts from (plan 3C decision 5): the question the chatbot found nothing for, on
 * one line. It is text a visitor or the model wrote: a draft title for a person to rewrite, nothing more. null for a
 * turn that does not exist or was answered.
 */
export async function getChatDraftSource(turnId: string): Promise<{ turnId: string; title: string } | null> {
  if (!z.uuid().safeParse(turnId).success) return null;
  const turn = await prisma.chatTurn.findUnique({ where: { id: turnId }, select: { id: true, outcome: true, question: true, standaloneQuery: true } });
  if (!turn || turn.outcome !== "NO_ANSWER") return null;
  const title = Array.from((turn.standaloneQuery ?? turn.question).replace(/\s+/g, " ").trim()).slice(0, ARTICLE_TITLE_MAX).join("");
  return { turnId: turn.id, title };
}

/**
 * The numbers of the admin home's Chatbot card (spec 3 §9): questions today against the budget, and the last 7 days by
 * outcome. Counted from the rows that still exist. Never throws: null when the numbers cannot be read.
 */
export async function getChatOverview(): Promise<ChatOverview | null> {
  try {
    const settings = await getChatSettings();
    const [today, rows] = await Promise.all([
      turnsToday(),
      prisma.$queryRaw<Array<{ total: number; answered: number; no_answer: number }>>`
        SELECT count(*)::int AS total,
               count(*) FILTER (WHERE outcome = 'ANSWERED')::int AS answered,
               count(*) FILTER (WHERE outcome = 'NO_ANSWER')::int AS no_answer
        FROM chat_turns
        WHERE created_at >= now() - interval '7 days'`,
    ]);
    const week = rows[0] ?? { total: 0, answered: 0, no_answer: 0 };
    return { enabled: settings.chatEnabled, today, dailyLimit: settings.chatDailyLimit, week: { total: week.total, answered: week.answered, noAnswer: week.no_answer } };
  } catch (err) {
    logger.error("chat overview not loaded", { component: "chat", err: err instanceof Error ? err.name : typeof err });
    return null;
  }
}
```

Confirm the articles feature's title limit (`z.string().trim().min(1).max(500)` in its validation) and use its exported constant if one exists through a public face; otherwise keep the local number with its comment.

- [ ] **Step 3: The card**

Messages (`chat.ts`):

```ts
  "achat.card.title": { th: "Chatbot", en: "Chatbot" },
  "achat.card.off": { th: "ปิดอยู่", en: "Switched off" },
  "achat.card.today": { th: "คำถามวันนี้ / งบรายวัน", en: "Questions today / daily budget" },
  "achat.card.answered": { th: "ตอบได้ใน 7 วัน", en: "Answered in 7 days" },
  "achat.card.noAnswer": { th: "ตอบไม่ได้ใน 7 วัน", en: "Unanswered in 7 days" },
```

Create `src/features/chat/components/admin/chat-overview-card.tsx`:

```tsx
import Link from "next/link";
import { FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import type { ChatOverview } from "../../_internal/types";

/** The dashboard's card surface (its `Card` belongs to the dashboard feature, so the classes are copied, not imported). */
const CARD = "rounded-[16px] border border-line bg-surface shadow-[var(--shadow-float)]";
const TILE = "flex h-full flex-col gap-1 rounded-[12px] border border-line p-4";

/**
 * The "Chatbot" card of the admin home (spec 3 §9), for supervisors and admins: questions today against the budget,
 * the share answered and the number unanswered in the last 7 days. The page passes it into the dashboard as a slot.
 */
export function ChatOverviewCard({ overview, locale }: { overview: ChatOverview; locale: Locale }) {
  const t = makeT(locale);
  const number = new Intl.NumberFormat(locale === "th" ? "th-TH" : "en-GB", { maximumFractionDigits: 0 });
  const { week } = overview;
  const share = week.total > 0 ? `${Math.round((week.answered / week.total) * 100)}%` : "–";

  return (
    <section aria-labelledby="dash-chat-title" data-testid="dash-chat" className={`${CARD} flex flex-col gap-4 p-5 sm:p-6`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="dash-chat-title" className="text-card font-bold text-ink">
          {t("achat.card.title")}
        </h2>
        {overview.enabled ? null : <span className="chip">{t("achat.card.off")}</span>}
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <li className={TILE}>
          <span className="text-body font-semibold text-ink-2">{t("achat.card.today")}</span>
          <span className="text-section font-bold leading-tight text-ink" data-testid="dash-chat-today">
            {number.format(overview.today)} / {number.format(overview.dailyLimit)}
          </span>
        </li>
        <li>
          <Link href="/admin/chat?tab=conversations" className={`${TILE} hover:bg-soft ${FOCUS_RING}`}>
            <span className="text-body font-semibold text-ink-2">{t("achat.card.answered")}</span>
            <span className="text-section font-bold leading-tight text-ink" data-testid="dash-chat-answered">
              {share}
            </span>
          </Link>
        </li>
        <li>
          <Link href="/admin/chat?tab=unanswered" className={`${TILE} hover:bg-soft ${FOCUS_RING}`}>
            <span className="text-body font-semibold text-ink-2">{t("achat.card.noAnswer")}</span>
            <span className="text-section font-bold leading-tight text-ink" data-testid="dash-chat-noAnswer">
              {number.format(week.noAnswer)}
            </span>
          </Link>
        </li>
      </ul>
    </section>
  );
}
```

The test expects `120 / 2,000` in Thai: `th-TH` formats with Arabic digits and a comma; if the project's `wholeNumber` helper gives another form, use the helper and adjust the test to its output. Export the card and `getChatOverview`, `getChatDraftSource`, `type ChatOverview` from `src/features/chat/server.ts`.

- [ ] **Step 4: The admin home**

`src/features/dashboard/components/dashboard-view.tsx`: add a prop `chat?: ReactNode` (document it next to `questions`: "the chatbot's card (plan 3C), drawn by the chat feature and passed in by the page") and render `{chat}` right after `{questions}`.

`src/app/admin/page.tsx`:

```tsx
import { ChatOverviewCard, getChatOverview } from "@/features/chat/server";

  const manager = user.role === "ADMIN" || user.role === "SUPERVISOR";
  const [data, counts, overview] = await Promise.all([loadDashboard(user.role === "ADMIN"), getDeskCounts(user), manager ? getChatOverview() : null]);
  // Plan 3C decision 7: not while the chatbot is off and nothing was asked in 7 days.
  const chat = overview && (overview.enabled || overview.week.total > 0) ? <ChatOverviewCard overview={overview} locale={locale} /> : null;
```

Pass `chat={chat}` to `DashboardView`, and render `{chat}` after `{questions}` in the fallback branch too. Update the page's doc comment.

- [ ] **Step 5: `?fromChat=` in the new-article page**

`src/app/admin/articles/new/page.tsx`: after the `fromQuestion` handling and before the plain form,

```tsx
  const fromChat = (await searchParams).fromChat;
  if (typeof fromChat === "string" && questionId === undefined) {
    // Plan 3C decision 5: what people asked the chatbot is for supervisors and admins.
    if (user.role !== "ADMIN" && user.role !== "SUPERVISOR") forbidden();
    const draft = await getChatDraftSource(fromChat);
    if (!draft) notFound();
    return (
      <ArticleForm
        article={null}
        categories={categories}
        seed={{ title: draft.title, content: "", categoryId: null, createPath: "/api/v1/admin/articles", noticeKey: "art.seed.chat" }}
      />
    );
  }
```

(move the `categories` line above this block; import `getChatDraftSource` from `@/features/chat/server`). Message in `content.ts`, next to `art.seed.notice`:

```ts
  "art.seed.chat": {
    th: "ชื่อบทความนี้มาจากคำถามที่ chatbot ตอบไม่ได้ โปรดแก้ชื่อและเขียนเนื้อหาก่อนบันทึก",
    en: "This title comes from a question the chatbot could not answer. Edit the title and write the content before saving.",
  },
```

Read `article-form.tsx` and `toFormState(article, seed)` first: confirm that a seed with an empty `content` and the ordinary `createPath` saves through the normal create route and lands on the article's edit page as an unseeded form does. Update the page's doc comment.

- [ ] **Step 6: Run every check, then look at it**

Run: `npx vitest run && npx tsc --noEmit && npx eslint src e2e tests && npm run test:db`
Expected: all pass.

In the dev server as the dev ADMIN: the admin home shows the Chatbot card under the questions card when there is a turn in the last 7 days; its two links open the two tabs; in the unanswered tab "เขียนบทความ" opens the article form with the question as its Thai title and the notice above the fields; saving makes a draft.

- [ ] **Step 7: Commit**

```bash
git add src/features/chat src/features/dashboard src/app/admin src/shared/lib/i18n/messages tests/db/chat-admin.db.test.ts
git commit -m "feat(3C): an unanswered question starts a draft article; the chatbot's numbers on the admin home

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: In a browser, and the README

**Files:**
- Create: `e2e/chat-admin.spec.ts`
- Modify: `e2e/global-setup.ts` (warm-up paths), `README.md`

- [ ] **Step 1: The spec**

Create `e2e/chat-admin.spec.ts`:

```ts
import { expect, test, type Browser } from "@playwright/test";
import { E2E_ENV } from "../playwright.config";
import { adminApi, E2E_STAFF, E2E_SUPERVISOR, lowerStaffAccount, makeSupervisor, signIn, signInAsAdmin } from "./staff";

/** Switches the chatbot on or off through the admin API, in a browser context of its own. */
async function setChat(browser: Browser, chatEnabled: boolean): Promise<void> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInAsAdmin(page, "/admin/settings");
  await adminApi(page, "put", "/api/v1/admin/settings/chat", { chatEnabled, chatDailyLimit: 2000 });
  await context.close();
}

test.describe.serial("the chatbot's admin side", () => {
  test.afterAll(async ({ browser }) => {
    await setChat(browser, false);
  });

  test("a supervisor reads an unanswered question, opens its conversation and starts a draft article from it; staff may not", async ({ page, browser }) => {
    test.setTimeout(150_000);
    const stamp = Date.now();
    const question = `zzzz qqqq ${stamp}`;
    await setChat(browser, true);

    // A visitor who is not signed in asks something no article covers.
    const visitor = await browser.newContext();
    const asked = await visitor.request.post("/api/v1/public/chat/messages", { data: { locale: "th", message: question }, headers: { origin: E2E_ENV.APP_URL } });
    expect(asked.status()).toBe(201);
    expect(((await asked.json()) as { data: { turn: { outcome: string } } }).data.turn.outcome).toBe("NO_ANSWER");
    await visitor.close();

    const adminContext = await browser.newContext();
    const admin = await adminContext.newPage();
    await signInAsAdmin(admin);
    await makeSupervisor(admin);
    await lowerStaffAccount(admin);
    // The admin home counts it.
    await admin.goto("/admin");
    await expect(admin.getByTestId("dash-chat")).toBeVisible();
    await adminContext.close();

    await signIn(page, E2E_SUPERVISOR, "/admin");
    await page.getByRole("link", { name: "Chatbot", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/chat/);
    const row = page.getByTestId("achat-unanswered").getByRole("row", { name: new RegExp(question) });
    await expect(row).toBeVisible();

    await row.getByRole("link", { name: `เปิดบทสนทนาของคำถาม: ${question}` }).click();
    await expect(page).toHaveURL(/\/admin\/chat\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("main")).toContainText(question);
    await expect(page.getByRole("main")).toContainText("ตอบไม่ได้");
    await expect(page.getByRole("main").locator("textarea, input[type=text]")).toHaveCount(0); // read-only

    await page.goto("/admin/chat?tab=unanswered");
    await page.getByRole("link", { name: `เขียนบทความจากคำถาม: ${question}` }).click();
    await expect(page).toHaveURL(/\/admin\/articles\/new\?fromChat=/);
    await expect(page.getByTestId("article-seed-notice")).toContainText("chatbot ตอบไม่ได้");
    await expect(page.locator(`input[value="${question}"]`)).toHaveCount(1);

    await page.goto("/admin/chat?tab=conversations&flag=noAnswer");
    await expect(page.getByTestId("achat-conversations").getByRole("link", { name: question })).toBeVisible();

    // A member of staff has no menu entry and no page.
    const staffContext = await browser.newContext();
    const staff = await staffContext.newPage();
    await signIn(staff, E2E_STAFF, "/admin");
    await expect(staff.getByRole("link", { name: "Chatbot", exact: true })).toHaveCount(0);
    const refused = await staff.goto("/admin/chat");
    expect(refused?.status()).toBe(403);
    expect((await staff.request.get("/api/v1/admin/chat/conversations")).status()).toBe(403);
    await staffContext.close();
  });
});
```

Notes: use the test id the project's 403 page already has (`admin-forbidden`, see `e2e/auth.spec.ts`) if asserting on the status of a streamed page proves unreliable. The row's accessible name contains the question because its first cell does. If the title input is not matched by `input[value=…]` (a controlled input reflects `value` as a property), assert with `page.getByLabel(<the form's Thai title label>)` and `toHaveValue(question)`.

`e2e/global-setup.ts`: add to `WARM_UP_PATHS`: `"/admin/chat"`, `"/admin/chat/00000000-0000-0000-0000-000000000000"`, `"/admin/articles/new?fromChat=00000000-0000-0000-0000-000000000000"`, `"/api/v1/admin/chat/conversations"`.

- [ ] **Step 2: Run it**

Never with `npm run test:db` running. From the worktree:

```bash
rm -rf .next-e2e
caffeinate -dims npx playwright test e2e/chat-admin.spec.ts > /tmp/ufaq-e2e-chat-admin.log 2>&1; tail -40 /tmp/ufaq-e2e-chat-admin.log
```

Expected: 1 passed. Then the whole suite once, the same way, into `/tmp/ufaq-e2e-all.log`: every spec passes.

- [ ] **Step 3: The README**

Add a section `## Chatbot` after `## Questions` (same voice and line width as the sections around it), covering exactly:

- What it is: an assistant in the Portal that answers only from published articles (spec 3); a floating button on every Portal page and the page `/th/chat`, `/en/chat`; one whole answer per question, shown only after the server checked that it cites a passage it was given; plain text; the cited articles as links.
- **Before switching it on** (`/admin/settings`, card "Chatbot", ADMIN only; off by default): `AI_PROVIDER=gemini` with `GEMINI_API_KEY` set (with `fake` it answers `[fake] …`); the worker running (`npm run worker`: it indexes articles and deletes old conversations); Redis reachable (without it every question is refused with 503); the privacy policy says that messages are sent to the AI provider and kept for 90 days; behind a proxy, `CLIENT_IP_HEADER` / `TRUSTED_PROXIES` set as in "Production: client IP and rate limits", because without a trusted client address every visitor who is not signed in shares one hourly counter.
- The limits, as a short list: 500 characters a message; 20 questions a conversation; 20 questions an hour per address for someone not signed in (everyone behind one campus NAT shares it) and 40 an hour per account; the daily budget of the settings card (default 2,000, counted from midnight in Bangkok, every outcome counts); 30 seconds a question. The two caps "20 a conversation" and "the daily budget" are checked before the answer is made, so questions sent at the same moment can pass them by a few: they are soft caps.
- What is stored: `chat_conversations`, `chat_turns` (the question, the rewritten search question, the outcome, the answer, 👍/👎), `chat_turn_sources` (the cited article and its title at that time). No IP address and no user agent. A conversation of someone not signed in is tied to a random token kept in the tab's `sessionStorage` (only its SHA-256 is stored); a signed-in person's is tied to the account and listed at `/th/chat`.
- Deletion: 90 days after the last message (the worker's daily job `sweep-chat-conversations`, also at worker start); at once by its owner; with the account; a deleted article takes its citations with it and the stored answer stays.
- Who reads it: `/admin/chat` for SUPERVISOR and ADMIN only: "คำถามที่ตอบไม่ได้" (with "เขียนบทความ", which opens a new article titled by the question) and "บทสนทนา" (filter by 👎, no answer, error). No screen and no API says whose conversation it is. The admin home shows the Chatbot card to the same roles; the AI usage card has a `CHAT` row for everyone who sees it.
- The API, as the table of spec §11 with the error codes.
- Known limits: an answer is grounded by citation, not proven: the server checks that the model cites a passage, not that the text follows from it, so the notice "คำตอบอาจผิดได้" stays; the model's output length is not capped at the provider (an over-long answer is discarded as an error after it was paid for); there is no streaming.

Also add `sweep-chat-conversations` wherever the README lists the worker's jobs, and the chat routes wherever it lists `/admin` pages or the menu.

- [ ] **Step 4: Run every check and commit**

Run: `npx tsc --noEmit && npx eslint src e2e tests && npx vitest run && npm run test:db`
Expected: all pass.

```bash
git add e2e README.md
git commit -m "test(3C): the chatbot's admin side in a browser; docs: the Chatbot section of the README

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Spec coverage

| Spec | Task |
|---|---|
| §9 menu "Chatbot" for SUPERVISOR and ADMIN, 403 for others | 2 (guard, menu, routes), 4 |
| §9 tab "คำถามที่ตอบไม่ได้": NO_ANSWER turns, newest first, 50 a page, searched text, language, time, date filter, link to the conversation, "เขียนบทความ" | 2, 3 (`fromChat`) |
| §9 tab "บทสนทนา": list with first question, size, language, last time, flags and their filter; a read-only conversation page | 2 |
| §9 overview card; the AI usage card's `CHAT` row (done in 3A) | 3 |
| §10 deletion by age | 1 |
| §11 the three admin routes, no `user_id` | 2 |
| §2 no screen or API says whose conversation it is | 2 (service selects, tests) |
| §15 README | 4 |
