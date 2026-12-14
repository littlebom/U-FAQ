# U-FAQ 2B: Asking a Question Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A person can send a question from the Portal with attachments, confirm it by email, and follow it through a signed link. Staff pages come in plan 2C; account pages in plan 2D.

**Architecture:** `src/features/questions` gains its pure rules (input, file type, link signature, asker view), one service that creates, verifies, reads and deletes questions, and a notifier that queues emails. Three public API routes and two Portal pages sit on top. Files are written through the `FileStore` of plan 2A before the database transaction, and removed when it fails.

**Tech Stack:** Next.js 16.4.6, Prisma 7.10.1, PostgreSQL 17, BullMQ on Redis, zod 4, Vitest, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-14-u-faq-2-questions-design.md` (§6 asking, §9 attachments, §10 emails and jobs, §11 errors and limits, §14 step 2B). Plan 2A: `docs/superpowers/plans/2026-12-14-u-faq-2a-roles-schema.md`.

## Global Constraints

- Before writing code that touches Next.js APIs, read the relevant guide in `node_modules/next/dist/docs/`. This is Next 16: `params` and `searchParams` are promises, the middleware file is `src/proxy.ts`.
- Write the failing test first, see it fail, then write the code.
- Feature boundaries: `src/shared` never imports `src/features`. Other code imports a feature only through `index.ts` (client-safe), `server.ts` (server-only), `worker.ts` (what the worker process starts) or a small public module such as `features/auth/roles.ts`, `features/auth/client-ip.ts`, `features/auth/env.ts`.
- Type scale: only `text-display/title/section/card/reading/body/note/tag/field`. No `<footer>` element. Every UI string is a key in `src/shared/lib/i18n/messages/*.ts` with `th` and `en`; keys are globally unique.
- Mutating API routes call `assertSameOrigin(request, process.env.APP_URL ?? "")` first, parse with zod, answer through `ok` / `fail` / `handleApiError`.
- Never log emails, names, question text, file names or question links. A log line may carry the question `id` only.
- A question's `body` is plain text and is rendered as text. `answerHtml` passes through `sanitizeHtml` before it is shown.
- Limits (spec §11): 5 questions an hour per IP, 3 an hour per email, 30 suggest calls a minute per IP, 10 calls a minute per IP for the question-link page and its APIs.
- Attachments (spec §9): JPEG, PNG, WebP, PDF; at most 5 MB each, 3 per question; the type is read from the first bytes, never from the name or the declared type.
- Database safety: never `prisma migrate reset`, never `prisma migrate dev`. This plan has no migration. No Docker runs (the compose file and the Dockerfile are edited, not executed).
- Ports: never use or stop 3000 or 3010. E2E runs on 3011.
- `next build` only with `NEXT_DIST_DIR=.next-e2e`. E2E: `rm -rf .next-e2e; caffeinate -dims npx playwright test > <log outside the worktree> 2>&1`. Never run `test:db` and E2E at the same time. Never download a browser.
- Never commit `.superpowers/`, `.claude/`, `.env`, `.local-services/` or `.next-e2e/`. Never print `.env`.
- Checks: `npx tsc --noEmit`, `npx eslint src e2e tests`, `npx vitest run`, `npm run test:db`.
- Every commit message ends with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Work on branch `feat/2b-asking`, cut from `main`.

## Decisions

1. **An anonymous sender never receives the question link in the API answer.** The link travels by email only; otherwise the email check could be skipped. A signed-in sender receives it, because the account already proves the address.
2. **Until plan 2D, a signed-in asker follows the question through the same signed link** (`/[locale]/questions/<id>.<signature>`). Plan 2D adds `/account/questions` and points the redirect and the `question-received` email there.
3. **`question-new` is sent in this plan**, when a question becomes `OPEN`, to every active SUPERVISOR, or to every active ADMIN when there is none. Its link, `/admin/questions/<id>`, exists from plan 2C. The README says to keep the question system `CLOSED` until 2C is deployed.
4. **Rate limits for sending are strict.** `hitRateLimit` gets `onUnavailable: "deny"`: without Redis the request is refused with 503 (spec §11). Suggest and link limits stay lenient, like search.
5. **The email key of the rate limit is a SHA-256 of the address**, so no address sits in a Redis key.
6. **A failed verification email deletes the question again** and answers 503: an unverified question nobody can confirm is useless. A failed `question-received` or `question-new` is logged and does not undo anything.
7. **Lexical suggestions.** `searchArticles` gets `mode: "lexical"`: no embedding call, no `SearchLog` row, `semantic: "off"`.
8. **Upload size.** The route refuses a request whose `Content-Length` is over 17 MB with 413 before reading it, then checks each file. `experimental.proxyClientMaxBodySize` is set to `20mb` so that a later change of the proxy matcher cannot cut uploads silently.
9. **`Referrer-Policy: no-referrer` for the link page** comes from `headers()` in `next.config.ts`; the page also sets `robots: noindex` and the `referrer` metadata.
10. **Production must name its upload directory.** `validateEnv` refuses to boot in production without `UPLOAD_DIR`. The compose file gives `web` and `worker` one shared volume at `/data/uploads`. Uploaded files are written `0600` in a `0700` directory.
11. **From the 2A review, carried here:** the closed-question note shown to the asker is decided in plan 2C (it owns closing); orphan files left by a crash between the file write and the transaction are accepted for now (keys are random, the files are private and unreachable).

## File Structure

| File | Responsibility |
|---|---|
| `src/features/questions/_internal/constants.ts` | every number of spec §9 and §11 |
| `src/features/questions/_internal/validation.ts` | zod input of the ask form |
| `src/features/questions/_internal/file-type.ts` | type from the first bytes, safe file name, the checks of one upload |
| `src/features/questions/_internal/question-link.ts` | sign and check `<id>.<signature>` |
| `src/features/questions/_internal/asker-view.ts` | what the asker sees: four statuses, no staff data |
| `src/features/questions/_internal/rate-limit.ts` | the three limits |
| `src/features/questions/_internal/notify.ts` | who gets which email |
| `src/features/questions/_internal/cleanup.ts` | delete questions with their files, the sweep of unconfirmed ones (no import of other features: the worker loads it) |
| `src/features/questions/_internal/ask.service.ts` | create, verify, read for the asker, open an attachment |
| `src/features/questions/_internal/sweep.ts` | the daily schedule |
| `src/features/questions/server.ts` | server-only face |
| `src/features/questions/worker.ts` | what `worker.ts` starts |
| `src/features/questions/components/portal/ask-form.tsx` | the form, with suggestions |
| `src/features/questions/components/portal/verify-button.tsx` | "ยืนยันคำถาม" |
| `src/features/questions/components/portal/ask-entry.tsx` | the "ถามเจ้าหน้าที่" entry, hidden when closed |
| `src/app/api/v1/public/questions/route.ts` | `POST` multipart |
| `src/app/api/v1/public/questions/suggest/route.ts` | `GET` |
| `src/app/api/v1/public/questions/[ref]/verify/route.ts` | `POST` |
| `src/app/api/v1/public/questions/[ref]/attachments/[attachmentId]/route.ts` | `GET` |
| `src/app/[locale]/ask/page.tsx` | the ask page |
| `src/app/[locale]/questions/[ref]/page.tsx` | the question-link page |

---

### Task 1: Lexical search and the suggest API

**Files:**
- Modify: `src/features/search/_internal/search.service.ts`, `src/features/search/_internal/types.ts`
- Create: `src/features/questions/_internal/constants.ts`, `src/features/questions/_internal/rate-limit.ts`, `src/features/questions/server.ts`, `src/app/api/v1/public/questions/suggest/route.ts`, `tests/db/questions-suggest.db.test.ts`
- Modify: `src/shared/lib/infra/rate-limit.ts`, `src/shared/lib/infra/rate-limit.test.ts`

**Interfaces:**
- Produces: `searchArticles({ query, locale, limit?, mode?: "hybrid" | "lexical" })`; `SearchResult.semantic: "ok" | "unavailable" | "off"`.
- Produces: `hitRateLimit({ ..., onUnavailable?: "allow" | "deny" })`; `RateLimitResult = { allowed: true } | { allowed: false; retryAfterSec: number; unavailable?: true }`.
- Produces, from `@/features/questions/server`: `checkSuggestLimit(ip)`, `checkLinkLimit(ip)`, `checkAskLimit(ip, email)`, all `Promise<RateLimitResult>`; `QUESTION_LIMITS`.

- [ ] **Step 1: Failing unit tests for the strict rate limit**

Read `src/shared/lib/infra/rate-limit.test.ts` and add, in its style (it already builds a fake store):

```ts
describe("onUnavailable: deny", () => {
  it("refuses when there is no store", async () => {
    expect(await hitRateLimit({ key: "k", limit: 5, windowSec: 60, store: null, onUnavailable: "deny" })).toEqual({
      allowed: false,
      retryAfterSec: 30,
      unavailable: true,
    });
  });

  it("refuses when the store throws", async () => {
    const store = { incr: () => Promise.reject(new Error("down")), expire: () => Promise.resolve(1) };
    expect(await hitRateLimit({ key: "k", limit: 5, windowSec: 60, store, onUnavailable: "deny" })).toMatchObject({
      allowed: false,
      unavailable: true,
    });
  });

  it("still allows by default", async () => {
    expect(await hitRateLimit({ key: "k", limit: 5, windowSec: 60, store: null })).toEqual({ allowed: true });
  });
});
```

Run: `npx vitest run src/shared/lib/infra/rate-limit.test.ts`
Expected: FAIL (the option does not exist; the first two answer `{ allowed: true }`).

- [ ] **Step 2: The strict option**

In `src/shared/lib/infra/rate-limit.ts`:

```ts
export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSec: number; unavailable?: true };

/** How long a caller is told to wait when the counter itself cannot be reached. */
const UNAVAILABLE_RETRY_SEC = 30;
```

Rename `allow(reason)` to `unavailable(reason, mode)` and make it answer by mode:

```ts
function unavailable(reason: string, mode: "allow" | "deny"): RateLimitResult {
  const now = Date.now();
  if (now - lastWarning > 60_000) {
    lastWarning = now;
    logger.warn(mode === "deny" ? "rate limit unavailable: request refused" : "rate limit not applied", { component: "rate-limit", reason });
  }
  return mode === "deny" ? { allowed: false, retryAfterSec: UNAVAILABLE_RETRY_SEC, unavailable: true } : { allowed: true };
}
```

Add to the options of `hitRateLimit`:

```ts
  /** what to answer when Redis is absent, fails or is slow · default "allow" (search) · "deny" where a limit must hold (spec 2 §11) */
  onUnavailable?: "allow" | "deny";
```

and use `unavailable("no store", opts.onUnavailable ?? "allow")` and `unavailable(message, opts.onUnavailable ?? "allow")` at the two places that called `allow`. Update the doc comment: "Without Redis … the hit is allowed (or refused, with `onUnavailable: "deny"`)".

Run: `npx vitest run src/shared/lib/infra/rate-limit.test.ts` → PASS.

- [ ] **Step 3: Constants and the three limits**

Create `src/features/questions/_internal/constants.ts`:

```ts
/** Spec 2 §9 and §11: every number of the question system, in this one file. */
export const TITLE_MIN = 5;
export const TITLE_MAX = 200;
export const BODY_MIN = 10;
export const BODY_MAX = 5000;
export const NAME_MAX = 100;

export const MAX_FILES = 3;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
/** The whole multipart request: three files and the text fields. Checked against Content-Length before reading. */
export const MAX_REQUEST_BYTES = 17 * 1024 * 1024;
export const FILE_NAME_MAX = 150;

export const SUGGEST_MIN_CHARS = 3;
export const SUGGEST_LIMIT = 5;
export const SUGGEST_DEBOUNCE_MS = 400;

/** An unverified question is deleted after this many days (spec 2 §10). */
export const UNVERIFIED_DAYS = 7;
export const SWEEP_UNVERIFIED_EVERY_MS = 24 * 60 * 60_000;

export const QUESTION_LIMITS = {
  askPerIp: { limit: 5, windowSec: 3600 },
  askPerEmail: { limit: 3, windowSec: 3600 },
  suggest: { limit: 30, windowSec: 60 },
  link: { limit: 10, windowSec: 60 },
} as const;
```

Create `src/features/questions/_internal/rate-limit.ts`:

```ts
import { createHash } from "node:crypto";
import { hitRateLimit, type RateLimitResult } from "@/shared/lib/infra/rate-limit";
import { QUESTION_LIMITS } from "./constants";

/** Requests without a trustworthy IP share one key: stricter, not looser (as in search). */
const ipKey = (prefix: string, ip: string | null) => (ip ? `${prefix}:${ip}` : `${prefix}:no-trusted-ip`);

/** No address in a Redis key: the key carries a hash of it. */
const emailKey = (email: string) => `ask-email:${createHash("sha256").update(email).digest("hex").slice(0, 32)}`;

export function checkSuggestLimit(ip: string | null): Promise<RateLimitResult> {
  return hitRateLimit({ key: ipKey("ask-suggest", ip), ...QUESTION_LIMITS.suggest });
}

/** The question-link page and its two APIs share one counter per client. */
export function checkLinkLimit(ip: string | null): Promise<RateLimitResult> {
  return hitRateLimit({ key: ipKey("ask-link", ip), ...QUESTION_LIMITS.link });
}

/**
 * Sending a question: 5 an hour per client, 3 an hour per address (lower case). Strict: when the counter cannot be
 * reached the answer is `unavailable`, and the route answers 503 (spec 2 §11).
 */
export async function checkAskLimit(ip: string | null, email: string): Promise<RateLimitResult> {
  const byIp = await hitRateLimit({ key: ipKey("ask-ip", ip), ...QUESTION_LIMITS.askPerIp, onUnavailable: "deny" });
  if (!byIp.allowed) return byIp;
  return hitRateLimit({ key: emailKey(email), ...QUESTION_LIMITS.askPerEmail, onUnavailable: "deny" });
}
```

Create `src/features/questions/server.ts`:

```ts
import "server-only";

/** The server-only face of the questions feature (spec 2). Other code imports from here, never from _internal. */
export { QUESTION_LIMITS, SUGGEST_LIMIT, SUGGEST_MIN_CHARS } from "./_internal/constants";
export { checkAskLimit, checkLinkLimit, checkSuggestLimit } from "./_internal/rate-limit";
```

- [ ] **Step 4: Failing db test for suggestions**

Create `tests/db/questions-suggest.db.test.ts` (it follows `tests/db/search-api.db.test.ts`; read that file and `tests/db/search-helpers.ts` first for `article`, `staffUser`, `axisProvider`):

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET } from "@/app/api/v1/public/questions/suggest/route";
import { saveQuestionSettings } from "@/features/settings/server";
import { setAiProviderForTests } from "@/shared/lib/ai/provider";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";
import { article, axisProvider, staffUser } from "./search-helpers";

const { provider } = axisProvider([/รหัสผ่าน/]);
const embed = vi.spyOn(provider, "embed");
const ip = () => `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const get = (query: string, from = ip()) =>
  GET(new Request(`http://localhost:3000/api/v1/public/questions/suggest?${query}`, { headers: { "x-forwarded-for": from } }));
const items = async (res: Response) => ((await res.json()) as { data: { items: Array<{ title: string; path: string }> } }).data.items;

beforeAll(() => setAiProviderForTests(provider));
beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
  await prisma.searchLog.deleteMany();
  await saveQuestionSettings({ questionMode: "OPEN", answerReview: false });
  embed.mockClear();
});
afterAll(async () => {
  setAiProviderForTests(null);
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});

describe("GET /api/v1/public/questions/suggest (spec 2 §6)", () => {
  it("answers published articles that share words with the title, without an embedding call or a search log", async () => {
    const author = await staffUser();
    await article(author, { th: { title: "วิธีรีเซ็ตรหัสผ่าน", content: "<p>ขั้นตอน</p>", status: "PUBLISHED" } });
    await article(author, { th: { title: "ร่างที่ยังไม่เผยแพร่ รหัสผ่าน", content: "<p>x</p>", status: "DRAFT" } });

    const res = await get(`q=${encodeURIComponent("รีเซ็ตรหัสผ่าน")}&locale=th`);

    expect(res.status).toBe(200);
    const found = await items(res);
    expect(found.map((item) => item.title)).toEqual(["วิธีรีเซ็ตรหัสผ่าน"]);
    expect(found[0].path).toMatch(/^\/th\/a\//);
    expect(embed).not.toHaveBeenCalled();
    expect(await prisma.searchLog.count()).toBe(0);
  });

  it("answers nothing for fewer than three characters, and nothing while questions are closed", async () => {
    await article(await staffUser(), { th: { title: "วิธีรีเซ็ตรหัสผ่าน", content: "<p>x</p>", status: "PUBLISHED" } });
    expect(await items(await get(`q=${encodeURIComponent("รห")}&locale=th`))).toEqual([]);
    await saveQuestionSettings({ questionMode: "CLOSED", answerReview: false });
    expect(await items(await get(`q=${encodeURIComponent("รีเซ็ตรหัสผ่าน")}&locale=th`))).toEqual([]);
  });

  it("answers at most five", async () => {
    const author = await staffUser();
    for (let n = 1; n <= 7; n += 1) {
      await article(author, { th: { title: `รีเซ็ตรหัสผ่าน แบบที่ ${n}`, content: "<p>x</p>", status: "PUBLISHED" } });
    }
    expect(await items(await get(`q=${encodeURIComponent("รีเซ็ตรหัสผ่าน")}&locale=th`))).toHaveLength(5);
  });

  it("answers 429 with Retry-After after 30 calls in a minute from one client", async () => {
    const from = ip();
    for (let n = 0; n < 30; n += 1) expect((await get("q=abc&locale=th", from)).status).toBe(200);
    const limited = await get("q=abc&locale=th", from);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("answers 422 for an unknown language", async () => {
    expect((await get("q=abc&locale=fr")).status).toBe(422);
  });
});
```

Run: `npx tsc --noEmit` → FAIL (no route).

- [ ] **Step 5: Lexical mode**

`src/features/search/_internal/types.ts`, in `SearchResult`:

```ts
  /** "unavailable": the query could not be embedded, so only exact words were searched (spec §10) · "off": the caller asked for words only */
  semantic: "ok" | "unavailable" | "off";
```

`src/features/search/_internal/search.service.ts`, replace the head and the tail of `searchArticles`:

```ts
/**
 * Spec §8 searchArticles: the Portal search. Both ways run at once; the results are fused with RRF.
 * `mode: "lexical"` (spec 2 §6, suggestions under the ask form): exact words only, so typing costs no embedding
 * call, and nothing is written to the search log.
 */
export async function searchArticles(params: { query: string; locale: Locale; limit?: number; mode?: "hybrid" | "lexical" }): Promise<SearchResult> {
  const checked = normalizeQuery(params.query);
  if (!checked.ok) throw invalidQuery();
  const { query } = checked;
  const lexical = params.mode === "lexical";
  const limit = clamp(params.limit ?? RESULT_LIMIT, 1, CANDIDATE_LIMIT);
  const [meaning, words] = await Promise.all([lexical ? null : byMeaning(query, params.locale), byWords(query, params.locale)]);
```

```ts
  if (lexical) return { query, hits, semantic: "off" };
  await logSearch(query, params.locale, hits.length);
  return { query, hits, semantic: meaning ? "ok" : "unavailable" };
}
```

Then `grep -rn '"unavailable"' src --include='*.ts' --include='*.tsx'` and make sure no code treats a value other than `"ok"` as an error without checking for `"unavailable"`; adapt if one does.

- [ ] **Step 6: The route**

Create `src/app/api/v1/public/questions/suggest/route.ts`:

```ts
import { z } from "zod";
import { articlePath, cleanQuery } from "@/features/articles/server";
import { requestClientIp } from "@/features/auth/client-ip";
import { checkSuggestLimit, SUGGEST_LIMIT, SUGGEST_MIN_CHARS } from "@/features/questions/server";
import { searchArticles } from "@/features/search/server";
import { getQuestionSettings } from "@/features/settings/server";
import { LOCALES } from "@/shared/lib/i18n/config";
import { fail, ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

const query = z.object({ q: z.string().max(200).default(""), locale: z.enum(LOCALES).default("th") });

/** Spec 2 §6: articles near the title a person is typing into the ask form. Words only: no AI call, no search log. */
export async function GET(request: Request) {
  try {
    const { q, locale } = query.parse(cleanQuery(new URL(request.url).searchParams));
    const limit = await checkSuggestLimit(requestClientIp(request.headers));
    if (!limit.allowed) {
      const response = fail("RATE_LIMITED", "เรียกบ่อยเกินไป กรุณารอสักครู่", 429);
      response.headers.set("Retry-After", String(limit.retryAfterSec));
      return response;
    }
    const text = q.trim();
    if (Array.from(text).length < SUGGEST_MIN_CHARS || (await getQuestionSettings()).questionMode === "CLOSED") return ok({ items: [] });
    const { hits } = await searchArticles({ query: text, locale, limit: SUGGEST_LIMIT, mode: "lexical" });
    return ok({
      items: hits.map((hit) => ({ title: hit.title, path: articlePath(locale, hit.slug), contentLocale: hit.contentLocale })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
```

Run: `npx tsc --noEmit && npm run test:db`
Expected: clean; `questions-suggest.db.test.ts` passes with 5 tests; every other db test still passes.

- [ ] **Step 7: Commit**

```bash
npx eslint src tests && npx vitest run
git add src tests
git commit -m "feat(2B): suggestions for the ask form: lexical search, a strict rate limit option, the question limits

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The pure rules of asking

**Files:**
- Create: `src/features/questions/_internal/validation.ts`, `validation.test.ts`, `file-type.ts`, `file-type.test.ts`, `question-link.ts`, `question-link.test.ts`, `asker-view.ts`, `asker-view.test.ts`
- Modify: `src/features/questions/index.ts`, `src/features/questions/server.ts`

**Interfaces:**
- Produces:
  - `askInput(anonymous: boolean)` → zod schema; `type AskInput = { title: string; body: string; categoryId?: string; locale: Locale; name?: string; email?: string }`
  - `detectAttachmentType(bytes: Uint8Array): AttachmentType | null` where `AttachmentType = { mime: "image/jpeg" | "image/png" | "image/webp" | "application/pdf"; ext: "jpg" | "png" | "webp" | "pdf" }`
  - `safeFileName(original: string, ext: string): string`
  - `checkUploads(files: ReadonlyArray<{ name: string; bytes: Uint8Array }>): CheckedUpload[]` (throws `AppError` 422) where `CheckedUpload = { fileName: string; mimeType: string; size: number; bytes: Uint8Array }`
  - `questionRef(id: string, secret: string): string`, `parseQuestionRef(ref: string, secret: string): string | null`
  - `type AskerStatus = "PENDING_VERIFY" | "RECEIVED" | "ANSWERED" | "CLOSED"`, `askerStatus(status: QuestionStatus): AskerStatus`

- [ ] **Step 1: Failing tests**

Create `src/features/questions/_internal/validation.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { askInput } from "./validation";

const base = { title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้างครับ", locale: "th" };

describe("askInput", () => {
  it("accepts a signed-in question without a name or an email, and ignores them when sent", () => {
    const parsed = askInput(false).parse({ ...base, name: "x", email: "a@example.com" });
    expect(parsed).toEqual({ title: base.title, body: base.body, locale: "th" });
  });

  it("requires a name and an email from an anonymous sender, and lowers the email", () => {
    expect(askInput(true).safeParse(base).success).toBe(false);
    expect(askInput(true).parse({ ...base, name: " สมชาย ", email: " Somchai@Example.com " })).toMatchObject({
      name: "สมชาย",
      email: "somchai@example.com",
    });
    expect(askInput(true).safeParse({ ...base, name: "ส", email: "not an email" }).success).toBe(false);
  });

  it("keeps the title within 5 to 200 characters and the body within 10 to 5,000, after trimming", () => {
    const ok = askInput(false);
    expect(ok.safeParse({ ...base, title: "  ก ข  " }).success).toBe(false);
    expect(ok.safeParse({ ...base, title: "ก".repeat(200) }).success).toBe(true);
    expect(ok.safeParse({ ...base, title: "ก".repeat(201) }).success).toBe(false);
    expect(ok.safeParse({ ...base, body: "สั้นไป" }).success).toBe(false);
    expect(ok.safeParse({ ...base, body: "ก".repeat(5000) }).success).toBe(true);
    expect(ok.safeParse({ ...base, body: "ก".repeat(5001) }).success).toBe(false);
  });

  it("keeps line breaks inside the body", () => {
    expect(askInput(false).parse({ ...base, body: "บรรทัดแรก\nบรรทัดที่สอง" }).body).toBe("บรรทัดแรก\nบรรทัดที่สอง");
  });

  it("accepts a category id only as a uuid, and a language only as th or en", () => {
    const ok = askInput(false);
    expect(ok.safeParse({ ...base, categoryId: "0b0f6f0e-0000-4000-8000-000000000001" }).success).toBe(true);
    expect(ok.safeParse({ ...base, categoryId: "abc" }).success).toBe(false);
    expect(ok.safeParse({ ...base, locale: "fr" }).success).toBe(false);
  });
});
```

Create `src/features/questions/_internal/file-type.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { MAX_FILE_BYTES } from "./constants";
import { checkUploads, detectAttachmentType, safeFileName } from "./file-type";

const bytes = (...values: number[]) => new Uint8Array([...values, 0, 0, 0, 0, 0, 0, 0, 0]);
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const WEBP = bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50);
const PDF = bytes(0x25, 0x50, 0x44, 0x46, 0x2d);
const EXE = bytes(0x4d, 0x5a, 0x90, 0x00);

describe("detectAttachmentType", () => {
  it("knows the four types by their first bytes", () => {
    expect(detectAttachmentType(JPEG)).toEqual({ mime: "image/jpeg", ext: "jpg" });
    expect(detectAttachmentType(PNG)).toEqual({ mime: "image/png", ext: "png" });
    expect(detectAttachmentType(WEBP)).toEqual({ mime: "image/webp", ext: "webp" });
    expect(detectAttachmentType(PDF)).toEqual({ mime: "application/pdf", ext: "pdf" });
  });

  it("refuses everything else: another format, an empty file, a cut signature, a RIFF that is not WebP", () => {
    expect(detectAttachmentType(EXE)).toBeNull();
    expect(detectAttachmentType(new Uint8Array())).toBeNull();
    expect(detectAttachmentType(new Uint8Array([0x89, 0x50, 0x4e]))).toBeNull();
    expect(detectAttachmentType(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45))).toBeNull();
    expect(detectAttachmentType(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
  });
});

describe("safeFileName", () => {
  it("keeps a plain name and sets the extension the system detected", () => {
    expect(safeFileName("ใบสมัคร.PDF", "pdf")).toBe("ใบสมัคร.pdf");
    expect(safeFileName("photo.png", "jpg")).toBe("photo.jpg");
  });

  it("drops folders, control characters and characters a file system dislikes", () => {
    expect(safeFileName("../../etc/passwd", "pdf")).toBe("passwd.pdf");
    expect(safeFileName("C:\\Users\\me\\a<b>:c\"d|e?f*.png", "png")).toBe("abcdef.png");
    expect(safeFileName("a\u0000b\r\nc.pdf", "pdf")).toBe("abc.pdf");
    expect(safeFileName("...hidden", "png")).toBe("hidden.png");
  });

  it("answers a default for an empty name and cuts a long one to 150 characters", () => {
    expect(safeFileName("", "pdf")).toBe("file.pdf");
    expect(safeFileName("///", "pdf")).toBe("file.pdf");
    const long = safeFileName(`${"ก".repeat(300)}.pdf`, "pdf");
    expect(Array.from(long)).toHaveLength(150);
    expect(long.endsWith(".pdf")).toBe(true);
  });
});

describe("checkUploads", () => {
  it("answers each file with the detected type and a safe name", () => {
    expect(checkUploads([{ name: "a.png", bytes: PNG }, { name: "b.txt", bytes: PDF }])).toEqual([
      { fileName: "a.png", mimeType: "image/png", size: PNG.length, bytes: PNG },
      { fileName: "b.pdf", mimeType: "application/pdf", size: PDF.length, bytes: PDF },
    ]);
    expect(checkUploads([])).toEqual([]);
  });

  it("refuses the whole upload for one bad file, with a code the form can show", () => {
    expect(() => checkUploads([{ name: "a.png", bytes: PNG }, { name: "virus.png", bytes: EXE }])).toThrow(
      expect.objectContaining({ code: "FILE_TYPE", statusCode: 422 }),
    );
    expect(() => checkUploads([{ name: "big.pdf", bytes: new Uint8Array(MAX_FILE_BYTES + 1) }])).toThrow(
      expect.objectContaining({ code: "FILE_TOO_LARGE", statusCode: 422 }),
    );
    expect(() => checkUploads(Array.from({ length: 4 }, () => ({ name: "a.png", bytes: PNG })))).toThrow(
      expect.objectContaining({ code: "TOO_MANY_FILES", statusCode: 422 }),
    );
  });
});
```

Create `src/features/questions/_internal/question-link.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { parseQuestionRef, questionRef } from "./question-link";

const SECRET = "test-only-secret-0123456789abcdef0123";
const ID = "0b0f6f0e-0000-4000-8000-000000000001";

describe("the question link", () => {
  it("is the id, a dot and 43 URL-safe characters, the same every time", () => {
    const ref = questionRef(ID, SECRET);
    expect(ref).toMatch(new RegExp(`^${ID}\\.[A-Za-z0-9_-]{43}$`));
    expect(questionRef(ID, SECRET)).toBe(ref);
  });

  it("gives the id back for a link it made", () => {
    expect(parseQuestionRef(questionRef(ID, SECRET), SECRET)).toBe(ID);
  });

  it("refuses a wrong signature, another id, another secret, a cut link and anything that is not a link", () => {
    const ref = questionRef(ID, SECRET);
    const other = "0b0f6f0e-0000-4000-8000-000000000002";
    expect(parseQuestionRef(`${ref.slice(0, -1)}${ref.endsWith("A") ? "B" : "A"}`, SECRET)).toBeNull();
    expect(parseQuestionRef(`${other}.${ref.split(".")[1]}`, SECRET)).toBeNull();
    expect(parseQuestionRef(ref, `${SECRET}x`)).toBeNull();
    expect(parseQuestionRef(ref.slice(0, -5), SECRET)).toBeNull();
    for (const bad of ["", ID, `${ID}.`, "warmup", `not-a-uuid.${ref.split(".")[1]}`, `${ref}.extra`]) {
      expect(parseQuestionRef(bad, SECRET), bad).toBeNull();
    }
  });
});
```

Create `src/features/questions/_internal/asker-view.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { askerStatus } from "./asker-view";

describe("askerStatus (spec 2 §6)", () => {
  it("shows the asker four statuses and hides how the desk works", () => {
    expect(askerStatus("PENDING_VERIFY")).toBe("PENDING_VERIFY");
    for (const status of ["OPEN", "ASSIGNED", "IN_REVIEW"] as const) expect(askerStatus(status), status).toBe("RECEIVED");
    expect(askerStatus("ANSWERED")).toBe("ANSWERED");
    expect(askerStatus("CLOSED")).toBe("CLOSED");
  });
});
```

Run: `npx vitest run src/features/questions` → FAIL (modules missing).

- [ ] **Step 2: `validation.ts`**

```ts
import { z } from "zod";
import { LOCALES, type Locale } from "@/shared/lib/i18n/config";
import { BODY_MAX, BODY_MIN, NAME_MAX, TITLE_MAX, TITLE_MIN } from "./constants";

const fields = {
  title: z.string().trim().min(TITLE_MIN).max(TITLE_MAX),
  /** plain text: line breaks inside are kept, the ends are trimmed */
  body: z.string().trim().min(BODY_MIN).max(BODY_MAX),
  categoryId: z.uuid().optional(),
  locale: z.enum(LOCALES),
};

const signedIn = z.object(fields);
const anonymous = z.object({
  ...fields,
  name: z.string().trim().min(1).max(NAME_MAX),
  email: z.string().trim().toLowerCase().pipe(z.email().max(320)),
});

export interface AskInput {
  title: string;
  body: string;
  categoryId?: string;
  locale: Locale;
  /** anonymous senders only: a signed-in sender's name and address come from the account */
  name?: string;
  email?: string;
}

/** The text fields of the ask form (spec 2 §6). Unknown fields, and a signed-in sender's name and email, are dropped. */
export function askInput(isAnonymous: boolean): z.ZodType<AskInput> {
  return isAnonymous ? anonymous : signedIn;
}
```

If `tsc` rejects the return type because of zod's input/output typing, type the function as `(isAnonymous: boolean) => { parse(value: unknown): AskInput; safeParse(value: unknown): { success: boolean } }` through the two schemas' own types (`typeof anonymous | typeof signedIn`); the behaviour stays as tested.

- [ ] **Step 3: `file-type.ts`**

```ts
import { AppError } from "@/shared/lib/utils/errors";
import { FILE_NAME_MAX, MAX_FILE_BYTES, MAX_FILES } from "./constants";

export interface AttachmentType {
  mime: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
  ext: "jpg" | "png" | "webp" | "pdf";
}

const at = (bytes: Uint8Array, offset: number, signature: readonly number[]) => signature.every((value, index) => bytes[offset + index] === value);

/**
 * The type of an upload, read from its first bytes (spec 2 §9). The sender's file name and declared type are never
 * believed. Anything that is not one of the four is refused: null.
 */
export function detectAttachmentType(bytes: Uint8Array): AttachmentType | null {
  if (at(bytes, 0, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg", ext: "jpg" };
  if (at(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: "image/png", ext: "png" };
  if (at(bytes, 0, [0x52, 0x49, 0x46, 0x46]) && at(bytes, 8, [0x57, 0x45, 0x42, 0x50])) return { mime: "image/webp", ext: "webp" };
  if (at(bytes, 0, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { mime: "application/pdf", ext: "pdf" };
  return null;
}

/**
 * The name shown for a download: the sender's own name without folders, control characters and characters a file
 * system refuses, with the extension of the detected type, at most 150 characters. Never used as a path: files are
 * stored under a key the server makes.
 */
export function safeFileName(original: string, ext: string): string {
  const last = original.split(/[\\/]/).pop() ?? "";
  const cleaned = last
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex -- control characters are exactly what must go
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  const stem = cleaned.replace(/\.[^.]*$/, "").trim() || "file";
  const room = FILE_NAME_MAX - ext.length - 1;
  return `${Array.from(stem).slice(0, room).join("")}.${ext}`;
}

export interface CheckedUpload {
  fileName: string;
  mimeType: string;
  size: number;
  bytes: Uint8Array;
}

/** Every file of one question, or none: one bad file refuses the whole request with 422 (spec 2 §9). */
export function checkUploads(files: ReadonlyArray<{ name: string; bytes: Uint8Array }>): CheckedUpload[] {
  if (files.length > MAX_FILES) throw new AppError("TOO_MANY_FILES", "แนบไฟล์ได้ไม่เกิน 3 ไฟล์", 422);
  return files.map((file) => {
    if (file.bytes.length > MAX_FILE_BYTES) throw new AppError("FILE_TOO_LARGE", "ไฟล์แนบต้องไม่เกิน 5 MB ต่อไฟล์", 422);
    const type = detectAttachmentType(file.bytes);
    if (!type) throw new AppError("FILE_TYPE", "แนบได้เฉพาะไฟล์ JPEG, PNG, WebP และ PDF", 422);
    return { fileName: safeFileName(file.name, type.ext), mimeType: type.mime, size: file.bytes.length, bytes: file.bytes };
  });
}
```

- [ ] **Step 4: `question-link.ts`**

```ts
import { createHmac, timingSafeEqual } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const sign = (id: string, secret: string): Buffer => createHmac("sha256", secret).update(`question-link:${id}`).digest();

/**
 * `<id>.<signature>`: the last path segment of a question's own link (spec 2 §6). The signature is the HMAC-SHA256
 * (32 bytes, base64url) of the id under the app secret, so the same link can be made again for every email and no
 * token is stored. Changing the secret voids every link.
 */
export function questionRef(id: string, secret: string): string {
  return `${id}.${sign(id, secret).toString("base64url")}`;
}

/** The question id of a link this app made, or null. The signatures are compared in constant time. */
export function parseQuestionRef(ref: string, secret: string): string | null {
  const parts = ref.split(".");
  if (parts.length !== 2) return null;
  const [id, signature] = parts;
  if (!UUID.test(id) || !/^[A-Za-z0-9_-]{43}$/.test(signature)) return null;
  const given = Buffer.from(signature, "base64url");
  const expected = sign(id, secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return id;
}
```

- [ ] **Step 5: `asker-view.ts`**

```ts
import type { QuestionStatus } from "./transitions";

/** What an asker is told (spec 2 §6): who has the question, and whether it is in review, is the desk's own business. */
export type AskerStatus = "PENDING_VERIFY" | "RECEIVED" | "ANSWERED" | "CLOSED";

export function askerStatus(status: QuestionStatus): AskerStatus {
  if (status === "OPEN" || status === "ASSIGNED" || status === "IN_REVIEW") return "RECEIVED";
  return status;
}

/** A question as its asker sees it. No staff name, no review note, no draft: `answerHtml` is set only once ANSWERED. */
export interface AskerQuestion {
  id: string;
  number: number;
  status: AskerStatus;
  locale: "th" | "en";
  title: string;
  body: string;
  categoryName: string | null;
  createdAt: string;
  attachments: Array<{ id: string; fileName: string; size: number }>;
  answerHtml: string | null;
  answeredAt: string | null;
}
```

- [ ] **Step 6: Exports**

`src/features/questions/index.ts`, add:

```ts
export type { AskerQuestion, AskerStatus } from "./_internal/asker-view";
export { BODY_MAX, BODY_MIN, MAX_FILE_BYTES, MAX_FILES, NAME_MAX, SUGGEST_DEBOUNCE_MS, SUGGEST_MIN_CHARS, TITLE_MAX, TITLE_MIN } from "./_internal/constants";
```

`src/features/questions/server.ts`, add:

```ts
export { askerStatus, type AskerQuestion, type AskerStatus } from "./_internal/asker-view";
export { MAX_REQUEST_BYTES } from "./_internal/constants";
export { checkUploads, type CheckedUpload } from "./_internal/file-type";
export { askInput, type AskInput } from "./_internal/validation";
```

Run: `npx vitest run src/features/questions && npx tsc --noEmit && npx eslint src`
Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git add src
git commit -m "feat(2B): the pure rules of asking: input, file type from the first bytes, the signed link, the asker's view

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: The three emails

**Files:**
- Modify: `src/shared/lib/email/templates.ts`, `src/shared/lib/email/templates.test.ts`, `src/shared/lib/i18n/messages/email.ts`

**Interfaces:**
- Produces three more members of `EmailSpec`:
  - `{ template: "question-verify"; vars: { siteName: string; title: string; url: string; days: number } }`
  - `{ template: "question-received"; vars: { siteName: string; number: number; title: string; url: string } }`
  - `{ template: "question-new"; vars: { siteName: string; number: number; title: string; url: string } }`

- [ ] **Step 1: Failing tests**

Append to `src/shared/lib/email/templates.test.ts`, inside `describe("renderEmail", ...)`:

```ts
  it("renders question-verify with the title, the link and the seven days, in both languages", () => {
    const vars = { siteName: "U-FAQ", title: "ขอใบรับรอง <b>ด่วน</b>", url: "http://localhost:3000/th/questions/abc.def", days: 7 };
    const th = renderEmail({ template: "question-verify", vars }, "th");
    const en = renderEmail({ template: "question-verify", vars }, "en");
    expect(th.subject).toBe("ยืนยันคำถามของคุณถึง U-FAQ");
    expect(en.subject).toBe("Confirm your question to U-FAQ");
    expect(th.html).toContain(`href="${vars.url}"`);
    expect(th.html).toContain("ขอใบรับรอง &lt;b&gt;ด่วน&lt;/b&gt;");
    expect(th.html).not.toContain("<b>ด่วน</b>");
    expect(th.text).toContain("7 วัน");
    expect(en.text).toContain("7 days");
    expect(en.text).toContain(vars.url);
  });

  it("renders question-received with the reference number", () => {
    const vars = { siteName: "U-FAQ", number: 1234, title: "ขอใบรับรอง", url: "http://localhost:3000/th/questions/abc.def" };
    const th = renderEmail({ template: "question-received", vars }, "th");
    expect(th.subject).toBe("เราได้รับคำถาม #1234 แล้ว");
    expect(th.text).toContain("ขอใบรับรอง");
    expect(th.text).toContain(vars.url);
    expect(renderEmail({ template: "question-received", vars }, "en").subject).toBe("We received your question #1234");
  });

  it("renders question-new for staff with the number and the title, and nothing about the asker", () => {
    const vars = { siteName: "U-FAQ", number: 1234, title: "ขอใบรับรอง", url: "http://localhost:3000/admin/questions/abc" };
    const en = renderEmail({ template: "question-new", vars }, "en");
    expect(en.subject).toBe("New question #1234 is waiting to be assigned");
    expect(en.text).toContain("ขอใบรับรอง");
    expect(en.text).toContain(vars.url);
    expect(renderEmail({ template: "question-new", vars }, "th").subject).toBe("มีคำถามใหม่ #1234 รอมอบหมาย");
  });
```

Run: `npx vitest run src/shared/lib/email/templates.test.ts` → FAIL (tsc: unknown templates).

- [ ] **Step 2: Messages**

Append to `MESSAGES` in `src/shared/lib/i18n/messages/email.ts`:

```ts
  "email.questionVerify.subject": { th: "ยืนยันคำถามของคุณถึง {siteName}", en: "Confirm your question to {siteName}" },
  "email.questionVerify.intro": {
    th: "เราได้รับคำถาม \"{title}\" กดปุ่มด้านล่างเพื่อยืนยันว่าอีเมลนี้เป็นของคุณ แล้วเจ้าหน้าที่จะเริ่มดำเนินการ",
    en: "We have your question \"{title}\". Use the button below to confirm this email address is yours; staff start on it after that.",
  },
  "email.questionVerify.action": { th: "เปิดคำถามเพื่อยืนยัน", en: "Open the question to confirm" },
  "email.questionVerify.keep": {
    th: "เก็บอีเมลนี้ไว้ ลิงก์เดียวกันนี้ใช้ติดตามคำถามและอ่านคำตอบ",
    en: "Keep this email: the same link shows the progress of your question and its answer.",
  },
  "email.questionVerify.expiry": {
    th: "คำถามที่ไม่ได้ยืนยันภายใน {days} วันจะถูกลบ",
    en: "A question that is not confirmed within {days} days is deleted.",
  },
  "email.questionVerify.ignore": {
    th: "ถ้าคุณไม่ได้ส่งคำถามนี้ ไม่ต้องทำอะไร",
    en: "If you did not send this question, you can ignore this email.",
  },
  "email.questionReceived.subject": { th: "เราได้รับคำถาม #{number} แล้ว", en: "We received your question #{number}" },
  "email.questionReceived.intro": {
    th: "{siteName} ได้รับคำถาม \"{title}\" แล้ว เลขอ้างอิงคือ #{number}",
    en: "{siteName} has your question \"{title}\". Its reference number is #{number}.",
  },
  "email.questionReceived.action": { th: "ติดตามคำถาม", en: "Follow your question" },
  "email.questionReceived.next": {
    th: "เมื่อเจ้าหน้าที่ตอบ เราจะส่งอีเมลถึงคุณอีกครั้ง",
    en: "We will email you again when staff have answered.",
  },
  "email.questionNew.subject": { th: "มีคำถามใหม่ #{number} รอมอบหมาย", en: "New question #{number} is waiting to be assigned" },
  "email.questionNew.intro": {
    th: "มีคำถามใหม่ใน {siteName}: \"{title}\" (#{number})",
    en: "There is a new question in {siteName}: \"{title}\" (#{number}).",
  },
  "email.questionNew.action": { th: "เปิดคำถาม", en: "Open the question" },
  "email.questionNew.note": {
    th: "อีเมลนี้ส่งถึงหัวหน้างานทุกคน",
    en: "This email goes to every supervisor.",
  },
```

- [ ] **Step 3: Templates**

In `src/shared/lib/email/templates.ts`, extend `EmailSpec`:

```ts
export type EmailSpec =
  | { template: "test"; vars: { siteName: string } }
  | { template: "magic-link"; vars: { siteName: string; url: string; minutes: number } }
  | { template: "question-verify"; vars: { siteName: string; title: string; url: string; days: number } }
  | { template: "question-received"; vars: { siteName: string; number: number; title: string; url: string } }
  | { template: "question-new"; vars: { siteName: string; number: number; title: string; url: string } };
```

and add the cases to `renderEmail`:

```ts
    case "question-verify": {
      const { siteName, title, url, days } = spec.vars;
      return compose(
        locale,
        t("email.questionVerify.subject", { siteName }),
        [t("email.questionVerify.intro", { title }), t("email.questionVerify.keep"), t("email.questionVerify.expiry", { days }), t("email.questionVerify.ignore")],
        { label: t("email.questionVerify.action"), url },
      );
    }
    case "question-received": {
      const { siteName, number, title, url } = spec.vars;
      return compose(
        locale,
        t("email.questionReceived.subject", { number }),
        [t("email.questionReceived.intro", { siteName, title, number }), t("email.questionReceived.next")],
        { label: t("email.questionReceived.action"), url },
      );
    }
    case "question-new": {
      const { siteName, number, title, url } = spec.vars;
      return compose(
        locale,
        t("email.questionNew.subject", { number }),
        [t("email.questionNew.intro", { siteName, title, number }), t("email.questionNew.note")],
        { label: t("email.questionNew.action"), url },
      );
    }
```

Run: `npx vitest run src/shared/lib && npx tsc --noEmit` → PASS.

- [ ] **Step 4: Commit**

```bash
npx eslint src
git add src
git commit -m "feat(2B): three emails: confirm a question, question received, new question for supervisors

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The ask service and its notifier

**Files:**
- Create: `src/features/questions/_internal/notify.ts`, `src/features/questions/_internal/cleanup.ts`, `src/features/questions/_internal/ask.service.ts`, `tests/db/questions-ask.db.test.ts`
- Modify: `src/features/questions/server.ts`, `tests/db/env.ts`

**Interfaces:**
- Consumes: Task 2 (`AskInput`, `CheckedUpload`, `questionRef`, `parseQuestionRef`, `askerStatus`, `AskerQuestion`), Task 3 (templates), plan 2A (`transition`, `getFileStore`, `newStorageKey`, Prisma models).
- Produces, from `@/features/questions/server`:
  - `createQuestion(input: AskInput, uploads: CheckedUpload[], asker: CurrentUser | null): Promise<{ id: string; ref: string; status: "OPEN" | "PENDING_VERIFY" }>`
  - `verifyQuestion(id: string): Promise<"verified" | "already" | "not_found">`
  - `getAskerQuestion(id: string): Promise<AskerQuestion | null>`
  - `openAskerAttachment(questionId: string, attachmentId: string): Promise<{ fileName: string; mimeType: string; size: number; stream: ReadableStream<Uint8Array> } | null>`
  - `deleteQuestions(ids: readonly string[]): Promise<number>`
  - `sweepUnverifiedQuestions(now?: Date): Promise<number>`
  - `questionIdOfRef(ref: string): string | null`, `refOfQuestion(id: string): string`, `questionUrl(locale: Locale, id: string): string`

- [ ] **Step 1: The test environment gets an upload directory**

In `tests/db/env.ts`, add at the top `import os from "node:os";` and `import path from "node:path";`, and at the end:

```ts
// Attachments of the db run go to a throwaway directory, never to the development one.
process.env.UPLOAD_DIR = path.join(os.tmpdir(), "ufaq-test-uploads");
```

- [ ] **Step 2: Failing db tests**

Create `tests/db/questions-ask.db.test.ts`:

```ts
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));
// Emails are asserted as queued jobs: no worker runs here, and nothing is sent.
vi.mock("@/shared/lib/email/email.queue", () => ({ enqueueEmail: vi.fn(() => Promise.resolve()) }));

import {
  createQuestion,
  deleteQuestions,
  getAskerQuestion,
  openAskerAttachment,
  questionIdOfRef,
  refOfQuestion,
  sweepUnverifiedQuestions,
  verifyQuestion,
} from "@/features/questions/server";
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";

const sent = vi.mocked(enqueueEmail);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const upload = (fileName = "photo.png") => ({ fileName, mimeType: "image/png", size: PNG.length, bytes: PNG });
const input = { title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้างครับ\nขอบคุณครับ", locale: "th" as const };
const anonymous = { ...input, name: "สมชาย", email: "asker@example.com" };
const stored = (key: string) => existsSync(path.join(process.env.UPLOAD_DIR!, key));
const person = (email: string, role: "USER" | "STAFF" | "SUPERVISOR" | "ADMIN", extra: { isActive?: boolean; locale?: "th" | "en" } = {}) =>
  prisma.user.create({ data: { email, name: email.split("@")[0], role, emailVerified: true, ...extra } });
const asUser = (user: { id: string; name: string; email: string }) => ({ id: user.id, name: user.name, email: user.email, role: "USER" as const, locale: "th" as const });
const templatesTo = (address: string) => sent.mock.calls.filter(([job]) => job.to === address).map(([job]) => job.template);

beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
  sent.mockClear();
  sent.mockImplementation(() => Promise.resolve());
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("createQuestion", () => {
  it("stores an anonymous question as unverified, with its files, and queues only the confirmation email", async () => {
    await person("head@example.com", "SUPERVISOR");

    const made = await createQuestion(anonymous, [upload(), upload("second.png")], null);

    expect(made.status).toBe("PENDING_VERIFY");
    expect(questionIdOfRef(made.ref)).toBe(made.id);
    const row = await prisma.question.findUniqueOrThrow({ where: { id: made.id }, include: { attachments: true, events: true } });
    expect(row).toMatchObject({ status: "PENDING_VERIFY", userId: null, verifiedAt: null, askerName: "สมชาย", askerEmail: "asker@example.com", locale: "th" });
    expect(row.attachments).toHaveLength(2);
    expect(row.attachments.every((file) => stored(file.storageKey))).toBe(true);
    expect(row.events.map((event) => event.type)).toEqual(["CREATED"]);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(sent.mock.calls[0][0]).toMatchObject({ to: "asker@example.com", locale: "th", template: "question-verify", vars: { title: input.title, days: 7 } });
    expect((sent.mock.calls[0][0].vars as { url: string }).url).toBe(`${process.env.APP_URL}/th/questions/${made.ref}`);
  });

  it("stores a signed-in question as open under the account, and tells the asker and every active supervisor", async () => {
    const user = await person("user@example.com", "USER");
    await person("head@example.com", "SUPERVISOR", { locale: "en" });
    await person("closed-head@example.com", "SUPERVISOR", { isActive: false });
    await person("admin@example.com", "ADMIN");
    await person("staff@example.com", "STAFF");

    const made = await createQuestion({ ...input, name: "ignored", email: "ignored@example.com" }, [], asUser(user));

    expect(made.status).toBe("OPEN");
    const row = await prisma.question.findUniqueOrThrow({ where: { id: made.id } });
    expect(row).toMatchObject({ status: "OPEN", userId: user.id, askerName: "user", askerEmail: "user@example.com" });
    expect(row.verifiedAt).not.toBeNull();
    expect(templatesTo("user@example.com")).toEqual(["question-received"]);
    expect(templatesTo("head@example.com")).toEqual(["question-new"]);
    expect(sent.mock.calls.find(([job]) => job.to === "head@example.com")![0]).toMatchObject({
      locale: "en",
      vars: { number: row.number, url: `${process.env.APP_URL}/admin/questions/${made.id}` },
    });
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it("tells the active admins when there is no active supervisor", async () => {
    const user = await person("user@example.com", "USER");
    await person("admin@example.com", "ADMIN");
    await person("closed-admin@example.com", "ADMIN", { isActive: false });
    await createQuestion(input, [], asUser(user));
    expect(templatesTo("admin@example.com")).toEqual(["question-new"]);
    expect(templatesTo("closed-admin@example.com")).toEqual([]);
  });

  it("refuses a category that does not exist or is hidden, and stores nothing", async () => {
    const hidden = await prisma.category.create({ data: { slug: "hidden", isActive: false } });
    for (const categoryId of [hidden.id, "0b0f6f0e-0000-4000-8000-00000000dead"]) {
      await expect(createQuestion({ ...anonymous, categoryId }, [upload()], null)).rejects.toMatchObject({ code: "CATEGORY_INVALID", statusCode: 422 });
    }
    expect(await prisma.question.count()).toBe(0);
    expect(sent).not.toHaveBeenCalled();
  });

  it("deletes the question and its files again when the confirmation email cannot be queued (503)", async () => {
    sent.mockRejectedValueOnce(new Error("redis down"));
    await expect(createQuestion(anonymous, [upload()], null)).rejects.toMatchObject({ code: "MAIL_UNAVAILABLE", statusCode: 503 });
    expect(await prisma.question.count()).toBe(0);
    expect(await prisma.questionAttachment.count()).toBe(0);
  });

  it("keeps a signed-in question when its emails cannot be queued", async () => {
    const user = await person("user@example.com", "USER");
    sent.mockRejectedValue(new Error("redis down"));
    const made = await createQuestion(input, [], asUser(user));
    expect(await prisma.question.findUniqueOrThrow({ where: { id: made.id } })).toMatchObject({ status: "OPEN" });
  });
});

describe("verifyQuestion", () => {
  it("opens the question once, writes the event, and tells the asker and the supervisors", async () => {
    await person("head@example.com", "SUPERVISOR");
    const made = await createQuestion(anonymous, [], null);
    sent.mockClear();

    expect(await verifyQuestion(made.id)).toBe("verified");

    const row = await prisma.question.findUniqueOrThrow({ where: { id: made.id }, include: { events: { orderBy: { createdAt: "asc" } } } });
    expect(row.status).toBe("OPEN");
    expect(row.verifiedAt).not.toBeNull();
    expect(row.events.map((event) => event.type)).toEqual(["CREATED", "VERIFIED"]);
    expect(templatesTo("asker@example.com")).toEqual(["question-received"]);
    expect(templatesTo("head@example.com")).toEqual(["question-new"]);

    sent.mockClear();
    expect(await verifyQuestion(made.id)).toBe("already");
    expect(sent).not.toHaveBeenCalled();
    expect(await prisma.questionEvent.count({ where: { questionId: made.id } })).toBe(2);
  });

  it("verifies once when two requests race", async () => {
    const made = await createQuestion(anonymous, [], null);
    const results = await Promise.all([verifyQuestion(made.id), verifyQuestion(made.id)]);
    expect(results.sort()).toEqual(["already", "verified"]);
    expect(await prisma.questionEvent.count({ where: { questionId: made.id, type: "VERIFIED" } })).toBe(1);
  });

  it("answers not_found for an id with no question", async () => {
    expect(await verifyQuestion("0b0f6f0e-0000-4000-8000-00000000dead")).toBe("not_found");
  });
});

describe("what the asker reads", () => {
  it("shows the question, its files and the four statuses, and never a draft", async () => {
    const category = await prisma.category.create({
      data: { slug: "docs", translations: { create: [{ locale: "th", name: "เอกสาร" }, { locale: "en", name: "Documents" }] } },
    });
    const made = await createQuestion({ ...anonymous, categoryId: category.id }, [upload()], null);

    const pending = await getAskerQuestion(made.id);
    expect(pending).toMatchObject({ status: "PENDING_VERIFY", title: input.title, body: input.body, categoryName: "เอกสาร", answerHtml: null });
    expect(pending!.attachments).toEqual([{ id: expect.any(String), fileName: "photo.png", size: PNG.length }]);

    const staff = await person("staff@example.com", "STAFF");
    await prisma.question.update({
      where: { id: made.id },
      data: { status: "ASSIGNED", assignedToId: staff.id, answerHtml: "<p>ร่าง</p>", reviewNote: "แก้ด้วย" },
    });
    expect(await getAskerQuestion(made.id)).toMatchObject({ status: "RECEIVED", answerHtml: null, answeredAt: null });
    expect(JSON.stringify(await getAskerQuestion(made.id))).not.toMatch(/staff|ร่าง|แก้ด้วย/);

    await prisma.question.update({
      where: { id: made.id },
      data: { status: "ANSWERED", answerHtml: '<p onclick="x()">คำตอบ</p><script>alert(1)</script>', answeredAt: new Date() },
    });
    const answered = await getAskerQuestion(made.id);
    expect(answered).toMatchObject({ status: "ANSWERED", answerHtml: "<p>คำตอบ</p>" });
    expect(answered!.answeredAt).not.toBeNull();
  });

  it("answers null for no question", async () => {
    expect(await getAskerQuestion("0b0f6f0e-0000-4000-8000-00000000dead")).toBeNull();
  });

  it("opens an attachment of the question, and nothing of another question", async () => {
    const first = await createQuestion(anonymous, [upload()], null);
    const second = await createQuestion({ ...anonymous, email: "other@example.com" }, [upload("other.png")], null);
    const file = await prisma.questionAttachment.findFirstOrThrow({ where: { questionId: first.id } });

    const opened = await openAskerAttachment(first.id, file.id);
    expect(opened).toMatchObject({ fileName: "photo.png", mimeType: "image/png", size: PNG.length });
    expect(new Uint8Array(await new Response(opened!.stream).arrayBuffer())).toEqual(PNG);
    expect(await openAskerAttachment(second.id, file.id)).toBeNull();
    expect(await openAskerAttachment(first.id, "0b0f6f0e-0000-4000-8000-00000000dead")).toBeNull();
  });

  it("makes and reads the link of a question", async () => {
    const made = await createQuestion(anonymous, [], null);
    expect(refOfQuestion(made.id)).toBe(made.ref);
    expect(questionIdOfRef(`${made.ref}x`)).toBeNull();
  });
});

describe("deleting", () => {
  it("deletes questions with their rows and their files", async () => {
    const made = await createQuestion(anonymous, [upload()], null);
    const key = (await prisma.questionAttachment.findFirstOrThrow()).storageKey;
    expect(await deleteQuestions([made.id])).toBe(1);
    expect(await prisma.question.count()).toBe(0);
    expect(await prisma.questionEvent.count()).toBe(0);
    expect(stored(key)).toBe(false);
    expect(await deleteQuestions([made.id])).toBe(0);
    expect(await deleteQuestions([])).toBe(0);
  });

  it("sweeps unverified questions older than seven days, and nothing else", async () => {
    const old = await createQuestion(anonymous, [upload()], null);
    const fresh = await createQuestion({ ...anonymous, email: "fresh@example.com" }, [], null);
    const verified = await createQuestion({ ...anonymous, email: "verified@example.com" }, [], null);
    await verifyQuestion(verified.id);
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60_000);
    await prisma.question.updateMany({ where: { id: { in: [old.id, verified.id] } }, data: { createdAt: eightDaysAgo } });
    const key = (await prisma.questionAttachment.findFirstOrThrow({ where: { questionId: old.id } })).storageKey;

    expect(await sweepUnverifiedQuestions()).toBe(1);

    expect((await prisma.question.findMany({ select: { id: true } })).map((row) => row.id).sort()).toEqual([fresh.id, verified.id].sort());
    expect(stored(key)).toBe(false);
  });
});
```

Run: `npx tsc --noEmit` → FAIL (the service does not exist).

- [ ] **Step 3: `notify.ts`**

```ts
import "server-only";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { asLocale, type Locale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { UNVERIFIED_DAYS } from "./constants";

const appUrl = () => (process.env.APP_URL ?? "").replace(/\/$/, "");

/** The asker's own link to a question (`ref` from question-link.ts). */
export const askerUrl = (locale: Locale, ref: string) => `${appUrl()}/${locale}/questions/${ref}`;
/** The desk page of a question (plan 2C). */
export const deskUrl = (id: string) => `${appUrl()}/admin/questions/${id}`;

/**
 * Who hears about a question that waits for a supervisor (spec 2 §10): every active SUPERVISOR, or every active ADMIN
 * when there is none.
 */
export async function deskRecipients(): Promise<Array<{ email: string; locale: Locale }>> {
  const select = { email: true, locale: true } as const;
  const supervisors = await prisma.user.findMany({ where: { role: "SUPERVISOR", isActive: true }, select });
  const rows = supervisors.length > 0 ? supervisors : await prisma.user.findMany({ where: { role: "ADMIN", isActive: true }, select });
  return rows.map((row) => ({ email: row.email, locale: asLocale(row.locale) }));
}

interface Notified {
  id: string;
  number: number;
  title: string;
  locale: Locale;
  askerEmail: string;
}

/** The confirmation email of an anonymous question. Throws when it cannot be queued: the caller undoes the question. */
export async function sendVerifyEmail(question: Notified, ref: string): Promise<void> {
  const siteName = siteNameOf(await getSettings(), question.locale);
  await enqueueEmail({
    to: question.askerEmail,
    locale: question.locale,
    template: "question-verify",
    vars: { siteName, title: question.title, url: askerUrl(question.locale, ref), days: UNVERIFIED_DAYS },
  });
}

/**
 * A question became OPEN: the asker gets `question-received`, the desk gets `question-new` (no asker data in it).
 * Never throws: the question is stored, and an email that could not be queued is logged with the question id only.
 */
export async function notifyQuestionOpen(question: Notified, ref: string): Promise<void> {
  try {
    const settings = await getSettings();
    const jobs = [
      enqueueEmail({
        to: question.askerEmail,
        locale: question.locale,
        template: "question-received",
        vars: { siteName: siteNameOf(settings, question.locale), number: question.number, title: question.title, url: askerUrl(question.locale, ref) },
      }),
      ...(await deskRecipients()).map((person) =>
        enqueueEmail({
          to: person.email,
          locale: person.locale,
          template: "question-new",
          vars: { siteName: siteNameOf(settings, person.locale), number: question.number, title: question.title, url: deskUrl(question.id) },
        }),
      ),
    ];
    const failed = (await Promise.allSettled(jobs)).filter((result) => result.status === "rejected").length;
    if (failed > 0) logger.error("question emails not queued", { component: "questions", questionId: question.id, failed });
  } catch (err) {
    logger.error("question emails not queued", { component: "questions", questionId: question.id, err: err instanceof Error ? err.name : typeof err });
  }
}
```

- [ ] **Step 4: `cleanup.ts`**

This file imports nothing from another feature: the worker loads it for the sweep, and must not load Portal components.

```ts
import "server-only";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { getFileStore } from "@/shared/lib/storage";
import { UNVERIFIED_DAYS } from "./constants";

/** Remove stored files. Never throws: a file that stays behind is logged (by count only) and harms nobody. */
export async function removeFiles(keys: readonly string[]): Promise<void> {
  const store = getFileStore();
  const results = await Promise.allSettled(keys.map((key) => store.delete(key)));
  const failed = results.filter((result) => result.status === "rejected").length;
  if (failed > 0) logger.error("question files not removed", { component: "questions", failed });
}

/** Delete questions with everything that hangs on them: rows by cascade, then the files on disk (spec 2 §9). */
export async function deleteQuestions(ids: readonly string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const files = await prisma.questionAttachment.findMany({ where: { questionId: { in: [...ids] } }, select: { storageKey: true } });
  const { count } = await prisma.question.deleteMany({ where: { id: { in: [...ids] } } });
  await removeFiles(files.map((file) => file.storageKey));
  return count;
}

/** The daily job `sweep-unverified-questions` (spec 2 §10): unconfirmed questions older than seven days, with their files. */
export async function sweepUnverifiedQuestions(now: Date = new Date()): Promise<number> {
  const before = new Date(now.getTime() - UNVERIFIED_DAYS * 24 * 60 * 60_000);
  const rows = await prisma.question.findMany({ where: { status: "PENDING_VERIFY", createdAt: { lt: before } }, select: { id: true } });
  const deleted = await deleteQuestions(rows.map((row) => row.id));
  if (deleted > 0) logger.info("unverified questions swept", { component: "questions", deleted });
  return deleted;
}
```

- [ ] **Step 5: `ask.service.ts`**

```ts
import "server-only";
import { sanitizeHtml } from "@/features/articles/server";
import { readAuthEnv } from "@/features/auth/env";
import type { CurrentUser } from "@/features/auth/server";
import type { Locale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { getFileStore, newStorageKey } from "@/shared/lib/storage";
import { AppError } from "@/shared/lib/utils/errors";
import { askerStatus, type AskerQuestion } from "./asker-view";
import { deleteQuestions, removeFiles } from "./cleanup";
import type { CheckedUpload } from "./file-type";
import { askerUrl, notifyQuestionOpen, sendVerifyEmail } from "./notify";
import { parseQuestionRef, questionRef } from "./question-link";
import { transition } from "./transitions";
import type { AskInput } from "./validation";

const secret = () => readAuthEnv(process.env).secret;

/** `<id>.<signature>` of a question, for its link. */
export const refOfQuestion = (id: string): string => questionRef(id, secret());
/** The question id of a link segment, or null when this app did not sign it. */
export const questionIdOfRef = (ref: string): string | null => parseQuestionRef(ref, secret());
/** The asker's full link to a question. */
export const questionUrl = (locale: Locale, id: string): string => askerUrl(locale, refOfQuestion(id));

/**
 * Store a question (spec 2 §6). Signed in: OPEN at once under the account. Anonymous: PENDING_VERIFY until the
 * address is confirmed through the emailed link. Files go to the store first, then every row in one transaction; a
 * failed transaction removes the files again.
 */
export async function createQuestion(
  input: AskInput,
  uploads: CheckedUpload[],
  asker: CurrentUser | null,
): Promise<{ id: string; ref: string; status: "OPEN" | "PENDING_VERIFY" }> {
  if (!asker && (!input.name || !input.email)) throw new AppError("VALIDATION_ERROR", "ข้อมูลไม่ถูกต้อง", 422);
  if (input.categoryId) {
    const category = await prisma.category.findFirst({ where: { id: input.categoryId, isActive: true }, select: { id: true } });
    if (!category) throw new AppError("CATEGORY_INVALID", "ไม่พบหมวดหมู่ที่เลือก", 422);
  }

  const store = getFileStore();
  const files = uploads.map((upload) => ({ ...upload, storageKey: newStorageKey() }));
  const written: string[] = [];
  const status = asker ? ("OPEN" as const) : ("PENDING_VERIFY" as const);
  let question: { id: string; number: number };
  try {
    for (const file of files) {
      await store.put(file.storageKey, file.bytes);
      written.push(file.storageKey);
    }
    question = await prisma.question.create({
      data: {
        status,
        locale: input.locale,
        title: input.title,
        body: input.body,
        categoryId: input.categoryId ?? null,
        askerName: asker ? asker.name : input.name!,
        askerEmail: (asker ? asker.email : input.email!).toLowerCase(),
        userId: asker?.id ?? null,
        verifiedAt: asker ? new Date() : null,
        attachments: { create: files.map(({ fileName, mimeType, size, storageKey }) => ({ fileName, mimeType, size, storageKey })) },
        events: { create: { type: "CREATED", actorId: asker?.id ?? null } },
      },
      select: { id: true, number: true },
    });
  } catch (error) {
    await removeFiles(written);
    throw error;
  }

  const ref = refOfQuestion(question.id);
  const notified = { id: question.id, number: question.number, title: input.title, locale: input.locale, askerEmail: (asker ? asker.email : input.email!).toLowerCase() };
  if (asker) {
    await notifyQuestionOpen(notified, ref);
  } else {
    try {
      await sendVerifyEmail(notified, ref);
    } catch {
      // Nobody can confirm a question whose email never left: take it back and say so (spec 2 §11).
      await deleteQuestions([question.id]);
      throw new AppError("MAIL_UNAVAILABLE", "ระบบส่งอีเมลไม่ได้ในขณะนี้ กรุณาลองใหม่ภายหลัง", 503);
    }
  }
  logger.info("question created", { component: "questions", questionId: question.id, status, files: files.length });
  return { id: question.id, ref, status };
}

/** The holder of the link confirms the address: PENDING_VERIFY becomes OPEN, once, whoever asks twice. */
export async function verifyQuestion(id: string): Promise<"verified" | "already" | "not_found"> {
  const question = await prisma.question.findUnique({
    where: { id },
    select: { id: true, number: true, status: true, assignedToId: true, title: true, locale: true, askerEmail: true },
  });
  if (!question) return "not_found";
  if (!transition(question, "verify", null, { answerReview: false }).ok) return "already";
  const changed = await prisma.$transaction(async (tx) => {
    // The status is checked again in the UPDATE itself: of two requests, one changes the row (spec 2 §5).
    const { count } = await tx.question.updateMany({ where: { id, status: "PENDING_VERIFY" }, data: { status: "OPEN", verifiedAt: new Date() } });
    if (count === 1) await tx.questionEvent.create({ data: { questionId: id, type: "VERIFIED" } });
    return count === 1;
  });
  if (!changed) return "already";
  await notifyQuestionOpen(question, refOfQuestion(id));
  logger.info("question verified", { component: "questions", questionId: id });
  return "verified";
}

/** A question as its asker sees it, or null. The answer is shown only once it has been sent, sanitized again. */
export async function getAskerQuestion(id: string): Promise<AskerQuestion | null> {
  const row = await prisma.question.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      status: true,
      locale: true,
      title: true,
      body: true,
      createdAt: true,
      answerHtml: true,
      answeredAt: true,
      category: { select: { translations: { select: { locale: true, name: true } } } },
      attachments: { select: { id: true, fileName: true, size: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!row) return null;
  const names = row.category?.translations ?? [];
  const answered = row.status === "ANSWERED";
  return {
    id: row.id,
    number: row.number,
    status: askerStatus(row.status),
    locale: row.locale,
    title: row.title,
    body: row.body,
    categoryName: (names.find((name) => name.locale === row.locale) ?? names.find((name) => name.locale === "th"))?.name ?? null,
    createdAt: row.createdAt.toISOString(),
    attachments: row.attachments,
    answerHtml: answered && row.answerHtml ? sanitizeHtml(row.answerHtml) : null,
    answeredAt: answered && row.answeredAt ? row.answeredAt.toISOString() : null,
  };
}

/** One attachment of one question, for a download. Null when the file is not of that question, or is gone. */
export async function openAskerAttachment(
  questionId: string,
  attachmentId: string,
): Promise<{ fileName: string; mimeType: string; size: number; stream: ReadableStream<Uint8Array> } | null> {
  const file = await prisma.questionAttachment.findFirst({
    where: { id: attachmentId, questionId },
    select: { fileName: true, mimeType: true, storageKey: true },
  });
  if (!file) return null;
  const opened = await getFileStore().open(file.storageKey);
  if (!opened) return null;
  return { fileName: file.fileName, mimeType: file.mimeType, size: opened.size, stream: opened.stream };
}

```

`openAskerAttachment` must answer null for an `attachmentId` that is not a uuid (the API test of Task 5 sends `not-a-uuid` and expects 404): return null before the query when the id does not match the uuid pattern.

`src/features/questions/server.ts`, add:

```ts
export { createQuestion, getAskerQuestion, openAskerAttachment, questionIdOfRef, questionUrl, refOfQuestion, verifyQuestion } from "./_internal/ask.service";
export { deleteQuestions, sweepUnverifiedQuestions } from "./_internal/cleanup";
```

Run: `npx tsc --noEmit && npm run test:db`
Expected: clean; `questions-ask.db.test.ts` passes (16 tests); everything else still passes.

- [ ] **Step 6: Commit**

```bash
npx eslint src tests && npx vitest run
git add src tests
git commit -m "feat(2B): the ask service: create with files, confirm by link, the asker's view, delete and sweep, emails

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The public API

**Files:**
- Create: `src/app/api/v1/public/questions/route.ts`, `src/app/api/v1/public/questions/[ref]/verify/route.ts`, `src/app/api/v1/public/questions/[ref]/attachments/[attachmentId]/route.ts`, `tests/db/questions-api.db.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 2, 4.
- Produces:
  - `POST /api/v1/public/questions` (multipart: `title`, `body`, `categoryId?`, `locale`, `name?`, `email?`, `files` repeated) → 201 `{ status: "PENDING_VERIFY" }` or `{ status: "OPEN", ref }`; 403 `QUESTIONS_CLOSED` / `LOGIN_REQUIRED`; 413 `TOO_LARGE`; 422; 429 `RATE_LIMITED`; 503 `LIMIT_UNAVAILABLE` / `MAIL_UNAVAILABLE`.
  - `POST /api/v1/public/questions/[ref]/verify` → 200 `{ status: "verified" | "already" }`; 404.
  - `GET /api/v1/public/questions/[ref]/attachments/[attachmentId]` → the file; 404.

- [ ] **Step 1: Failing db tests**

Create `tests/db/questions-api.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));
vi.mock("@/shared/lib/email/email.queue", () => ({ enqueueEmail: vi.fn(() => Promise.resolve()) }));

import { POST as askRoute } from "@/app/api/v1/public/questions/route";
import { GET as fileRoute } from "@/app/api/v1/public/questions/[ref]/attachments/[attachmentId]/route";
import { POST as verifyRoute } from "@/app/api/v1/public/questions/[ref]/verify/route";
import { refOfQuestion } from "@/features/questions/server";
import { saveQuestionSettings } from "@/features/settings/server";
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent, signedIn } from "./content-helpers";

const BASE = process.env.APP_URL!;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 1, 2, 3, 4]);
const ip = () => `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const address = () => `asker-${Math.random().toString(36).slice(2, 10)}@example.com`;

type Fields = Record<string, string>;
const fields = (extra: Fields = {}): Fields => ({
  title: "ขอใบรับรองได้ที่ไหน",
  body: "ต้องใช้เอกสารอะไรบ้างครับ",
  locale: "th",
  name: "สมชาย",
  email: address(),
  ...extra,
});

function ask(data: Fields, opts: { files?: Array<{ name: string; bytes: Uint8Array; type?: string }>; cookie?: string; from?: string; origin?: string | null } = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries(data)) form.set(key, value);
  for (const file of opts.files ?? []) form.append("files", new File([file.bytes], file.name, { type: file.type ?? "image/png" }));
  const headers: Record<string, string> = { "x-forwarded-for": opts.from ?? ip() };
  if (opts.origin !== null) headers.origin = opts.origin ?? BASE;
  if (opts.cookie) headers.cookie = opts.cookie;
  return askRoute(new Request(`${BASE}/api/v1/public/questions`, { method: "POST", headers, body: form }));
}

const code = async (res: Response) => ((await res.json()) as { error: { code: string } }).error.code;
const verify = (ref: string, from = ip(), origin: string | null = BASE) =>
  verifyRoute(
    new Request(`${BASE}/api/v1/public/questions/${ref}/verify`, { method: "POST", headers: { "x-forwarded-for": from, ...(origin ? { origin } : {}) } }),
    { params: Promise.resolve({ ref }) },
  );
const download = (ref: string, attachmentId: string, from = ip()) =>
  fileRoute(new Request(`${BASE}/api/v1/public/questions/${ref}/attachments/${attachmentId}`, { headers: { "x-forwarded-for": from } }), {
    params: Promise.resolve({ ref, attachmentId }),
  });

beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
  await saveQuestionSettings({ questionMode: "OPEN", answerReview: false });
  vi.mocked(enqueueEmail).mockClear();
});

afterAll(async () => {
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});

describe("POST /api/v1/public/questions", () => {
  it("stores an anonymous question with a file and does not give the link away", async () => {
    const res = await ask(fields(), { files: [{ name: "photo.png", bytes: PNG }] });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ success: true, data: { status: "PENDING_VERIFY" } });
    expect(await prisma.question.findFirstOrThrow({ include: { attachments: true } })).toMatchObject({
      status: "PENDING_VERIFY",
      attachments: [{ fileName: "photo.png", mimeType: "image/png" }],
    });
  });

  it("answers the same to an address that has an account as to one that has none", async () => {
    await signedIn("USER");
    const known = await ask(fields({ email: "user@example.com" }));
    const unknown = await ask(fields());
    expect(known.status).toBe(201);
    expect(await known.json()).toEqual(await unknown.json());
    expect(await prisma.question.count({ where: { userId: null, status: "PENDING_VERIFY" } })).toBe(2);
  });

  it("stores a signed-in question as open, from the account, and answers its link", async () => {
    const { cookie, userId } = await signedIn("USER");
    const res = await ask({ title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้างครับ", locale: "en" }, { cookie });
    expect(res.status).toBe(201);
    const row = await prisma.question.findFirstOrThrow();
    expect(row).toMatchObject({ status: "OPEN", userId, askerEmail: "user@example.com", locale: "en" });
    expect(await res.json()).toEqual({ success: true, data: { status: "OPEN", ref: refOfQuestion(row.id) } });
  });

  it("follows the mode: closed refuses everyone, login refuses the anonymous", async () => {
    const { cookie } = await signedIn("USER");
    await saveQuestionSettings({ questionMode: "LOGIN", answerReview: false });
    const anonymous = await ask(fields());
    expect(anonymous.status).toBe(403);
    expect(await code(anonymous)).toBe("LOGIN_REQUIRED");
    expect((await ask({ title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้างครับ", locale: "th" }, { cookie })).status).toBe(201);

    await saveQuestionSettings({ questionMode: "CLOSED", answerReview: false });
    for (const res of [await ask(fields()), await ask(fields(), { cookie })]) {
      expect(res.status).toBe(403);
      expect(await code(res)).toBe("QUESTIONS_CLOSED");
    }
    expect(await prisma.question.count()).toBe(1);
  });

  it("refuses another origin, a body that is not a form, and bad fields, and stores nothing", async () => {
    expect((await ask(fields(), { origin: "https://evil.example" })).status).toBe(403);
    expect((await ask(fields(), { origin: null })).status).toBe(403);
    const json = await askRoute(
      new Request(`${BASE}/api/v1/public/questions`, { method: "POST", headers: { origin: BASE, "content-type": "application/json", "x-forwarded-for": ip() }, body: "{}" }),
    );
    expect(json.status).toBe(400);
    for (const bad of [fields({ title: "สั้น" }), fields({ body: "สั้น" }), fields({ email: "nope" }), fields({ name: "" }), fields({ locale: "fr" }), fields({ categoryId: "abc" })]) {
      expect((await ask(bad)).status, JSON.stringify(bad)).toBe(422);
    }
    expect(await prisma.question.count()).toBe(0);
  });

  it("refuses the whole request for one bad file", async () => {
    const wrongType = await ask(fields(), { files: [{ name: "a.png", bytes: PNG }, { name: "b.png", bytes: EXE }] });
    expect(wrongType.status).toBe(422);
    expect(await code(wrongType)).toBe("FILE_TYPE");
    const tooMany = await ask(fields(), { files: Array.from({ length: 4 }, (_, n) => ({ name: `${n}.png`, bytes: PNG })) });
    expect(await code(tooMany)).toBe("TOO_MANY_FILES");
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(PNG);
    expect(await code(await ask(fields(), { files: [{ name: "big.png", bytes: big }] }))).toBe("FILE_TOO_LARGE");
    expect(await prisma.question.count()).toBe(0);
    expect(await prisma.questionAttachment.count()).toBe(0);
  });

  it("refuses a request that declares more than 17 MB before reading it (413)", async () => {
    const res = await askRoute(
      new Request(`${BASE}/api/v1/public/questions`, {
        method: "POST",
        headers: { origin: BASE, "x-forwarded-for": ip(), "content-type": "multipart/form-data; boundary=x", "content-length": String(18 * 1024 * 1024) },
        body: "--x--\r\n",
      }),
    );
    expect(res.status).toBe(413);
  });

  it("allows five questions an hour from one client and three from one address", async () => {
    const from = ip();
    for (let n = 0; n < 5; n += 1) expect((await ask(fields(), { from })).status).toBe(201);
    const byIp = await ask(fields(), { from });
    expect(byIp.status).toBe(429);
    expect(Number(byIp.headers.get("Retry-After"))).toBeGreaterThan(0);

    const email = address();
    for (let n = 0; n < 3; n += 1) expect((await ask(fields({ email }))).status).toBe(201);
    expect((await ask(fields({ email: email.toUpperCase() }))).status).toBe(429);
  });
});

describe("POST /api/v1/public/questions/[ref]/verify", () => {
  it("confirms once through the signed link, and answers 404 to anything else", async () => {
    await ask(fields());
    const row = await prisma.question.findFirstOrThrow();
    const ref = refOfQuestion(row.id);

    const first = await verify(ref);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ success: true, data: { status: "verified" } });
    expect(await (await verify(ref)).json()).toEqual({ success: true, data: { status: "already" } });
    expect(await prisma.question.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: "OPEN" });

    expect((await verify(`${ref.slice(0, -1)}${ref.endsWith("A") ? "B" : "A"}`)).status).toBe(404);
    expect((await verify("nonsense")).status).toBe(404);
    expect((await verify(ref, ip(), "https://evil.example")).status).toBe(403);
  });

  it("answers the same 404 for a deleted question as for a wrong link", async () => {
    await ask(fields());
    const row = await prisma.question.findFirstOrThrow();
    const ref = refOfQuestion(row.id);
    await prisma.question.delete({ where: { id: row.id } });
    const gone = await verify(ref);
    const wrong = await verify("nonsense");
    expect(gone.status).toBe(404);
    expect(await gone.json()).toEqual(await wrong.json());
  });

  it("answers 429 after ten calls a minute from one client", async () => {
    const from = ip();
    for (let n = 0; n < 10; n += 1) expect((await verify("nonsense", from)).status).toBe(404);
    expect((await verify("nonsense", from)).status).toBe(429);
  });
});

describe("GET /api/v1/public/questions/[ref]/attachments/[attachmentId]", () => {
  it("serves the file as a download with safe headers, to the holder of the link only", async () => {
    await ask(fields(), { files: [{ name: "ใบสมัคร.png", bytes: PNG, type: "text/html" }] });
    const row = await prisma.question.findFirstOrThrow({ include: { attachments: true } });
    const ref = refOfQuestion(row.id);
    const file = row.attachments[0];

    const res = await download(ref, file.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("content-length")).toBe(String(PNG.length));
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename*=UTF-8''${encodeURIComponent("ใบสมัคร.png")}`);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);

    expect((await download("nonsense", file.id)).status).toBe(404);
    expect((await download(ref, "0b0f6f0e-0000-4000-8000-00000000dead")).status).toBe(404);
    expect((await download(ref, "not-a-uuid")).status).toBe(404);

    await ask(fields());
    const other = await prisma.question.findFirstOrThrow({ where: { id: { not: row.id } } });
    expect((await download(refOfQuestion(other.id), file.id)).status).toBe(404);
  });
});
```

Run: `npx tsc --noEmit` → FAIL (no routes).

- [ ] **Step 2: The ask route**

Read `node_modules/next/dist/docs/01-app/02-guides/backend-for-frontend.md` ("Consuming request payloads") first. Create `src/app/api/v1/public/questions/route.ts`:

```ts
import { requestClientIp } from "@/features/auth/client-ip";
import { getCurrentUser } from "@/features/auth/server";
import { askInput, checkAskLimit, checkUploads, createQuestion, MAX_REQUEST_BYTES } from "@/features/questions/server";
import { getQuestionSettings } from "@/features/settings/server";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { fail, ok } from "@/shared/lib/utils/api-response";
import { AppError, errors, handleApiError } from "@/shared/lib/utils/errors";

const TEXT_FIELDS = ["title", "body", "categoryId", "locale", "name", "email"] as const;

async function readForm(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    throw errors.badRequest("เนื้อหาของคำขอไม่ใช่แบบฟอร์มที่ถูกต้อง");
  }
}

/**
 * Spec 2 §6: send a question, with up to three files. Signed in: OPEN at once. Anonymous (mode OPEN only):
 * PENDING_VERIFY, and the link travels by email only, so the answer is the same whether or not the address has an
 * account.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    if (Number(request.headers.get("content-length") ?? 0) > MAX_REQUEST_BYTES) {
      return fail("TOO_LARGE", "คำขอมีขนาดใหญ่เกินไป แนบไฟล์ได้ไม่เกิน 3 ไฟล์ ไฟล์ละไม่เกิน 5 MB", 413);
    }
    const [{ questionMode }, user] = await Promise.all([getQuestionSettings(), getCurrentUser(request.headers)]);
    if (questionMode === "CLOSED") throw new AppError("QUESTIONS_CLOSED", "ขณะนี้ปิดรับคำถาม", 403);
    if (questionMode === "LOGIN" && !user) throw new AppError("LOGIN_REQUIRED", "กรุณาเข้าสู่ระบบก่อนส่งคำถาม", 403);

    const form = await readForm(request);
    const text: Record<string, string> = {};
    for (const name of TEXT_FIELDS) {
      const value = form.get(name);
      if (typeof value === "string" && value !== "") text[name] = value;
    }
    const input = askInput(!user).parse(text);

    const limit = await checkAskLimit(requestClientIp(request.headers), user ? user.email.toLowerCase() : input.email!);
    if (!limit.allowed) {
      const response = limit.unavailable
        ? fail("LIMIT_UNAVAILABLE", "ระบบรับคำถามไม่ได้ชั่วคราว กรุณาลองใหม่ภายหลัง", 503)
        : fail("RATE_LIMITED", "คุณส่งคำถามบ่อยเกินไป กรุณาลองใหม่ภายหลัง", 429);
      response.headers.set("Retry-After", String(limit.retryAfterSec));
      return response;
    }

    const files = form.getAll("files").filter((value): value is File => value instanceof File && value.size > 0);
    const uploads = checkUploads(await Promise.all(files.map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }))));

    const made = await createQuestion(input, uploads, user);
    return ok(made.status === "OPEN" ? { status: made.status, ref: made.ref } : { status: made.status }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
```

`checkUploads` counts the files before it looks at any of them, but the bytes of four files would be read first; to keep memory bounded, refuse `files.length > MAX_FILES` and any `file.size > MAX_FILE_BYTES` before calling `arrayBuffer()` by passing `{ name, bytes }` only after a cheap pre-check: export `MAX_FILES` and `MAX_FILE_BYTES` from `@/features/questions/server` and throw the same `AppError`s (`TOO_MANY_FILES`, `FILE_TOO_LARGE`) from a small `precheck(files)` in this route file. The tests above pin the codes.

- [ ] **Step 3: The verify route**

Create `src/app/api/v1/public/questions/[ref]/verify/route.ts`:

```ts
import { requestClientIp } from "@/features/auth/client-ip";
import { checkLinkLimit, questionIdOfRef, verifyQuestion } from "@/features/questions/server";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { fail, ok } from "@/shared/lib/utils/api-response";
import { errors, handleApiError } from "@/shared/lib/utils/errors";

type Context = { params: Promise<{ ref: string }> };

/** Spec 2 §6: the button "ยืนยันคำถาม" of the question-link page. Opening the link alone never confirms. */
export async function POST(request: Request, { params }: Context) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const limit = await checkLinkLimit(requestClientIp(request.headers));
    if (!limit.allowed) {
      const response = fail("RATE_LIMITED", "เรียกบ่อยเกินไป กรุณารอสักครู่", 429);
      response.headers.set("Retry-After", String(limit.retryAfterSec));
      return response;
    }
    const id = questionIdOfRef((await params).ref);
    const result = id ? await verifyQuestion(id) : "not_found";
    // A wrong link and a deleted question are told apart by nobody (spec 2 §11).
    if (result === "not_found") throw errors.notFound();
    return ok({ status: result });
  } catch (error) {
    return handleApiError(error);
  }
}
```

- [ ] **Step 4: The attachment route**

Create `src/app/api/v1/public/questions/[ref]/attachments/[attachmentId]/route.ts`:

```ts
import { requestClientIp } from "@/features/auth/client-ip";
import { checkLinkLimit, openAskerAttachment, questionIdOfRef } from "@/features/questions/server";
import { fail } from "@/shared/lib/utils/api-response";
import { errors, handleApiError } from "@/shared/lib/utils/errors";

type Context = { params: Promise<{ ref: string; attachmentId: string }> };

/**
 * Spec 2 §9: an attachment, for the holder of the question's link. Always a download, with the type the server
 * detected, never cached, never sniffed. A file has no public URL.
 */
export async function GET(request: Request, { params }: Context) {
  try {
    const limit = await checkLinkLimit(requestClientIp(request.headers));
    if (!limit.allowed) {
      const response = fail("RATE_LIMITED", "เรียกบ่อยเกินไป กรุณารอสักครู่", 429);
      response.headers.set("Retry-After", String(limit.retryAfterSec));
      return response;
    }
    const { ref, attachmentId } = await params;
    const id = questionIdOfRef(ref);
    const file = id ? await openAskerAttachment(id, attachmentId) : null;
    if (!file) throw errors.notFound();
    return new Response(file.stream, {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(file.size),
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
```

A page that lists several attachments calls this route once per click, so ten a minute is enough; the question-link page itself counts against the same limit (Task 6).

Run: `npx tsc --noEmit && npm run test:db`
Expected: clean; `questions-api.db.test.ts` passes (13 tests).

- [ ] **Step 5: Commit**

```bash
npx eslint src tests && npx vitest run
git add src tests
git commit -m "feat(2B): the public question API: send with files, confirm by link, download an attachment

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: The Portal pages

**Files:**
- Create: `src/features/questions/components/portal/ask-form.tsx`, `verify-button.tsx`, `ask-entry.tsx`, `src/app/[locale]/ask/page.tsx`, `src/app/[locale]/questions/[ref]/page.tsx`
- Modify: `src/shared/lib/i18n/messages/questions.ts`, `src/features/questions/index.ts`, `src/features/questions/server.ts`, `src/app/[locale]/page.tsx`, `src/app/[locale]/search/page.tsx`, `src/app/[locale]/a/[slug]/page.tsx`, `next.config.ts`

**Interfaces:**
- Consumes: Tasks 1, 4, 5.
- Produces: `AskForm`, `VerifyButton` (client, from `@/features/questions`); `AskEntry` (server component, from `@/features/questions/server`): `<AskEntry locale={locale} variant="band" | "inline" />`, renders nothing when questions are closed.

- [ ] **Step 1: Messages**

Append to `MESSAGES` in `src/shared/lib/i18n/messages/questions.ts`:

```ts
  "ask.entry": { th: "ถามเจ้าหน้าที่", en: "Ask our staff" },
  "ask.entry.title": { th: "ไม่พบคำตอบที่ต้องการ?", en: "Can't find what you need?" },
  "ask.entry.body": { th: "ส่งคำถามถึงเจ้าหน้าที่ แล้วเราจะตอบกลับทางอีเมล", en: "Send your question to our staff. We answer by email." },
  "ask.title": { th: "ถามเจ้าหน้าที่", en: "Ask our staff" },
  "ask.sub": { th: "คำถามของคุณเห็นได้เฉพาะคุณกับเจ้าหน้าที่", en: "Only you and our staff can see your question." },
  "ask.closed.title": { th: "ขณะนี้ปิดรับคำถาม", en: "We are not taking questions right now" },
  "ask.closed.body": { th: "ลองค้นหาคำตอบจากบทความในศูนย์ช่วยเหลือ", en: "Try searching the articles of the help centre." },
  "ask.closed.contact": { th: "หรือติดต่อเจ้าหน้าที่ทางอีเมล", en: "Or email our staff at" },
  "ask.field.title": { th: "หัวข้อคำถาม", en: "Subject" },
  "ask.field.title.hint": { th: "5 ถึง 200 ตัวอักษร", en: "5 to 200 characters" },
  "ask.field.body": { th: "รายละเอียด", en: "Details" },
  "ask.field.body.hint": { th: "10 ถึง 5,000 ตัวอักษร อย่าใส่รหัสผ่านหรือข้อมูลที่ไม่จำเป็น", en: "10 to 5,000 characters. Leave out passwords and data we do not need." },
  "ask.field.category": { th: "หมวดหมู่ (ไม่บังคับ)", en: "Category (optional)" },
  "ask.field.category.none": { th: "ไม่ระบุ", en: "Not sure" },
  "ask.field.name": { th: "ชื่อของคุณ", en: "Your name" },
  "ask.field.email": { th: "อีเมลของคุณ", en: "Your email" },
  "ask.field.email.hint": { th: "เราจะส่งลิงก์ยืนยันและคำตอบไปที่อีเมลนี้", en: "We send the confirmation link and the answer to this address." },
  "ask.field.account": { th: "ส่งในชื่อ {name} ({email})", en: "Sending as {name} ({email})" },
  "ask.field.files": { th: "ไฟล์แนบ (ไม่บังคับ)", en: "Attachments (optional)" },
  "ask.field.files.hint": { th: "JPEG, PNG, WebP หรือ PDF ไม่เกิน 3 ไฟล์ ไฟล์ละไม่เกิน 5 MB", en: "JPEG, PNG, WebP or PDF. Up to 3 files, 5 MB each." },
  "ask.files.remove": { th: "นำไฟล์ {name} ออก", en: "Remove {name}" },
  "ask.suggest.title": { th: "บทความที่อาจตอบคำถามนี้", en: "Articles that may answer this" },
  "ask.suggest.newTab": { th: "(เปิดในแท็บใหม่)", en: "(opens in a new tab)" },
  "ask.privacy": { th: "ดูวิธีที่เราใช้ข้อมูลของคุณได้ที่", en: "See how we use your data in the" },
  "ask.privacy.link": { th: "นโยบายความเป็นส่วนตัว", en: "privacy policy" },
  "ask.submit": { th: "ส่งคำถาม", en: "Send question" },
  "ask.submitting": { th: "กำลังส่ง…", en: "Sending…" },
  "ask.sent.title": { th: "ตรวจกล่องอีเมลของคุณ", en: "Check your inbox" },
  "ask.sent.body": {
    th: "เราส่งลิงก์ยืนยันไปที่ {email} แล้ว เปิดอีเมลและกดยืนยัน เจ้าหน้าที่จึงจะเริ่มดำเนินการ",
    en: "We sent a confirmation link to {email}. Open the email and confirm; staff start on your question after that.",
  },
  "ask.sent.note": { th: "คำถามที่ไม่ได้ยืนยันภายใน 7 วันจะถูกลบ", en: "A question that is not confirmed within 7 days is deleted." },
  "ask.error.title": { th: "หัวข้อต้องยาว 5 ถึง 200 ตัวอักษร", en: "The subject must be 5 to 200 characters." },
  "ask.error.body": { th: "รายละเอียดต้องยาว 10 ถึง 5,000 ตัวอักษร", en: "The details must be 10 to 5,000 characters." },
  "ask.error.fields": { th: "กรุณาตรวจข้อมูลที่กรอกอีกครั้ง", en: "Please check what you entered." },
  "ask.error.fileType": { th: "แนบได้เฉพาะไฟล์ JPEG, PNG, WebP และ PDF", en: "Only JPEG, PNG, WebP and PDF files can be attached." },
  "ask.error.fileSize": { th: "ไฟล์แนบต้องไม่เกิน 5 MB ต่อไฟล์", en: "Each attachment must be 5 MB or smaller." },
  "ask.error.fileCount": { th: "แนบไฟล์ได้ไม่เกิน 3 ไฟล์", en: "You can attach up to 3 files." },
  "ask.error.limited": { th: "คุณส่งคำถามบ่อยเกินไป กรุณาลองใหม่ภายหลัง", en: "You have sent too many questions. Please try again later." },
  "ask.error.unavailable": { th: "ระบบรับคำถามไม่ได้ชั่วคราว กรุณาลองใหม่ภายหลัง", en: "We cannot take questions for the moment. Please try again later." },
  "ask.error.closed": { th: "ขณะนี้ปิดรับคำถาม", en: "We are not taking questions right now." },
  "ask.error.login": { th: "กรุณาเข้าสู่ระบบก่อนส่งคำถาม", en: "Please sign in before sending a question." },
  "ask.error.network": { th: "เชื่อมต่อไม่ได้ กรุณาลองใหม่", en: "Could not connect. Please try again." },
  "ask.error.generic": { th: "ส่งคำถามไม่สำเร็จ กรุณาลองใหม่", en: "Could not send your question. Please try again." },
  "qtrack.title": { th: "คำถามของคุณ", en: "Your question" },
  "qtrack.number": { th: "เลขอ้างอิง #{number}", en: "Reference #{number}" },
  "qtrack.asked": { th: "ส่งเมื่อ {date}", en: "Sent {date}" },
  "qtrack.status.PENDING_VERIFY": { th: "รอยืนยันอีเมล", en: "Waiting for your confirmation" },
  "qtrack.status.RECEIVED": { th: "เจ้าหน้าที่ได้รับแล้ว", en: "Received by our staff" },
  "qtrack.status.ANSWERED": { th: "ตอบแล้ว", en: "Answered" },
  "qtrack.status.CLOSED": { th: "ปิดแล้ว", en: "Closed" },
  "qtrack.verify.body": {
    th: "กดปุ่มด้านล่างเพื่อยืนยันว่าคุณเป็นผู้ส่งคำถามนี้ เจ้าหน้าที่จะเริ่มดำเนินการหลังจากนั้น",
    en: "Use the button below to confirm that you sent this question. Staff start on it after that.",
  },
  "qtrack.verify.action": { th: "ยืนยันคำถาม", en: "Confirm question" },
  "qtrack.verify.working": { th: "กำลังยืนยัน…", en: "Confirming…" },
  "qtrack.verify.error": { th: "ยืนยันไม่สำเร็จ กรุณาลองใหม่", en: "Could not confirm. Please try again." },
  "qtrack.received.body": { th: "เราจะส่งอีเมลถึงคุณเมื่อเจ้าหน้าที่ตอบ", en: "We will email you when staff have answered." },
  "qtrack.closed.body": { th: "คำถามนี้ถูกปิดโดยไม่มีคำตอบ หากยังต้องการความช่วยเหลือ กรุณาส่งคำถามใหม่", en: "This question was closed without an answer. If you still need help, please send a new question." },
  "qtrack.question": { th: "คำถาม", en: "Question" },
  "qtrack.category": { th: "หมวดหมู่", en: "Category" },
  "qtrack.files": { th: "ไฟล์แนบ", en: "Attachments" },
  "qtrack.answer": { th: "คำตอบจากเจ้าหน้าที่", en: "Answer from our staff" },
  "qtrack.answered": { th: "ตอบเมื่อ {date}", en: "Answered {date}" },
  "qtrack.limited": { th: "เปิดหน้านี้บ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่", en: "This page was opened too often. Please wait a moment and try again." },
  "qtrack.keep": { th: "เก็บลิงก์ของหน้านี้ไว้เพื่อกลับมาดูคำตอบ", en: "Keep the link of this page to come back for the answer." },
```

- [ ] **Step 2: The entry**

Create `src/features/questions/components/portal/ask-entry.tsx`:

```tsx
import Link from "next/link";
import { MessageCircleQuestion } from "lucide-react";
import { getQuestionSettings } from "@/features/settings/server";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

/**
 * The way into the ask page (spec 2 §6): a band for the home and the article page, a line for the search page.
 * Renders nothing while questions are closed.
 */
export async function AskEntry({ locale, variant }: { locale: Locale; variant: "band" | "inline" }) {
  if ((await getQuestionSettings()).questionMode === "CLOSED") return null;
  const t = makeT(locale);
  const href = `/${locale}/ask`;
  if (variant === "inline") {
    return (
      <p className="mt-6 text-body text-ink-2" data-testid="ask-entry">
        {t("ask.entry.title")}{" "}
        <Link href={href} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
          {t("ask.entry")}
        </Link>
      </p>
    );
  }
  return (
    <section
      aria-labelledby="ask-entry-title"
      data-testid="ask-entry"
      className="mt-12 flex flex-col gap-5 rounded-[16px] border border-line bg-[color-mix(in_srgb,var(--brand)_8%,var(--isl-surface))] p-6 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-4">
        <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-surface text-ink shadow-[var(--shadow-float)]">
          <MessageCircleQuestion className="size-6" />
        </span>
        <div>
          <h2 id="ask-entry-title" className="text-card font-bold text-ink">
            {t("ask.entry.title")}
          </h2>
          <p className="mt-1 text-body text-ink-2">{t("ask.entry.body")}</p>
        </div>
      </div>
      <Link href={href} className={`${BTN_PRIMARY} shrink-0`}>
        {t("ask.entry")}
      </Link>
    </section>
  );
}
```

Export it from `src/features/questions/server.ts`:

```ts
export { AskEntry } from "./components/portal/ask-entry";
```

Place it:

- `src/app/[locale]/page.tsx`: import `AskEntry` and `getQuestionSettings`; read `const askOpen = (await getQuestionSettings()).questionMode !== "CLOSED";` beside `settings`. Render `<AskEntry locale={locale} variant="band" />` directly before the existing contact band, and show the existing contact band only when `settings.contactEmail && !askOpen` (one band, never two: when questions are open the ask band replaces the mailto band). Pass `contactEmail={askOpen ? settings.contactEmail : null}` to `PortalFooter` so the address stays reachable.
- `src/app/[locale]/search/page.tsx`: inside `<section className="faq">`, after the last conditional block, add `{view.kind === "results" ? <AskEntry locale={locale} variant="inline" /> : null}` (results and no results alike).
- `src/app/[locale]/a/[slug]/page.tsx`: after the closing `</div>` of the article grid and before `</main>`, add `<AskEntry locale={locale} variant="band" />`.

- [ ] **Step 3: The form**

Create `src/features/questions/components/portal/ask-form.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Paperclip, X } from "lucide-react";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { BODY_MAX, BODY_MIN, MAX_FILE_BYTES, MAX_FILES, NAME_MAX, SUGGEST_DEBOUNCE_MS, SUGGEST_MIN_CHARS, TITLE_MAX, TITLE_MIN } from "../../_internal/constants";

const ASK_API = "/api/v1/public/questions";
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

const ERROR_KEYS: Record<string, string> = {
  VALIDATION_ERROR: "ask.error.fields",
  CATEGORY_INVALID: "ask.error.fields",
  FILE_TYPE: "ask.error.fileType",
  FILE_TOO_LARGE: "ask.error.fileSize",
  TOO_LARGE: "ask.error.fileSize",
  TOO_MANY_FILES: "ask.error.fileCount",
  RATE_LIMITED: "ask.error.limited",
  LIMIT_UNAVAILABLE: "ask.error.unavailable",
  MAIL_UNAVAILABLE: "ask.error.unavailable",
  QUESTIONS_CLOSED: "ask.error.closed",
  LOGIN_REQUIRED: "ask.error.login",
  NETWORK: "ask.error.network",
};

interface Suggestion {
  title: string;
  path: string;
  contentLocale: string;
}

const FIELD = "input w-full";
const LABEL = "flex flex-col gap-1.5 text-body font-semibold text-ink";
const HINT = "text-note font-normal text-ink-muted";

/**
 * The ask form of the Portal (spec 2 §6): subject with articles suggested while typing, details, an optional
 * category, up to three attachments, and a name and an address for a person who is not signed in.
 */
export function AskForm({
  categories,
  account,
}: {
  categories: Array<{ id: string; name: string }>;
  /** the signed-in sender: the name and the address come from the account and cannot be changed here */
  account: { name: string; email: string } | null;
}) {
  const t = useT();
  const locale = useLocale();
  const filesId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const text = title.trim();
    if (Array.from(text).length < SUGGEST_MIN_CHARS) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`${ASK_API}/suggest?q=${encodeURIComponent(text)}&locale=${locale}`, { signal: controller.signal })
        .then((response) => (response.ok ? (response.json() as Promise<{ data?: { items?: Suggestion[] } }>) : null))
        .then((json) => setSuggestions(json?.data?.items ?? []))
        .catch(() => undefined); // suggestions are a help, never an error on the form
    }, SUGGEST_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [title, locale]);

  const addFiles = (picked: FileList | null) => {
    if (!picked) return;
    const next = [...files, ...Array.from(picked)];
    if (picker.current) picker.current.value = "";
    if (next.length > MAX_FILES) return setProblem("ask.error.fileCount");
    if (next.some((file) => file.size > MAX_FILE_BYTES)) return setProblem("ask.error.fileSize");
    setProblem(null);
    setFiles(next);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const titleLength = Array.from(title.trim()).length;
    const bodyLength = body.trim().length;
    if (titleLength < TITLE_MIN || titleLength > TITLE_MAX) return setProblem("ask.error.title");
    if (bodyLength < BODY_MIN || bodyLength > BODY_MAX) return setProblem("ask.error.body");
    setState("sending");
    setProblem(null);
    const form = new FormData();
    form.set("title", title);
    form.set("body", body);
    form.set("locale", locale);
    if (categoryId) form.set("categoryId", categoryId);
    if (!account) {
      form.set("name", name);
      form.set("email", email);
    }
    for (const file of files) form.append("files", file);
    try {
      const response = await fetch(ASK_API, { method: "POST", body: form });
      const json = (await response.json().catch(() => null)) as { success?: boolean; data?: { status?: string; ref?: string }; error?: { code?: string } } | null;
      if (!response.ok || !json?.success) {
        setProblem(ERROR_KEYS[json?.error?.code ?? ""] ?? "ask.error.generic");
        setState("idle");
        return;
      }
      if (json.data?.ref) {
        window.location.assign(`/${locale}/questions/${json.data.ref}`);
        return;
      }
      setState("sent");
    } catch {
      setProblem("ask.error.network");
      setState("idle");
    }
  };

  if (state === "sent") {
    return (
      <div role="status" data-testid="ask-sent" className="flex flex-col gap-2 rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]">
        <h2 className="text-card font-bold text-ink">{t("ask.sent.title")}</h2>
        <p className="text-body text-ink-2">{t("ask.sent.body", { email: email.trim() })}</p>
        <p className="text-note text-ink-muted">{t("ask.sent.note")}</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      data-testid="ask-form"
      className="flex flex-col gap-5 rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]"
    >
      <label className={LABEL}>
        {t("ask.field.title")}
        <input className={FIELD} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={TITLE_MAX} required />
        <span className={HINT}>{t("ask.field.title.hint")}</span>
      </label>

      {suggestions.length > 0 ? (
        <section aria-live="polite" data-testid="ask-suggestions" className="rounded-[12px] bg-soft px-4 py-3">
          <h2 className="text-body font-semibold text-ink">{t("ask.suggest.title")}</h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {suggestions.map((item) => (
              <li key={item.path}>
                <Link href={item.path} target="_blank" rel="noopener" lang={item.contentLocale} className={`text-body font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
                  {item.title}
                </Link>{" "}
                <span className="text-note text-ink-muted">{t("ask.suggest.newTab")}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <label className={LABEL}>
        {t("ask.field.body")}
        <textarea className="textarea min-h-[180px] w-full" value={body} onChange={(event) => setBody(event.target.value)} maxLength={BODY_MAX} required />
        <span className={HINT}>{t("ask.field.body.hint")}</span>
      </label>

      <label className={LABEL}>
        {t("ask.field.category")}
        <select className="select w-full" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
          <option value="">{t("ask.field.category.none")}</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={filesId} className="text-body font-semibold text-ink">
          {t("ask.field.files")}
        </label>
        <input
          ref={picker}
          id={filesId}
          type="file"
          multiple
          accept={ACCEPT}
          onChange={(event) => addFiles(event.target.files)}
          className="text-body text-ink-2 file:mr-3 file:rounded-[10px] file:border file:border-line file:bg-surface file:px-4 file:py-2 file:text-body file:font-semibold file:text-brand-ink"
        />
        <span className={HINT}>{t("ask.field.files.hint")}</span>
        {files.length > 0 ? (
          <ul className="mt-1 flex flex-col gap-1.5" data-testid="ask-files">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`} className="flex items-center gap-2 text-body text-ink-2">
                <Paperclip aria-hidden className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{file.name}</span>
                <button
                  type="button"
                  aria-label={t("ask.files.remove", { name: file.name })}
                  onClick={() => setFiles(files.filter((_, at) => at !== index))}
                  className={`grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-2 hover:bg-soft ${FOCUS_RING}`}
                >
                  <X aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {account ? (
        <p className="rounded-[12px] bg-soft px-4 py-3 text-body text-ink-2 [overflow-wrap:anywhere]" data-testid="ask-account">
          {t("ask.field.account", { name: account.name, email: account.email })}
        </p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          <label className={LABEL}>
            {t("ask.field.name")}
            <input className={FIELD} value={name} onChange={(event) => setName(event.target.value)} maxLength={NAME_MAX} autoComplete="name" required />
          </label>
          <label className={LABEL}>
            {t("ask.field.email")}
            <input className={FIELD} type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
            <span className={HINT}>{t("ask.field.email.hint")}</span>
          </label>
        </div>
      )}

      <p className="text-note text-ink-muted">
        {t("ask.sub")} {t("ask.privacy")}{" "}
        <Link href={`/${locale}/privacy`} target="_blank" rel="noopener" className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
          {t("ask.privacy.link")}
        </Link>
      </p>

      {problem ? (
        <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]" data-testid="ask-problem">
          {t(problem)}
        </p>
      ) : null}
      <div>
        <button type="submit" disabled={state === "sending"} className={BTN_PRIMARY}>
          {state === "sending" ? t("ask.submitting") : t("ask.submit")}
        </button>
      </div>
    </form>
  );
}
```

The classes `input`, `textarea` and `select` come from `liyon-shell.css`, which `src/app/globals.css` loads for every page.

Create `src/features/questions/components/portal/verify-button.tsx`:

```tsx
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BTN_PRIMARY } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";

/** "ยืนยันคำถาม" of the question-link page: a click, never the page load, confirms the address (spec 2 §6). */
export function VerifyButton({ questionRef }: { questionRef: string }) {
  const t = useT();
  const router = useRouter();
  const [state, setState] = useState<"idle" | "working">("idle");
  const [failed, setFailed] = useState(false);

  const verify = async () => {
    setState("working");
    setFailed(false);
    try {
      const response = await fetch(`/api/v1/public/questions/${questionRef}/verify`, { method: "POST" });
      if (!response.ok) throw new Error("verify failed");
      router.refresh();
    } catch {
      setFailed(true);
      setState("idle");
    }
  };

  return (
    <div className="flex flex-col items-start gap-3">
      <button type="button" onClick={() => void verify()} disabled={state === "working"} className={BTN_PRIMARY} data-testid="verify-question">
        {state === "working" ? t("qtrack.verify.working") : t("qtrack.verify.action")}
      </button>
      {failed ? (
        <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]">
          {t("qtrack.verify.error")}
        </p>
      ) : null}
    </div>
  );
}
```

`src/features/questions/index.ts`, add:

```ts
export { AskForm } from "./components/portal/ask-form";
export { VerifyButton } from "./components/portal/verify-button";
```

- [ ] **Step 4: The ask page**

Create `src/app/[locale]/ask/page.tsx`:

```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { listPublicCategories } from "@/features/articles/server";
import { getCurrentUser } from "@/features/auth/server";
import { AskForm } from "@/features/questions";
import { getQuestionSettings, getSettings, siteNameOf } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { FOCUS_RING } from "@/shared/components/ui";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: `${translate(locale, "ask.title")} | ${siteNameOf(await getSettings(), locale)}`, robots: { index: false, follow: true } };
}

/** /[locale]/ask (spec 2 §6): the form, a sign-in first in LOGIN mode, or a notice while questions are closed. */
export default async function AskPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = makeT(locale);
  const [{ questionMode }, settings, user] = await Promise.all([getQuestionSettings(), getSettings(), getCurrentUser()]);
  if (questionMode === "LOGIN" && !user) redirect(`/${locale}/login?callbackURL=${encodeURIComponent(`/${locale}/ask`)}`);
  const categories = questionMode === "CLOSED" ? [] : (await listPublicCategories(locale)).map(({ id, name }) => ({ id, name }));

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
            <h1>{questionMode === "CLOSED" ? t("ask.closed.title") : t("ask.title")}</h1>
          </div>
        </div>
        <div className="mt-6 max-w-[800px]">
          {questionMode === "CLOSED" ? (
            <div className="flex flex-col gap-2 text-body text-ink-2" data-testid="ask-closed">
              <p>{t("ask.closed.body")}</p>
              {settings.contactEmail ? (
                <p>
                  {t("ask.closed.contact")}{" "}
                  <a href={`mailto:${settings.contactEmail}`} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
                    {settings.contactEmail}
                  </a>
                </p>
              ) : null}
            </div>
          ) : (
            <AskForm categories={categories} account={user ? { name: user.name, email: user.email } : null} />
          )}
        </div>
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
```

- [ ] **Step 5: The question-link page**

Create `src/app/[locale]/questions/[ref]/page.tsx`:

```tsx
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { requestClientIp } from "@/features/auth/client-ip";
import { VerifyButton } from "@/features/questions";
import { checkLinkLimit, getAskerQuestion, questionIdOfRef } from "@/features/questions/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { FOCUS_RING } from "@/shared/components/ui";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; ref: string }> };

const CARD = "rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]";
const TONE: Record<string, string> = { PENDING_VERIFY: "st warn", RECEIVED: "st info", ANSWERED: "st ok", CLOSED: "st off" };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  // Never the question's own title: a page title ends up in history and in shared screens.
  return {
    title: `${translate(locale, "qtrack.title")} | ${siteNameOf(await getSettings(), locale)}`,
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

const sizeOf = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/**
 * /[locale]/questions/<id>.<signature> (spec 2 §6): the asker's own page of one question. One link confirms the
 * address (with a click) and then shows the status and the answer. A wrong link and a deleted question look the same.
 */
export default async function QuestionLinkPage({ params }: Props) {
  const { locale, ref } = await params;
  if (!isLocale(locale)) notFound();
  const t = makeT(locale);
  const settings = await getSettings();
  const limit = await checkLinkLimit(requestClientIp(await headers()));
  const id = limit.allowed ? questionIdOfRef(decodeURIComponent(ref)) : null;
  const question = id ? await getAskerQuestion(id) : null;
  if (limit.allowed && !question) notFound();
  const date = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Bangkok" });

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <div className="page-head">
          <div className="head-row">
            <h1>{t("qtrack.title")}</h1>
          </div>
        </div>
        {!question ? (
          <p role="alert" className="mt-6 font-semibold text-[var(--tone-red-ink)]" data-testid="qtrack-limited">
            {t("qtrack.limited")}
          </p>
        ) : (
          <div className="mt-6 flex max-w-[800px] flex-col gap-5" data-testid="qtrack">
            <section className={CARD} aria-labelledby="qtrack-status">
              <div className="flex flex-wrap items-center gap-3">
                <span className={TONE[question.status]} data-testid="qtrack-status-chip">
                  {t(`qtrack.status.${question.status}`)}
                </span>
                {question.status !== "PENDING_VERIFY" ? (
                  <span id="qtrack-status" className="text-body font-semibold text-ink" data-testid="qtrack-number">
                    {t("qtrack.number", { number: question.number })}
                  </span>
                ) : null}
              </div>
              <h2 lang={question.locale} className="mt-4 text-card font-bold text-ink [overflow-wrap:anywhere]">
                {question.title}
              </h2>
              <p className="mt-1 text-note text-ink-muted">{t("qtrack.asked", { date: date.format(new Date(question.createdAt)) })}</p>
              {question.status === "PENDING_VERIFY" ? (
                <div className="mt-5 flex flex-col gap-4">
                  <p className="text-body text-ink-2">{t("qtrack.verify.body")}</p>
                  <VerifyButton questionRef={decodeURIComponent(ref)} />
                </div>
              ) : null}
              {question.status === "RECEIVED" ? <p className="mt-5 text-body text-ink-2">{t("qtrack.received.body")}</p> : null}
              {question.status === "CLOSED" ? <p className="mt-5 text-body text-ink-2">{t("qtrack.closed.body")}</p> : null}
            </section>

            {question.status !== "PENDING_VERIFY" ? (
              <section className={CARD} aria-labelledby="qtrack-question">
                <h2 id="qtrack-question" className="text-card font-bold text-ink">
                  {t("qtrack.question")}
                </h2>
                {question.categoryName ? (
                  <p className="mt-2 text-note text-ink-muted">
                    {t("qtrack.category")}: {question.categoryName}
                  </p>
                ) : null}
                {/* Plain text, as it was typed: never interpreted as HTML (spec 2 §11). */}
                <p lang={question.locale} className="mt-3 whitespace-pre-wrap text-reading text-ink [overflow-wrap:anywhere]" data-testid="qtrack-body">
                  {question.body}
                </p>
                {question.attachments.length > 0 ? (
                  <>
                    <h3 className="mt-5 text-body font-semibold text-ink">{t("qtrack.files")}</h3>
                    <ul className="mt-2 flex flex-col gap-1.5" data-testid="qtrack-files">
                      {question.attachments.map((file) => (
                        <li key={file.id} className="flex items-center gap-2 text-body">
                          <FileText aria-hidden className="size-4 shrink-0 text-ink-2" />
                          <a
                            href={`/api/v1/public/questions/${decodeURIComponent(ref)}/attachments/${file.id}`}
                            className={`min-w-0 font-semibold text-brand-ink [overflow-wrap:anywhere] hover:underline ${FOCUS_RING}`}
                          >
                            {file.fileName}
                          </a>
                          <span className="shrink-0 text-note text-ink-muted">{sizeOf(file.size)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </section>
            ) : null}

            {question.answerHtml ? (
              <section className={CARD} aria-labelledby="qtrack-answer">
                <h2 id="qtrack-answer" className="text-card font-bold text-ink">
                  {t("qtrack.answer")}
                </h2>
                {question.answeredAt ? <p className="mt-1 text-note text-ink-muted">{t("qtrack.answered", { date: date.format(new Date(question.answeredAt)) })}</p> : null}
                {/* Sanitized in getAskerQuestion on the way out (spec 2 §11). */}
                <div className="article-content mt-4" data-testid="qtrack-answer-body" dangerouslySetInnerHTML={{ __html: question.answerHtml }} />
              </section>
            ) : null}

            {question.status === "RECEIVED" ? <p className="text-note text-ink-muted">{t("qtrack.keep")}</p> : null}
          </div>
        )}
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
```

The chip classes `st ok`, `st warn`, `st info` and `st off` exist in `src/shared/styles/liyon/liyon-shell.css`.

- [ ] **Step 6: Headers and body size**

`next.config.ts`:

```ts
const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The E2E server (port 3011) builds into its own folder, so it can run beside a dev server on the same checkout.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // jsdom (inside isomorphic-dompurify) must be loaded by Node itself, not bundled.
  serverExternalPackages: ["isomorphic-dompurify", "jsdom"],
  experimental: {
    // forbidden() from next/navigation: a signed-in non-staff visitor of /admin gets HTTP 403 (requireStaffPage).
    authInterrupts: true,
    // The ask form uploads up to three 5 MB files (spec 2 §9). The proxy only matches "/", but a body that passes
    // through it is cut at 10 MB by default, silently: keep the limit above what the upload route accepts.
    proxyClientMaxBodySize: "20mb",
  },
  async headers() {
    return [
      {
        // A question's own link is a secret: it must never travel to another site in a Referer header (spec 2 §6).
        source: "/:locale(th|en)/questions/:ref*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
};
```

Before writing this, read `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/headers.md` and `proxyClientMaxBodySize.md`; if `proxyClientMaxBodySize` is not accepted under `experimental` by this version's types, place it where the doc says.

- [ ] **Step 7: Checks**

Run: `npx tsc --noEmit && npx eslint src && npx vitest run`
Expected: clean (message test: every key has `th` and `en`; type-scale test passes).

- [ ] **Step 8: Commit**

```bash
git add src next.config.ts
git commit -m "feat(2B): the ask page with suggestions and attachments, the question-link page, the entries on the Portal

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: The sweep job, deployment settings, E2E and README

**Files:**
- Create: `src/features/questions/_internal/sweep.ts`, `src/features/questions/worker.ts`, `e2e/questions.spec.ts`
- Modify: `worker.ts`, `src/shared/lib/env.ts`, `src/shared/lib/env.test.ts`, `src/shared/lib/storage/disk-store.ts`, `src/shared/lib/storage/disk-store.test.ts`, `docker-compose.yml`, `Dockerfile`, `.env.example`, `playwright.config.ts`, `e2e/mailpit.ts`, `e2e/global-setup.ts`, `README.md`

- [ ] **Step 1: The schedule**

Create `src/features/questions/_internal/sweep.ts`:

```ts
import "server-only";
import { logger } from "@/shared/lib/infra/logger";
import { defineSchedule } from "@/shared/lib/infra/queue/define-queue";
import { sweepUnverifiedQuestions } from "./cleanup";
import { SWEEP_UNVERIFIED_EVERY_MS } from "./constants";

const sweep = defineSchedule({
  name: "sweep-unverified-questions",
  everyMs: SWEEP_UNVERIFIED_EVERY_MS,
  tickJobId: "sweep-unverified-questions",
  keep: 10,
  shutdownName: "question-sweep",
  component: "questions",
  label: "sweep-unverified-questions",
  run: () => sweepUnverifiedQuestions(),
});

/** Once a day, plus one run now: what expired while the worker was down is removed at start (spec 2 §10). */
export function startQuestionSweep(): void {
  sweep.start();
  void sweepUnverifiedQuestions().catch((err: unknown) =>
    logger.error("sweep-unverified-questions failed", { component: "questions", err: err instanceof Error ? err.name : typeof err }),
  );
}
```

Create `src/features/questions/worker.ts`:

```ts
import "server-only";

/** What worker.ts starts for questions: a module of its own, so the worker never loads the Portal components. */
export { startQuestionSweep } from "./_internal/sweep";
```

In `worker.ts`, import it beside the others and start it after `startTranslateWorker()`:

```ts
  const { startQuestionSweep } = await import("@/features/questions/worker");
```

```ts
  startQuestionSweep();
```

`sweep.ts` reaches only `cleanup.ts`, which imports no other feature, so the worker never loads Portal components. The E2E run of Step 7 proves it: global-setup starts the worker and waits for "worker ready".

- [ ] **Step 2: Production must name its upload directory; private file modes**

`src/shared/lib/env.test.ts`, add:

```ts
  it("requires UPLOAD_DIR in production", () => {
    const production = { ...good, NODE_ENV: "production", AI_PROVIDER: "fake" } as unknown as NodeJS.ProcessEnv;
    expect(() => validateEnv(production)).toThrow(/UPLOAD_DIR/);
    expect(() => validateEnv({ ...production, UPLOAD_DIR: "/data/uploads" } as unknown as NodeJS.ProcessEnv)).not.toThrow();
  });
```

(If `readAiEnv` refuses `AI_PROVIDER: "fake"` in production, use the provider settings its own production test uses in `src/shared/lib/ai/env.test.ts`.)

`src/shared/lib/env.ts`, after the `readAiEnv` block:

```ts
  // Attachments must survive a deploy: production never falls back to a folder inside the app (spec 2 §9).
  if (env.NODE_ENV === "production" && !env.UPLOAD_DIR) problems.push("UPLOAD_DIR: required in production");
```

`src/shared/lib/storage/disk-store.test.ts`, add:

```ts
  it("keeps files private to the app's own user", async () => {
    const key = newStorageKey();
    await store.put(key, new Uint8Array([1]));
    const { stat } = await import("node:fs/promises");
    expect((await stat(path.join(root, "uploads", key))).mode & 0o777).toBe(0o600);
    expect((await stat(path.join(root, "uploads"))).mode & 0o777).toBe(0o700);
  });
```

`src/shared/lib/storage/disk-store.ts`, in `put`: `await mkdir(this.root, { recursive: true, mode: 0o700 });` and open the part file with mode `0o600` (`openFile(part, "wx", 0o600)`).

Run: `npx vitest run src/shared/lib` → PASS.

- [ ] **Step 3: Compose, Dockerfile, example env (edited, never run)**

`docker-compose.yml`: in the `&app-env` block add

```yaml
      # Question attachments. One volume, mounted in web and worker at the same path.
      UPLOAD_DIR: /data/uploads
```

add to both `web` and `worker`:

```yaml
    volumes:
      - uploads:/data/uploads
```

and to the top-level `volumes:` list `uploads:` beside `db_data` and `redis_data`.

`Dockerfile`: before the line `USER nextjs` add

```dockerfile
# Question attachments live on a volume mounted here; the directory must belong to the app's user before the mount.
RUN mkdir -p /data/uploads && chown nextjs:nodejs /data/uploads
```

`.env.example`: replace the three `UPLOAD_DIR` comment lines of plan 2A with

```
# Where question attachments are stored. Optional in development (default: .local-services/uploads).
# Required in production: a directory that survives a deploy, is backed up, and is shared by web and worker.
# UPLOAD_DIR=/var/lib/ufaq/uploads
```

- [ ] **Step 4: E2E helpers**

`playwright.config.ts`, in `E2E_ENV`:

```ts
  UPLOAD_DIR: ".local-services/uploads-e2e",
```

`e2e/mailpit.ts`: make the waiting loop reusable and add the question link:

```ts
/** Wait for the newest email to `to` whose text matches `pattern`, and return the match. */
export async function waitForMail(to: string, pattern: RegExp, timeoutMs = 30_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const search = await mailpitJson<Search>(`/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    for (const { ID } of search.messages) {
      const message = await mailpitJson<{ Text: string }>(`/api/v1/message/${ID}`);
      const found = pattern.exec(message.Text)?.[0];
      if (found) return found;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("no matching email arrived");
}

/** The asker's own link from a question email. */
export const waitForQuestionLink = (to: string) => waitForMail(to, /https?:\/\/\S+\/(?:th|en)\/questions\/[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}/);
```

and make `waitForMagicLink` call `waitForMail(to, /https?:\/\/\S+\/api\/auth\/magic-link\/verify\S+/, timeoutMs)` (its error message may change; check no spec asserts the old text).

`e2e/global-setup.ts`: add `"/th/ask"`, `"/th/questions/warmup"` and `"/api/v1/public/questions/suggest?q=warm"` to `WARM_UP_PATHS`.

- [ ] **Step 5: The E2E spec**

Create `e2e/questions.spec.ts`:

```ts
import { expect, test, type Browser, type Page } from "@playwright/test";
import { waitForQuestionLink } from "./mailpit";
import { adminApi, signInAsAdmin } from "./staff";

const QUESTION_SETTINGS_API = "/api/v1/admin/settings/questions";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

/** Sets the question mode through the admin API, in a browser context of its own. */
async function setMode(browser: Browser, questionMode: "OPEN" | "LOGIN" | "CLOSED"): Promise<void> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInAsAdmin(page, "/admin/settings");
  await adminApi(page, "put", QUESTION_SETTINGS_API, { questionMode, answerReview: false });
  await context.close();
}

const fillQuestion = async (page: Page, title: string) => {
  await page.getByLabel("หัวข้อคำถาม").fill(title);
  await page.getByLabel("รายละเอียด").fill("ต้องใช้เอกสารอะไรบ้างครับ\nขอบคุณครับ");
};

test.afterAll(async ({ browser }) => {
  // Other specs expect a closed question system.
  await setMode(browser, "CLOSED");
});

test("open mode: a visitor asks with a file, confirms from the email and follows the question", async ({ page, browser }) => {
  await setMode(browser, "OPEN");
  const email = `asker-${Date.now()}@example.com`;
  const title = `ขอใบรับรองการเป็นนักศึกษา ${Date.now()}`;

  await page.goto("/th");
  await page.getByTestId("ask-entry").getByRole("link", { name: "ถามเจ้าหน้าที่" }).click();
  await expect(page).toHaveURL(/\/th\/ask$/);

  await fillQuestion(page, title);
  await page.getByLabel("ชื่อของคุณ").fill("สมชาย ทดสอบ");
  await page.getByLabel("อีเมลของคุณ").fill(email);
  await page.getByLabel("ไฟล์แนบ (ไม่บังคับ)").setInputFiles({ name: "หลักฐาน.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("ask-files")).toContainText("หลักฐาน.png");
  await page.getByRole("button", { name: "ส่งคำถาม" }).click();
  await expect(page.getByTestId("ask-sent")).toContainText("ตรวจกล่องอีเมลของคุณ");
  await expect(page.getByTestId("ask-sent")).toContainText(email);

  const link = await waitForQuestionLink(email);
  const response = await page.goto(link);
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(page.getByTestId("qtrack-status-chip")).toHaveText("รอยืนยันอีเมล");
  await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();
  // Opening the link alone confirms nothing: the body and the files stay hidden until the click.
  await expect(page.getByTestId("qtrack-body")).toHaveCount(0);

  await page.getByTestId("verify-question").click();
  await expect(page.getByTestId("qtrack-status-chip")).toHaveText("เจ้าหน้าที่ได้รับแล้ว");
  await expect(page.getByTestId("qtrack-number")).toHaveText(/^เลขอ้างอิง #\d+$/);
  await expect(page.getByTestId("qtrack-body")).toContainText("ขอบคุณครับ");

  const download = page.waitForEvent("download");
  await page.getByTestId("qtrack-files").getByRole("link", { name: "หลักฐาน.png" }).click();
  expect((await download).suggestedFilename()).toBe("หลักฐาน.png");

  await page.goto(`${link}x`);
  await expect(page.getByTestId("qtrack")).toHaveCount(0);
});

test("the form refuses a file that is not an image or a PDF, whatever its name says", async ({ page, browser }) => {
  await setMode(browser, "OPEN");
  await page.goto("/th/ask");
  await fillQuestion(page, "ทดสอบไฟล์ที่ไม่อนุญาต");
  await page.getByLabel("ชื่อของคุณ").fill("สมชาย");
  await page.getByLabel("อีเมลของคุณ").fill(`asker-${Date.now()}@example.com`);
  await page.getByLabel("ไฟล์แนบ (ไม่บังคับ)").setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("MZ not an image") });
  await page.getByRole("button", { name: "ส่งคำถาม" }).click();
  await expect(page.getByTestId("ask-problem")).toHaveText("แนบได้เฉพาะไฟล์ JPEG, PNG, WebP และ PDF");
});

test("login mode sends a visitor to sign in; closed mode hides the entry and the form", async ({ page, browser }) => {
  await setMode(browser, "LOGIN");
  await page.goto("/th/ask");
  await expect(page).toHaveURL(/\/th\/login\?callbackURL=%2Fth%2Fask$/);

  await setMode(browser, "CLOSED");
  await page.goto("/th");
  await expect(page.getByTestId("ask-entry")).toHaveCount(0);
  await page.goto("/th/ask");
  await expect(page.getByRole("heading", { level: 1, name: "ขณะนี้ปิดรับคำถาม" })).toBeVisible();
  await expect(page.getByTestId("ask-form")).toHaveCount(0);
});
```

- [ ] **Step 6: README**

In `README.md`:

- New section "Questions" after "Users and settings" (plain English, the house style of the file):

```markdown
## Questions

The question system (spec 2) is built in four steps. After step 2B a person can send a question from the Portal;
the pages where staff answer come with step 2C. **Keep the mode `CLOSED` in `/admin/settings` until 2C is deployed**:
a question sent before that reaches nobody's screen.

- `/th/ask`, `/en/ask`: the form. Mode `OPEN` lets anyone ask; a person who is not signed in confirms the address
  through an emailed link before staff see the question. Mode `LOGIN` asks for a sign-in first. Mode `CLOSED` shows a
  notice, and the "ถามเจ้าหน้าที่" entries disappear from the home, search and article pages.
- `/th/questions/<id>.<signature>`: the asker's own page of one question. The link is the only key to it, so it is
  never indexed, never sent in a `Referer`, and never logged. Changing `BETTER_AUTH_SECRET` voids every such link.
- Attachments: JPEG, PNG, WebP or PDF, 5 MB each, three per question. The type is read from the file's first bytes.
  Files are stored under `UPLOAD_DIR` with names the server makes, and are served only as downloads.
- Limits per hour: 5 questions per client address, 3 per email address. Without Redis, sending is refused (503).
- The worker deletes a question that was not confirmed within 7 days, with its files (`sweep-unverified-questions`,
  once a day and at start).

What the question system stores about a person, for the privacy policy an admin writes in `/admin/settings`: the name
and the email address typed into the form (or those of the account), the question's subject and text, the files
attached, and the time. It does not store the client's address.
```

- In the production section (where `BETTER_AUTH_SECRET` and the other required settings are listed), add: "`UPLOAD_DIR`: required. The app refuses to start in production without it. The compose file mounts the volume `uploads` at `/data/uploads` in `web` and `worker`; include it in backups."

- [ ] **Step 7: Every check, then E2E**

```bash
npx tsc --noEmit
npx eslint src e2e tests
npx vitest run
npm run test:db
```

Expected: all clean.

Then, with the db tests finished:

```bash
rm -rf .next-e2e; caffeinate -dims npx playwright test > /private/tmp/ufaq-2b-e2e.log 2>&1; echo exit=$?; tail -6 /private/tmp/ufaq-2b-e2e.log
```

Expected: `exit=0`, 27 passed (24 before, plus three). The worker's "worker ready" in global-setup also proves the new worker import loads outside Next.

- [ ] **Step 8: Look at the pages**

With a temporary spec that is deleted before committing, set the mode to `OPEN` and take full-page screenshots of `/th/ask` (empty, and with a title typed so that suggestions show if an article matches) and of a question-link page in each of the states "รอยืนยันอีเมล" and "เจ้าหน้าที่ได้รับแล้ว", at 1440px and 390px, light and dark. Check: fields align and are labelled; the file list wraps long names; the status chip is readable in both themes; nothing overflows at 390px. Fix what is wrong, re-run `e2e/questions.spec.ts`.

- [ ] **Step 9: Commit**

```bash
git add src worker.ts e2e playwright.config.ts docker-compose.yml Dockerfile .env.example README.md
git commit -m "feat(2B): the daily sweep of unconfirmed questions, UPLOAD_DIR for production, E2E for asking, README

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 10: Hand over**

Report: what was built, test counts, and:

- No migration in this plan. After merging: nothing to run on the database. A running worker must be restarted to start the sweep.
- The question system must stay `CLOSED` until plan 2C is merged.
- Next: plan 2C (the question desk).
