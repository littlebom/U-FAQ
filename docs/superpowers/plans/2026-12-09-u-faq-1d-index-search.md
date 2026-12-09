# U-FAQ 1D: Index and Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Published articles are split into chunks and embedded by a queued job, and anyone can search the Portal in Thai and English. Search combines meaning (pgvector) with exact words (`pg_trgm`). `searchKnowledge` is ready for the chatbot of spec 3.

**Architecture:** `src/shared/lib/ai` exposes one provider interface (`embed`, `generateText`) with two adapters, Gemini and a deterministic fake, and records every call in `ai_usage`. A new feature, `src/features/search`, holds:
- the chunker;
- the index service and its BullMQ queue, plus the 10-minute sweep (run by `worker.ts`);
- the hybrid search service (`searchArticles`, `searchKnowledge`);
- the search rate limit;
- the Portal results component.

The article and category routes enqueue index jobs after their transaction commits, using the `toIndex` lists that 1C left for this purpose. The Portal gets `/[locale]/search` and a search box on the home page. The admin article table gets the index state of each language, a filter and a "re-index" button.

**Tech Stack:** Next.js 16.4.6, React 19.2.8, Prisma 7.10 (raw SQL for `vector` and `pg_trgm`), PostgreSQL 17 + pgvector 0.8 + pg_trgm, BullMQ 5.71, ioredis, `@google/genai` `^1.48.0` (SRC's range), zod 4, Vitest 4, Playwright (installed Chrome).

**Spec:** `docs/superpowers/specs/2026-12-09-u-faq-1-foundation-design.md`, these sections:
- §7: the `index-translation` and `sweep-pending-index` jobs
- §8: provider, indexing, search, public API
- §9: Portal `/search` and the admin article table
- §10: failure rows for embedding, the worker and Redis
- §11: tests
- §12: porting rows for the chunker, vector store, `ai/*` and the embedding queue
- §13 step 4
- §15: model ids

Overview: `docs/superpowers/specs/2026-12-09-u-faq-overview.md`. Hand-off notes: `docs/superpowers/HANDOFF.md` ("Plan 1D").

**Plan series:** 1A skeleton (done) → 1B auth and theme (done) → 1C categories and articles (done) → **1D index and search (this plan)** → 1E AI translation drafts → 1F users and settings. `SRC` means `/Users/jira/SoftwareDev/U-Course-Builder` (read-only).

## Decisions this plan makes

1. **Scope is spec §13 step 4.** The plan also builds what 1C decision 1 deferred to 1D: the index-status column, its filter and the per-article "re-index" button (spec §8, §9). It does **not** build the translation feature (1E). `generateText` is built and tested here because spec §8 defines the provider interface with it. Step 1 of the E2E path in spec §11 uses an AI translation draft. That step waits for 1E, so here the E2E publishes both languages by hand and searches in both.

2. **AI provider (spec §8).** `AiProvider { name, embeddingModel, textModel, embed(texts, kind), generateText({ system, prompt }) }`. `AI_PROVIDER` selects the adapter:
   - `fake`: the default when `NODE_ENV` is not `production`. Production must name a provider, and `fake` is refused there.
   - `gemini`: needs `GEMINI_API_KEY`.

   Embeddings use `gemini-embedding-001` with these settings:
   - `outputDimensionality: 768`;
   - `taskType`: `RETRIEVAL_DOCUMENT` or `RETRIEVAL_QUERY`;
   - each vector is normalized here, because Gemini normalizes only its 3072-dimension output;
   - one request per text, 8 at a time, 3 attempts with back-off on 429/5xx, as SRC's `embeddings.ts` does.

   `GEMINI_TEXT_MODEL` defaults to `gemini-4-hydrogen`, the `DEFAULT_TEXT_MODEL` of SRC's `text-models.ts` (checked 2026-11-30). Task 1 step 1 checks both model ids again against Google's model list (spec §15). `readAiEnv` never puts the key in an error or a log.

3. **AI usage (spec §4, §8).** Each successful `embed` call (one batch) writes one `ai_usage` row, and so does each `generateText` call. This includes the fake provider, with model `fake-embedding` / `fake-text`. Features:
   - `EMBED_DOCUMENT` or `EMBED_QUERY` for `embed`, by kind;
   - `TRANSLATE` for `generateText`.

   Embedding rows record 0 tokens: the Gemini embedding API returns no token count. A failed record is logged and never fails the AI call.

4. **Chunker (spec §8 step 3), ported from SRC's `chunkTiptapLesson` to take HTML.**
   - **Sections:** content is split at `h1`–`h3`. Stored HTML only has `h2` and `h3`, and `h4` counts as body text.
   - **Body size:** a section body is at most 2,000 characters, counted in code points. Paragraphs (block elements and `<br>`) are packed in order. A paragraph longer than 2,000 characters is cut at its last space past the halfway point. When there is no such space, it is cut hard, but never before a combining mark, so Thai vowels and tone marks stay with their letter.
   - **Header line:** every chunk starts with `category › title › heading`. The category name is in the translation's own language, with the Thai name as fallback. It is left out when the article has no category.
   - **No minimum length.** SRC drops chunks under 30 characters, but short FAQ answers are the main content here.
   - **Empty sections** are dropped.
   - **No DOMPurify.** The HTML was sanitized on save, so the chunker uses regular expressions and the worker never loads DOMPurify. The handoff's `clearWindow` note therefore does not arise.

5. **Index job (spec §8 steps 2–6).**
   - **Steps:** `indexTranslation(id)` loads the translation and chunks it. Existing embeddings are reused by `contentHash`, so a save that changed nothing embeds nothing (handoff note "avoid needless embeddings"). Only the new hashes are embedded. Then one transaction does the rest:
     - It locks the translation row (`SELECT … FOR UPDATE`). Saves update that row, so the job and a save never interleave: a save that commits first is seen by the re-read, and a save that comes later waits and then sets `PENDING` again over the job's `READY`.
     - It reads and chunks the row **again**. If the chunks differ from what was embedded, it returns `stale` and writes nothing: a newer save has its own job, or the sweep picks it up.
     - It replaces the chunks and sets `READY` and `indexed_at`.
   - **Raw SQL for index state.** The job's writes (`READY`, `FAILED`) and `rebuildIndex` / `requestReindex` use raw SQL, so `updated_at` keeps meaning "last edited by a person". The category service's `queueReindex` keeps 1C's Prisma `updateMany`, which does bump `updated_at`: a rename is an edit, and the sweep then measures its 5 minutes from it.
   - **Job ids.** Jobs enqueued after a save carry no job id. A save made during a running job must get a job of its own; the hash reuse keeps duplicate jobs cheap. Jobs from the sweep, `index:rebuild` and the "re-index" button use job id `sweep-<id>` with skip-if-busy instead. Those three leave `updated_at` old, so the next sweep would see the translation as long overdue; sharing the job id makes the sweep find the job busy instead of embedding the same translation twice.
   - **Retries and failure.** The queue makes 3 attempts with exponential back-off from 10 s. After the last failed attempt the translation is set to `FAILED` with `index_error` (at most 500 characters). Its old chunks are kept, so it is still found by words (spec §10).
   - **Sweep.** `sweep-pending-index` runs every 10 minutes and once when the worker starts. It queues `PUBLISHED` translations that have been `PENDING` for over 5 minutes, using job id `sweep-<id>` with skip-if-busy. Startup and `index:rebuild` also queue the translations 1C left `PENDING`.
   - **FAILED is not swept.** The "re-index" button is the way back.

6. **Enqueue points.**
   - Article `POST` and `PATCH` enqueue the `toIndex` list returned by the service.
   - Category `PATCH` and `DELETE` do the same. `updateCategory` and `deleteCategory` now return `toIndex` too, and their HTTP responses are unchanged.
   - The new `POST /api/v1/admin/articles/[id]/reindex` enqueues the article's published translations.

   `enqueueIndexJobs` never throws. On the first failure, for example when Redis is down, it stops, logs, and leaves the rest `PENDING` for the sweep (spec §10). A save therefore never waits more than one 3-second enqueue timeout.

7. **Switching provider.** Reused embeddings would keep vectors from the old model, so `npm run index:rebuild` deletes every chunk and sets every published translation to `PENDING`. It then queues all of them. The README says to run it after changing `AI_PROVIDER`. The command removes only derived data.

8. **Which translations a search covers (spec §8 step 2).** A translation is searched when all of these hold:
   - it is `PUBLISHED`;
   - its article's Thai translation is published;
   - the article has no category, or its category is active (handoff "hidden categories", 1C decision 15);
   - it is in the requested language, or the request is `en`, it is Thai, and the article has no published English translation.

   One SQL fragment states this set, and both search methods and `searchKnowledge` use it. As a result each article has exactly one candidate translation per language, and it is the one the Portal would show.

9. **Word search.** For each candidate the query computes `word_similarity(q, title)`, and the larger of `word_similarity(q, excerpt)` and `word_similarity(q, content_text)`. The rank score is `2 × title + max(excerpt, content)`, so titles weigh most. A candidate must reach `0.3` in at least one field. The spec gives no lower bound, and without one every article would match. The 30 best are kept.

10. **Meaning search.** The query embedding has a 3-second timeout (`withTimeout`). The search takes the 30 nearest chunks by cosine similarity, keeps those at 0.35 or more, and keeps the best chunk of each article. If the embedding fails or times out, only the word results are used. The failure is logged and `SearchResult.semantic` is `"unavailable"` (spec §10).

11. **Fusion and result (spec §8 steps 4–6).**
    - **Score:** RRF with k = 60. Equal scores keep the order in which articles first appeared, meaning results first.
    - **Result:** the top 10.
    - **Snippet:** the best chunk's text without its header line, at most 240 characters. An article found only by words shows its excerpt instead.
    - **Log:** one `SearchLog` row per search with the normalized query, the language and the number of results. No IP and no user id.
    - **Tuning constants:** 0.35, 30, 60, 10, 0.3, 3 s, 240, 2–200 and 30/min all live in `src/features/search/_internal/constants.ts`.

12. **Query rule (spec §8 step 1).** Whitespace is collapsed and trimmed, and the query must be 2–200 code points. `searchArticles` throws `QUERY_INVALID` (422) otherwise. The page checks the query first so it can show a message instead.

13. **`searchKnowledge`** returns the best chunks by meaning only, each with `articleId`, `translationId`, `locale`, `title`, `slug`, `chunkText` and `score`. It uses the same candidate set and the 0.35 floor. `limit` defaults to 5, clamped to 1–20. If the embedding fails it throws, and the chatbot of spec 3 decides what to do.

14. **Rate limit (spec §8).** Each client IP gets 30 searches per 60-second fixed window, counted in Redis (`rl:search:<ip>:<window>`), so every web instance shares the count.
    - The limit applies to the public API **and** the search page, because every search pays for a query embedding.
    - The client IP is read exactly as better-auth reads it: `CLIENT_IP_HEADER` and `TRUSTED_PROXIES` through `getIPFromHeader` from `@better-auth/core/utils/ip`. That package is added as a direct dependency, pinned to 1.7.14 like `better-auth`.
    - Outside production, a request with no usable IP counts as `127.0.0.1`. In production it is not limited, as better-auth does too.
    - If Redis is missing, fails, or does not answer within 500 ms, the search is allowed and a warning is logged at most once a minute (spec §8).
    - The IP is never logged.

15. **Admin (spec §8, §9).**
    - `AdminArticleRow` gains `indexStatus` for each language.
    - `articleListQuery` gains `indexStatus`. It matches an article with a translation in that state, the same way the status filter works.
    - The table shows one chip per language: NONE grey, PENDING amber, READY green, FAILED red.
    - Each row has a "re-index" button, disabled while Thai is a draft. `requestReindex` uses raw SQL to set `PENDING` on the article's published translations and answers `NOTHING_TO_INDEX` (422) when none is published.

16. **Worker entry.** `worker.ts` imports `@/features/search/worker`. This small public module exports only the queue functions, so the worker process never loads the Portal components that `search/server.ts` carries, nor `next/link` or `next/navigation` (handoff rule).

17. **Portal.**
    - `SearchBox` is a plain GET form in `src/shared/components`, placed on the home page and the search page. It works without JavaScript.
    - `/[locale]/search?q=` is rendered on the server with `robots: noindex`.
    - The page has five states: empty, too short, too long, limited, and results or none.
    - The language switch keeps `?q=`.
    - Results reuse the article-link look. A Thai result on `/en` shows the "In Thai" badge.

18. **No schema change.** The tables, the HNSW index and the trigram indexes all come from 1A, so no migration is needed. `listPublicArticles`' negative-limit clamp (handoff) stays in the backlog, because no search API exposes a limit.

19. **Tests.**
    - Unit tests stay offline: the Gemini SDK is mocked.
    - Db tests swap in a provider that maps text to fixed axes, through `setAiProviderForTests`.
    - The E2E server and its worker run with `AI_PROVIDER=fake`.
    - The db tests reach the queue's internals directly (`indexQueue`). The feature-boundary rule covers app code, not tests.

**Backlog (not in this plan):** the word search calls `word_similarity()` directly, so the trigram GIN indexes of 1A are not used and every search scans the candidates. At FAQ scale that is fine; switch to the `<%` operator if search slows down.

**Needed from the user (not blocking):** `GEMINI_API_KEY` and confirmation of the text model. Everything here runs on `AI_PROVIDER=fake` until then. To switch, set `AI_PROVIDER=gemini` and the key in `.env`, then run `npm run index:rebuild`.

## Global Constraints

- **Node and packages:** Node `^22.13.0 || >=24.0.0`. Add packages with exactly the ranges given in the task (`"@google/genai": "^1.48.0"`, `"@better-auth/core": "1.7.14"`), then run `npm install`.
- **Read-only folders:** never modify `/Users/jira/Liyon-Theme` or `/Users/jira/SoftwareDev/U-Course-Builder`. Never edit `src/shared/styles/liyon/*`.
- **Ports:**
  - PostgreSQL `5432` (Homebrew, no Docker), Redis `127.0.0.1:6380`, Mailpit `1026` (SMTP) and `8026` (UI).
  - Port 3000 belongs to another project: never use or stop it.
  - The dev server runs on `3010` and E2E on `3011`.
  - `next build` runs only with `NEXT_DIST_DIR=.next-e2e`.
- **Services:** start them with `npm run services:local`.
- **Forbidden commands:**
  - `prisma migrate reset`
  - `prisma migrate dev` without `--create-only`
  - `docker compose down -v`
  - any command that deletes a database or volume

  This plan has no migration.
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
  - Code outside a feature imports it only through `index.ts` (client-safe), `server.ts` (server-only) or a named small public module (`features/auth/client-ip.ts`, `features/search/worker.ts`).
  - Inside `src/features/search`, files import each other directly. `features/search` may import `@/features/articles/server` and types from `@/features/articles`.
  - Nothing reachable from `worker.ts` imports `next/navigation`, `next/link` or React components.
- **Admin access:**
  - Every `/admin` page starts with `await requireStaffPage(...)`.
  - Every `/api/v1/admin` handler calls `requireRole(STAFF_ROLES, request.headers)`.
  - Every mutating handler calls `assertSameOrigin(request, process.env.APP_URL ?? "")` before it, and, when it has a body, `readJson` and zod.
  - Answers go through `ok` / `okEmpty` / `okList` / `fail` / `handleApiError`.
- **`vector` column:** read and write `article_chunks.embedding` only with `$queryRaw` / `$executeRaw` and a literal from `toVectorLiteral`.
- **Privacy:** never log a search query, an IP, an email, a key or a token. `SearchLog` stores the query, the locale and the count only (spec §4).
- **UI text:**
  - Every UI string is a key in `src/shared/lib/i18n/messages/*.ts` with Thai and English text.
  - Keys are prefixed by area: `search.*` for the Portal search, `art.*` / `content.*` for admin.
  - No `<footer>` element.
- **Commits:** commit after every task with the message given in its last step, ending with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never commit `.superpowers/`, `.claude/`, `.env`, `.local-services/` or `.next-e2e/`.

## File map

```
package.json                                            @google/genai (T1), @better-auth/core (T6), index:rebuild (T3)
.env.example, README.md                                 AI_PROVIDER, GEMINI_* (T1), search index (T3), rate limit (T6)
vitest.setup.ts, tests/db/env.ts, playwright.config.ts   AI_PROVIDER=fake (T1)
worker.ts                                               starts the index worker and sweep (T3)
scripts/index-rebuild.ts                                npm run index:rebuild (T3)
src/shared/lib/env.ts                                   validateEnv checks the AI settings (T1)
src/shared/lib/ai/{types,vector,fake,gemini,env,metered,usage,provider}.ts    T1
src/shared/lib/infra/rate-limit.ts                      T6
src/shared/components/search-box.tsx                    T7
src/shared/lib/i18n/messages/{search.ts,content.ts}, messages.ts    T4, T7
src/features/auth/_internal/client-ip.ts, src/features/auth/client-ip.ts     T6
src/features/articles/
  _internal/types.ts, validation.ts, article.service.ts, category.service.ts  T4
  _internal/public.service.ts (getPublicArticleLinks)   T5
  components/admin/{index-chip.tsx,reindex-button.tsx,api.ts}                  T4
  index.ts, server.ts                                   T4, T5
src/features/search/
  _internal/constants.ts, chunker.ts                    T2
  _internal/index.service.ts, index-queue.ts            T3
  _internal/{types,query,fusion,snippet,search.service}.ts    T5
  _internal/{rate-limit,validation}.ts                  T6
  components/search-results.tsx                         T7
  server.ts (T3, T5, T6, T7), index.ts (T5), worker.ts (T3)
src/app/api/v1/admin/articles/{route.ts,[id]/route.ts,[id]/reindex/route.ts}  T4
src/app/api/v1/admin/categories/[id]/route.ts           T4
src/app/api/v1/public/search/route.ts                   T6
src/app/admin/articles/page.tsx                         T4
src/app/[locale]/{page.tsx,search/page.tsx}             T7
tests/db/{ai-usage,index,index-wiring,search,search-api}.db.test.ts, tests/db/search-helpers.ts   T1, T3–T6
e2e/search.spec.ts                                      T7
```

---

### Task 1: AI provider

**Files:**
- Modify: `package.json` (add `"@google/genai": "^1.48.0"` to `dependencies`), `src/shared/lib/env.ts`, `src/shared/lib/env.test.ts`, `.env.example`, `vitest.setup.ts`, `tests/db/env.ts`, `playwright.config.ts`, `docker-compose.yml`, `README.md`
- Create: `src/shared/lib/ai/types.ts`, `vector.ts`, `fake.ts`, `gemini.ts`, `env.ts`, `metered.ts`, `usage.ts`, `provider.ts`
- Test: `src/shared/lib/ai/{vector,fake,gemini,env,metered}.test.ts`, `tests/db/ai-usage.db.test.ts`

**Interfaces:**
- Consumes: `prisma` (`@/shared/lib/infra/prisma`), `logger` (`@/shared/lib/infra/logger`).
- Produces:
  - `types.ts`: `EMBEDDING_DIMENSIONS = 768`, `type EmbedKind = "document" | "query"`, `interface GeneratedText { text; inputTokens; outputTokens }`, `interface AiProvider { name; embeddingModel; textModel; embed(texts: string[], kind: EmbedKind): Promise<number[][]>; generateText(input: { system: string; prompt: string }): Promise<GeneratedText> }`
  - `vector.ts`: `normalize(v): number[]`, `toVectorLiteral(v): string`, `dot(a, b): number`
  - `fake.ts`: `fakeEmbedding(text): number[]`, `fakeProvider: AiProvider`
  - `gemini.ts`: `EMBEDDING_MODEL`, `isRetryable(err)`, `createGeminiProvider({ apiKey, textModel, sleep? }): AiProvider`
  - `env.ts`: `DEFAULT_TEXT_MODEL`, `type AiEnv`, `readAiEnv(env): AiEnv`
  - `metered.ts`: `type AiFeatureName`, `interface AiUsageEntry`, `type UsageRecorder`, `metered(provider, record): AiProvider`
  - `usage.ts`: `recordAiUsage(entry): Promise<void>`
  - `provider.ts`: `getAi(): AiProvider`, `setAiProviderForTests(p: AiProvider | null): void`

- [ ] **Step 1: Confirm the model ids (spec §15)**

Open https://ai.google.dev/gemini-api/docs/models and https://ai.google.dev/gemini-api/docs/embeddings. Confirm that both pages still list these ids:
- `gemini-embedding-001`, which supports `outputDimensionality` 768 and `taskType` `RETRIEVAL_DOCUMENT` / `RETRIEVAL_QUERY`;
- `gemini-4-hydrogen`.

If a page lists a different current id, use it for `EMBEDDING_MODEL` or `DEFAULT_TEXT_MODEL` below and say so in the task report. Note what you found in the commit message body.

- [ ] **Step 2: Add the SDK**

In `package.json` `dependencies`, after `"@prisma/client"`, add `"@google/genai": "^1.48.0",`. Run:

```bash
npm install
```

Expected: exits 0, and `node_modules/@google/genai/package.json` exists.

- [ ] **Step 3: Write the failing unit tests**

`src/shared/lib/ai/vector.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { dot, normalize, toVectorLiteral } from "./vector";

describe("normalize", () => {
  it("scales a vector to length 1", () => {
    const v = normalize([3, 4]);
    expect(v[0]).toBeCloseTo(0.6);
    expect(v[1]).toBeCloseTo(0.8);
    expect(dot(v, v)).toBeCloseTo(1);
  });

  it("refuses the zero vector", () => {
    expect(() => normalize([0, 0])).toThrow(/zero/);
  });
});

describe("toVectorLiteral", () => {
  it("writes a pgvector literal of 768 numbers", () => {
    const v = Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));
    const literal = toVectorLiteral(v);
    expect(literal.startsWith("[1,0,0")).toBe(true);
    expect(literal.endsWith(",0]")).toBe(true);
    expect(literal.split(",")).toHaveLength(768);
  });

  it("refuses a vector of another size or with a number that is not finite", () => {
    expect(() => toVectorLiteral([1, 0])).toThrow(/768/);
    expect(() => toVectorLiteral(Array.from({ length: 768 }, () => Number.NaN))).toThrow(/finite/);
  });
});
```

`src/shared/lib/ai/fake.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { fakeEmbedding, fakeProvider } from "./fake";
import { dot } from "./vector";

describe("fake provider", () => {
  it("gives the same unit vector of 768 numbers for the same text", () => {
    const a = fakeEmbedding("วิธีรีเซ็ตรหัสผ่าน");
    expect(a).toHaveLength(768);
    expect(dot(a, a)).toBeCloseTo(1);
    expect(fakeEmbedding("วิธีรีเซ็ตรหัสผ่าน")).toEqual(a);
  });

  it("points texts that share wording closer together than unrelated ones", () => {
    const query = fakeEmbedding("รีเซ็ตรหัสผ่าน");
    expect(dot(query, fakeEmbedding("วิธีรีเซ็ตรหัสผ่านบัญชี"))).toBeGreaterThan(dot(query, fakeEmbedding("ตารางเวลาเปิดห้องสมุด")));
  });

  it("handles empty text and one character", () => {
    expect(dot(fakeEmbedding(""), fakeEmbedding(""))).toBeCloseTo(1);
    expect(dot(fakeEmbedding("ก"), fakeEmbedding("ก"))).toBeCloseTo(1);
  });

  it("embeds a list in order and generates text without the network", async () => {
    const vectors = await fakeProvider.embed(["หนึ่ง", "สอง"], "document");
    expect(vectors).toEqual([fakeEmbedding("หนึ่ง"), fakeEmbedding("สอง")]);
    expect(await fakeProvider.generateText({ system: "s", prompt: "สวัสดี" })).toEqual({
      text: "[fake] สวัสดี",
      inputTokens: 7,
      outputTokens: 13,
    });
  });
});
```

`src/shared/lib/ai/gemini.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ embedContent: vi.fn(), generateContent: vi.fn(), keys: [] as unknown[] }));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { embedContent: sdk.embedContent, generateContent: sdk.generateContent };
    constructor(options: unknown) {
      sdk.keys.push(options);
    }
  },
}));

import { createGeminiProvider, EMBEDDING_MODEL, isRetryable } from "./gemini";

/** 768 numbers: 3 and 4 at two positions, zero elsewhere (length 5 before normalizing). */
const raw = (first: number, second: number) => Array.from({ length: 768 }, (_, i) => (i === first ? 3 : i === second ? 4 : 0));
const provider = () => createGeminiProvider({ apiKey: "test-key", textModel: "gemini-test", sleep: async () => {} });

beforeEach(() => {
  sdk.embedContent.mockReset();
  sdk.generateContent.mockReset();
  sdk.keys.length = 0;
});

describe("gemini embed", () => {
  it("asks for 768 dimensions with the task type of the kind, and scales each vector to length 1", async () => {
    sdk.embedContent.mockResolvedValue({ embeddings: [{ values: raw(0, 1) }] });
    const p = provider();
    const [vector] = await p.embed(["ข้อความ"], "document");
    expect(vector[0]).toBeCloseTo(0.6);
    expect(vector[1]).toBeCloseTo(0.8);
    expect(sdk.keys).toEqual([{ apiKey: "test-key" }]);
    expect(sdk.embedContent).toHaveBeenCalledWith({
      model: EMBEDDING_MODEL,
      contents: "ข้อความ",
      config: { outputDimensionality: 768, taskType: "RETRIEVAL_DOCUMENT" },
    });
    await p.embed(["คำค้น"], "query");
    expect(sdk.embedContent.mock.calls[1][0].config.taskType).toBe("RETRIEVAL_QUERY");
  });

  it("returns the vectors in the order of the texts", async () => {
    sdk.embedContent.mockImplementation(async ({ contents }: { contents: string }) => ({
      embeddings: [{ values: contents === "a" ? raw(0, 1) : raw(2, 3) }],
    }));
    const [a, b] = await provider().embed(["a", "b"], "document");
    expect(a[0]).toBeCloseTo(0.6);
    expect(b[2]).toBeCloseTo(0.6);
  });

  it("retries a 429 and then succeeds", async () => {
    sdk.embedContent.mockRejectedValueOnce(new Error("429 RESOURCE_EXHAUSTED")).mockResolvedValue({ embeddings: [{ values: raw(0, 1) }] });
    await expect(provider().embed(["x"], "query")).resolves.toHaveLength(1);
    expect(sdk.embedContent).toHaveBeenCalledTimes(2);
  });

  it("does not retry a 400, and says how many texts failed", async () => {
    sdk.embedContent.mockRejectedValue(new Error("400 INVALID_ARGUMENT"));
    await expect(provider().embed(["x", "y"], "document")).rejects.toThrow(/2 of 2 texts: 400 INVALID_ARGUMENT/);
    expect(sdk.embedContent).toHaveBeenCalledTimes(2);
  });

  it("refuses an answer with the wrong number of dimensions", async () => {
    sdk.embedContent.mockResolvedValue({ embeddings: [{ values: [1, 2, 3] }] });
    await expect(provider().embed(["x"], "document")).rejects.toThrow(/3 dimensions, expected 768/);
  });
});

describe("gemini generateText", () => {
  it("sends the system instruction to the text model and returns the trimmed text with its token counts", async () => {
    sdk.generateContent.mockResolvedValue({ text: "  Hello  ", usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3 } });
    expect(await provider().generateText({ system: "translate", prompt: "สวัสดี" })).toEqual({ text: "Hello", inputTokens: 12, outputTokens: 3 });
    expect(sdk.generateContent).toHaveBeenCalledWith({ model: "gemini-test", contents: "สวัสดี", config: { systemInstruction: "translate" } });
  });

  it("refuses an empty answer", async () => {
    sdk.generateContent.mockResolvedValue({ text: "" });
    await expect(provider().generateText({ system: "s", prompt: "p" })).rejects.toThrow(/no text/);
  });
});

describe("isRetryable", () => {
  it("retries quota and server errors only", () => {
    expect(isRetryable(new Error("429 Too Many Requests"))).toBe(true);
    expect(isRetryable(new Error("503 UNAVAILABLE"))).toBe(true);
    expect(isRetryable(new Error("400 INVALID_ARGUMENT"))).toBe(false);
  });
});
```

`src/shared/lib/ai/env.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { DEFAULT_TEXT_MODEL, readAiEnv } from "./env";

describe("readAiEnv", () => {
  it("uses the fake provider by default outside production", () => {
    expect(readAiEnv({ NODE_ENV: "development" })).toEqual({ provider: "fake" });
    expect(readAiEnv({ NODE_ENV: "test", AI_PROVIDER: " fake " })).toEqual({ provider: "fake" });
  });

  it("requires a provider in production and refuses the fake one there", () => {
    expect(() => readAiEnv({ NODE_ENV: "production" })).toThrow(/AI_PROVIDER.*required in production/);
    expect(() => readAiEnv({ NODE_ENV: "production", AI_PROVIDER: "fake" })).toThrow(/development and tests only/);
  });

  it("reads the Gemini key and the text model, with the default model when none is set", () => {
    expect(readAiEnv({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "k" })).toEqual({ provider: "gemini", apiKey: "k", textModel: DEFAULT_TEXT_MODEL });
    expect(readAiEnv({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "k", GEMINI_TEXT_MODEL: "m" })).toMatchObject({ textModel: "m" });
  });

  it("refuses Gemini without a key and an unknown provider, without echoing any value", () => {
    expect(() => readAiEnv({ AI_PROVIDER: "gemini", GEMINI_API_KEY: " " })).toThrow(/GEMINI_API_KEY is required/);
    expect(() => readAiEnv({ AI_PROVIDER: "openai-secret-value" })).toThrow(/must be "gemini" or "fake"/);
    expect(() => readAiEnv({ AI_PROVIDER: "openai-secret-value" })).not.toThrow(/openai-secret-value/);
  });
});
```

`src/shared/lib/ai/metered.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { fakeProvider } from "./fake";
import { metered, type AiUsageEntry } from "./metered";

describe("metered", () => {
  it("records one entry per embed call by kind, and none for an empty list", async () => {
    const entries: AiUsageEntry[] = [];
    const ai = metered(fakeProvider, async (entry) => void entries.push(entry));
    await ai.embed(["ก", "ข"], "document");
    await ai.embed(["ค"], "query");
    expect(await ai.embed([], "query")).toEqual([]);
    expect(entries).toEqual([
      { feature: "EMBED_DOCUMENT", model: "fake-embedding", inputTokens: 0, outputTokens: 0 },
      { feature: "EMBED_QUERY", model: "fake-embedding", inputTokens: 0, outputTokens: 0 },
    ]);
  });

  it("records the tokens of generated text as TRANSLATE", async () => {
    const record = vi.fn(async () => {});
    await metered(fakeProvider, record).generateText({ system: "s", prompt: "p" });
    expect(record).toHaveBeenCalledWith({ feature: "TRANSLATE", model: "fake-text", inputTokens: 2, outputTokens: 8 });
  });

  it("records nothing for a failed call, and a failed record does not fail the call", async () => {
    const record = vi.fn(async () => {
      throw new Error("db down");
    });
    const failing = { ...fakeProvider, embed: async () => Promise.reject(new Error("quota")) };
    await expect(metered(failing, record).embed(["x"], "query")).rejects.toThrow("quota");
    expect(record).not.toHaveBeenCalled();
    await expect(metered(fakeProvider, record).embed(["x"], "query")).resolves.toHaveLength(1);
  });
});
```

Append to `src/shared/lib/env.test.ts`, inside `describe("validateEnv", …)`:

```ts
  it("checks the AI settings too", () => {
    expect(() => validateEnv({ ...good, AI_PROVIDER: "openai" } as unknown as NodeJS.ProcessEnv)).toThrow(/AI_PROVIDER/);
    expect(() => validateEnv({ ...good, AI_PROVIDER: "gemini" } as unknown as NodeJS.ProcessEnv)).toThrow(/GEMINI_API_KEY/);
  });
```

- [ ] **Step 4: Run them to see them fail**

Run: `npx vitest run src/shared/lib/ai src/shared/lib/env.test.ts`
Expected: FAIL. The `./vector`, `./fake`, `./gemini`, `./env` and `./metered` modules are missing, and the new env test fails.

- [ ] **Step 5: Write the provider modules**

`src/shared/lib/ai/types.ts`:

```ts
/** The AI provider interface (spec §8). One for the app: search embeddings now, translation drafts from plan 1E. */
export const EMBEDDING_DIMENSIONS = 768; // article_chunks.embedding is vector(768)

export type EmbedKind = "document" | "query";

export interface GeneratedText {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AiProvider {
  /** "gemini" or "fake"; a db-test provider may use another name */
  readonly name: string;
  readonly embeddingModel: string;
  readonly textModel: string;
  /** one vector of EMBEDDING_DIMENSIONS numbers and length 1 per text, in the order of `texts` */
  embed(texts: string[], kind: EmbedKind): Promise<number[][]>;
  generateText(input: { system: string; prompt: string }): Promise<GeneratedText>;
}
```

`src/shared/lib/ai/vector.ts`:

```ts
import { EMBEDDING_DIMENSIONS } from "./types";

/** The vector scaled to length 1: cosine similarity is then the dot product, and pgvector's `<=>` compares directions only. */
export function normalize(vector: readonly number[]): number[] {
  let sum = 0;
  for (const x of vector) sum += x * x;
  const length = Math.sqrt(sum);
  if (!Number.isFinite(length) || length === 0) throw new Error("cannot normalize a zero or non-finite vector");
  return vector.map((x) => x / length);
}

/** A pgvector literal (`[0.1,0.2,…]`) to send with `::vector`. Refuses a vector of the wrong size or with a non-finite number. */
export function toVectorLiteral(vector: readonly number[]): string {
  if (vector.length !== EMBEDDING_DIMENSIONS) throw new Error(`expected ${EMBEDDING_DIMENSIONS} dimensions, got ${vector.length}`);
  if (!vector.every(Number.isFinite)) throw new Error("the vector holds a number that is not finite");
  return `[${vector.join(",")}]`;
}

export function dot(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) sum += a[i] * b[i];
  return sum;
}
```

`src/shared/lib/ai/fake.ts`:

```ts
import { EMBEDDING_DIMENSIONS, type AiProvider } from "./types";
import { normalize } from "./vector";

/** FNV-1a over code points: a fixed hash, so the same text always lands on the same dimensions. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (const ch of text) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * The `fake` provider's embedding (spec §8): the character trigrams of the text, counted into 768 hashed dimensions and
 * scaled to length 1. Texts that share wording point the same way. No network; the same text always gives the same vector.
 */
export function fakeEmbedding(text: string): number[] {
  const chars = Array.from(text.toLowerCase().replace(/\s+/g, " ").trim());
  const counts = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  if (chars.length === 0) {
    counts[0] = 1;
    return counts;
  }
  const size = Math.min(3, chars.length);
  for (let i = 0; i + size <= chars.length; i++) counts[hash(chars.slice(i, i + size).join("")) % EMBEDDING_DIMENSIONS] += 1;
  return normalize(counts);
}

/** For development, tests and E2E: deterministic, offline. Refused in production (env.ts). */
export const fakeProvider: AiProvider = {
  name: "fake",
  embeddingModel: "fake-embedding",
  textModel: "fake-text",
  async embed(texts) {
    return texts.map(fakeEmbedding);
  },
  async generateText({ system, prompt }) {
    const text = `[fake] ${prompt}`;
    return { text, inputTokens: Array.from(system + prompt).length, outputTokens: Array.from(text).length };
  },
};
```

Check: "สวัสดี" is 6 code points (ส ว ั ส ด ี). `inputTokens` is `"s" + "สวัสดี"` = 7, and `"[fake] สวัสดี"` is 7 + 6 = 13, as the fake test expects. For the metered test, `"s" + "p"` is 2 and `"[fake] p"` is 8.

`src/shared/lib/ai/gemini.ts`:

```ts
import { GoogleGenAI } from "@google/genai";
import { logger } from "@/shared/lib/infra/logger";
import { EMBEDDING_DIMENSIONS, type AiProvider, type EmbedKind } from "./types";
import { normalize } from "./vector";

/** Ported from SRC shared/lib/ai/embeddings.ts (spec §12): per-text requests, a few at a time, retried on quota and 5xx. */
export const EMBEDDING_MODEL = "gemini-embedding-001";
const CONCURRENCY = 8;
const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 500;

const TASK_TYPE: Record<EmbedKind, string> = { document: "RETRIEVAL_DOCUMENT", query: "RETRIEVAL_QUERY" };

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 429 (quota) and 5xx (the provider's own trouble) are worth another try; anything else is not. */
export function isRetryable(err: unknown): boolean {
  return /\b429\b|rate limit|quota|resource_exhausted|\b50[0234]\b|unavailable|deadline/i.test(message(err));
}

export interface GeminiOptions {
  apiKey: string;
  textModel: string;
  /** tests pass a no-op */
  sleep?: (ms: number) => Promise<void>;
}

export function createGeminiProvider({ apiKey, textModel, sleep = wait }: GeminiOptions): AiProvider {
  const ai = new GoogleGenAI({ apiKey });

  async function embedOne(text: string, kind: EmbedKind, index: number): Promise<number[]> {
    let lastErr: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const result = await ai.models.embedContent({
          model: EMBEDDING_MODEL,
          contents: text,
          config: { outputDimensionality: EMBEDDING_DIMENSIONS, taskType: TASK_TYPE[kind] },
        });
        const values = result.embeddings?.[0]?.values;
        if (!values || values.length !== EMBEDDING_DIMENSIONS) {
          throw new Error(`the embedding has ${values?.length ?? 0} dimensions, expected ${EMBEDDING_DIMENSIONS}`);
        }
        // Gemini scales only its 3072-dimension output to length 1.
        return normalize(values);
      } catch (err) {
        lastErr = err;
        if (attempt === MAX_ATTEMPTS || !isRetryable(err)) break;
        const waitMs = BASE_BACKOFF_MS * 2 ** (attempt - 1) + (index % 7) * 40;
        logger.warn("embedding failed, retrying", { component: "ai", attempt, waitMs, err: message(err) });
        await sleep(waitMs);
      }
    }
    throw lastErr;
  }

  return {
    name: "gemini",
    embeddingModel: EMBEDDING_MODEL,
    textModel,
    async embed(texts, kind) {
      const out: number[][] = new Array(texts.length);
      for (let i = 0; i < texts.length; i += CONCURRENCY) {
        const slice = texts.slice(i, i + CONCURRENCY);
        const settled = await Promise.allSettled(slice.map((text, j) => embedOne(text, kind, i + j)));
        const failed = settled.filter((r): r is PromiseRejectedResult => r.status === "rejected");
        if (failed.length > 0) {
          throw new Error(`embedding failed for ${failed.length} of ${slice.length} texts: ${message(failed[0].reason)}`);
        }
        settled.forEach((r, j) => {
          out[i + j] = (r as PromiseFulfilledResult<number[]>).value;
        });
      }
      return out;
    },
    async generateText({ system, prompt }) {
      const result = await ai.models.generateContent({ model: textModel, contents: prompt, config: { systemInstruction: system } });
      const text = (result.text ?? "").trim();
      if (!text) throw new Error("the model returned no text");
      return {
        text,
        inputTokens: result.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: result.usageMetadata?.candidatesTokenCount ?? 0,
      };
    },
  };
}
```

`src/shared/lib/ai/env.ts`:

```ts
/** SRC shared/lib/ai/text-models.ts DEFAULT_TEXT_MODEL (checked 2026-11-30; plan 1D Task 1 step 1 checks it again). */
export const DEFAULT_TEXT_MODEL = "gemini-4-hydrogen";

export type AiEnv = { provider: "fake" } | { provider: "gemini"; apiKey: string; textModel: string };

/** The AI settings (spec §14). Errors name the variable, never its value: the key must not reach a log. */
export function readAiEnv(env: Record<string, string | undefined>): AiEnv {
  const production = env.NODE_ENV === "production";
  const provider = env.AI_PROVIDER?.trim() || (production ? "" : "fake");
  if (provider === "fake") {
    if (production) throw new Error("Invalid AI environment: AI_PROVIDER=fake is for development and tests only");
    return { provider: "fake" };
  }
  if (provider !== "gemini") {
    throw new Error(`Invalid AI environment: AI_PROVIDER must be "gemini" or "fake"${provider ? "" : " (it is required in production)"}`);
  }
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("Invalid AI environment: GEMINI_API_KEY is required when AI_PROVIDER=gemini");
  return { provider: "gemini", apiKey, textModel: env.GEMINI_TEXT_MODEL?.trim() || DEFAULT_TEXT_MODEL };
}
```

`src/shared/lib/ai/metered.ts`:

```ts
import type { AiProvider } from "./types";

/** The AiFeature enum of prisma/schema.prisma, without importing the Prisma client. */
export type AiFeatureName = "EMBED_DOCUMENT" | "EMBED_QUERY" | "TRANSLATE";

export interface AiUsageEntry {
  feature: AiFeatureName;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export type UsageRecorder = (entry: AiUsageEntry) => Promise<void>;

/**
 * The provider with one usage entry per successful call (spec §8: every call is recorded in AiUsage). Embedding APIs
 * return no token count, so embeddings record 0 tokens. A failed record never fails the call.
 */
export function metered(provider: AiProvider, record: UsageRecorder): AiProvider {
  const safely = (entry: AiUsageEntry) => record(entry).catch(() => undefined);
  return {
    name: provider.name,
    embeddingModel: provider.embeddingModel,
    textModel: provider.textModel,
    async embed(texts, kind) {
      if (texts.length === 0) return [];
      const vectors = await provider.embed(texts, kind);
      await safely({ feature: kind === "query" ? "EMBED_QUERY" : "EMBED_DOCUMENT", model: provider.embeddingModel, inputTokens: 0, outputTokens: 0 });
      return vectors;
    },
    async generateText(input) {
      const out = await provider.generateText(input);
      await safely({ feature: "TRANSLATE", model: provider.textModel, inputTokens: out.inputTokens, outputTokens: out.outputTokens });
      return out;
    },
  };
}
```

`src/shared/lib/ai/usage.ts`:

```ts
import "server-only";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import type { AiUsageEntry } from "./metered";

/** One ai_usage row. Logged and swallowed on failure: counting must never break search or indexing. */
export async function recordAiUsage(entry: AiUsageEntry): Promise<void> {
  try {
    await prisma.aiUsage.create({ data: entry });
  } catch (err) {
    logger.warn("AI usage not recorded", { component: "ai", feature: entry.feature, err: err instanceof Error ? err.message : String(err) });
  }
}
```

`src/shared/lib/ai/provider.ts`:

```ts
import "server-only";
import { readAiEnv } from "./env";
import { fakeProvider } from "./fake";
import { createGeminiProvider } from "./gemini";
import { metered } from "./metered";
import type { AiProvider } from "./types";
import { recordAiUsage } from "./usage";

let base: AiProvider | null = null;
let override: AiProvider | null = null;
let current: { from: AiProvider; provider: AiProvider } | null = null;

function baseProvider(): AiProvider {
  if (!base) {
    const env = readAiEnv(process.env);
    base = env.provider === "gemini" ? createGeminiProvider({ apiKey: env.apiKey, textModel: env.textModel }) : fakeProvider;
  }
  return base;
}

/** The provider chosen by AI_PROVIDER (spec §8), recording every call in ai_usage. Built on first use. */
export function getAi(): AiProvider {
  const from = override ?? baseProvider();
  if (current?.from !== from) current = { from, provider: metered(from, recordAiUsage) };
  return current.provider;
}

/** Db tests only: use `provider` in place of AI_PROVIDER's (null goes back). Its calls are still recorded. */
export function setAiProviderForTests(provider: AiProvider | null): void {
  override = provider;
}
```

Replace `src/shared/lib/env.ts` with:

```ts
import { z } from "zod";
import { readAiEnv } from "./ai/env";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  APP_URL: z.url(),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
  MAIL_FROM: z.string().min(1),
});

export type AppEnv = z.infer<typeof schema>;

/** Fail fast with every problem named, instead of one crash per missing variable at first use. */
export function validateEnv(env: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = schema.safeParse(env);
  const problems = parsed.success ? [] : parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  try {
    readAiEnv(env);
  } catch (err) {
    problems.push(err instanceof Error ? err.message : String(err));
  }
  if (!parsed.success || problems.length > 0) throw new Error(`Invalid environment: ${problems.join("; ")}`);
  return parsed.data;
}
```

- [ ] **Step 6: Run the unit tests**

Run: `npx vitest run src/shared/lib/ai src/shared/lib/env.test.ts`
Expected: PASS (5 new files, plus the new env case).

- [ ] **Step 7: Set the provider for tests and E2E, and document it**

- `vitest.setup.ts`: add a last line `process.env.AI_PROVIDER = "fake";`.
- `tests/db/env.ts`: after the `MAIL_FROM` line, add `process.env.AI_PROVIDER = "fake";`.
- `playwright.config.ts`: in `E2E_ENV`, after `MAIL_FROM`, add `AI_PROVIDER: "fake",`.

Append to `.env.example`:

```
# AI provider for search embeddings (and, from plan 1E, translation drafts): fake (development and tests, the default outside
# production) or gemini. After changing it, run `npm run index:rebuild` with the worker running.
AI_PROVIDER=fake
GEMINI_API_KEY=
# Default gemini-4-hydrogen
GEMINI_TEXT_MODEL=
```

The containers run with `NODE_ENV=production` (Dockerfile), and after this task `validateEnv` refuses to start there without `AI_PROVIDER`. In `docker-compose.yml`, in the `&app-env` block after `TRUSTED_PROXIES`, add:

```yaml
      AI_PROVIDER: ${AI_PROVIDER:?set AI_PROVIDER (gemini) in .env}
      GEMINI_API_KEY: ${GEMINI_API_KEY:-}
      GEMINI_TEXT_MODEL: ${GEMINI_TEXT_MODEL:-}
```

In `README.md`, in `## Running in containers`, after the `CONTAINER_SMTP_*` sentence, add:

```markdown
The containers run in production mode, so `.env` must set `AI_PROVIDER=gemini` and `GEMINI_API_KEY` (see "AI provider"); compose refuses to start without `AI_PROVIDER`.
```

In `README.md`, before `## Running in containers`, add:

```markdown
## AI provider

Search embeddings (and, from plan 1E, translation drafts) go through one provider, chosen by `AI_PROVIDER`:

- `fake`, the default outside production. It makes deterministic vectors from the text itself and uses no network. Development, tests and E2E use it.
- `gemini`. It uses Google's `gemini-embedding-001` (768 dimensions) and the text model in `GEMINI_TEXT_MODEL` (default `gemini-4-hydrogen`). It needs `GEMINI_API_KEY`.

Production refuses to start without `AI_PROVIDER`, and refuses `fake`. Every call is counted in the `ai_usage` table. Vectors from different providers cannot be compared, so after changing `AI_PROVIDER`, run `npm run index:rebuild` (see "Search index").
```

- [ ] **Step 8: Write the db test for usage rows**

`tests/db/ai-usage.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getAi } from "@/shared/lib/ai/provider";
import { prisma } from "@/shared/lib/infra/prisma";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE "ai_usage"`);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("AI usage (spec §8)", () => {
  it("writes one ai_usage row per call with the feature, the model and the tokens", async () => {
    await getAi().embed(["หนึ่ง", "สอง"], "document");
    await getAi().embed(["คำค้น"], "query");
    await getAi().generateText({ system: "s", prompt: "p" });
    const rows = await prisma.aiUsage.findMany({ orderBy: { feature: "asc" }, select: { feature: true, model: true, inputTokens: true, outputTokens: true } });
    expect(rows).toEqual([
      { feature: "EMBED_DOCUMENT", model: "fake-embedding", inputTokens: 0, outputTokens: 0 },
      { feature: "EMBED_QUERY", model: "fake-embedding", inputTokens: 0, outputTokens: 0 },
      { feature: "TRANSLATE", model: "fake-text", inputTokens: 2, outputTokens: 8 },
    ]);
  });
});
```

- [ ] **Step 9: Run the checks**

Run: `npm run check`
Expected: type-check, lint and all unit tests pass.

Run: `npm run test:db`
Expected: all db tests pass, `ai-usage.db.test.ts` +1.

- [ ] **Step 10: Commit**

```bash
git add package.json package-lock.json .env.example README.md docker-compose.yml vitest.setup.ts tests/db/env.ts tests/db/ai-usage.db.test.ts playwright.config.ts src/shared/lib/env.ts src/shared/lib/env.test.ts src/shared/lib/ai
git commit -m "feat(ai): one provider interface with Gemini and fake adapters, usage rows

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Chunker

**Files:**
- Create: `src/features/search/_internal/constants.ts`, `src/features/search/_internal/chunker.ts`
- Test: `src/features/search/_internal/chunker.test.ts`

**Interfaces:**
- Produces:
  - `constants.ts`: every constant of decisions 5, 9–14:
    - `MAX_CHUNK_CHARS`, `SEMANTIC_MIN_SIMILARITY`, `CANDIDATE_LIMIT`, `RRF_K`, `RESULT_LIMIT`, `LEXICAL_MIN_SIMILARITY`
    - `QUERY_EMBED_TIMEOUT_MS`, `QUERY_MIN_CHARS`, `QUERY_MAX_CHARS`, `SNIPPET_CHARS`
    - `KNOWLEDGE_DEFAULT_LIMIT`, `KNOWLEDGE_MAX_LIMIT`, `SEARCH_RATE_LIMIT`
    - `SWEEP_EVERY_MS`, `SWEEP_MIN_AGE_MS`, `INDEX_ATTEMPTS`
  - `chunker.ts`: `interface ChunkDraft { chunkIndex: number; chunkText: string; contentHash: string }`, `htmlParagraphs(html): string[]`, `contentHash(text): string`, `missingChunks(drafts, embeddedHashes: ReadonlySet<string>): ChunkDraft[]`, `chunkArticle({ categoryName: string | null; title: string; html: string }): ChunkDraft[]`

- [ ] **Step 1: Write the failing test**

`src/features/search/_internal/chunker.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { chunkArticle, contentHash, htmlParagraphs, missingChunks } from "./chunker";

const texts = (html: string, categoryName: string | null = "หมวด") => chunkArticle({ categoryName, title: "เรื่อง", html }).map((c) => c.chunkText);
const bodies = (html: string) => texts(html).map((text) => text.slice(text.indexOf("\n") + 1));
const length = (text: string) => Array.from(text).length;

describe("htmlParagraphs", () => {
  it("gives one line per block or line break, without tags, entities decoded and spaces collapsed", () => {
    expect(
      htmlParagraphs("<p>a <strong>b</strong></p><ul><li>one</li><li>two</li></ul><p>x<br>y</p><p>&lt;tag&gt; &amp; &nbsp;z&#3585;</p>"),
    ).toEqual(["a b", "one", "two", "x", "y", "<tag> & zก"]);
  });
});

describe("chunkArticle", () => {
  it("makes one chunk of content without headings, headed by the category and the title", () => {
    expect(chunkArticle({ categoryName: "การเงิน", title: "ค่าเทอม", html: "<p>จ่ายผ่านธนาคาร</p>" })).toEqual([
      { chunkIndex: 0, chunkText: "การเงิน › ค่าเทอม\nจ่ายผ่านธนาคาร", contentHash: contentHash("การเงิน › ค่าเทอม\nจ่ายผ่านธนาคาร") },
    ]);
  });

  it("leaves the category out of the header when the article has none", () => {
    expect(texts("<p>x</p>", null)).toEqual(["เรื่อง\nx"]);
  });

  it("splits at h2 and h3, names the heading, keeps the text before the first heading, and keeps h4 as text", () => {
    expect(texts("<p>นำ</p><h2>ขั้นที่ 1</h2><p>ก</p><h3>ย่อย</h3><p>ข</p><h4>รอง</h4><p>ค</p>")).toEqual([
      "หมวด › เรื่อง\nนำ",
      "หมวด › เรื่อง › ขั้นที่ 1\nก",
      "หมวด › เรื่อง › ย่อย\nข\nรอง\nค",
    ]);
  });

  it("drops a heading with nothing under it and numbers the chunks in order", () => {
    const chunks = chunkArticle({ categoryName: null, title: "t", html: "<h2>ว่าง</h2><h2>มี</h2><p>x</p><h2>อีก</h2><p>y</p>" });
    expect(chunks.map((c) => [c.chunkIndex, c.chunkText])).toEqual([
      [0, "t › มี\nx"],
      [1, "t › อีก\ny"],
    ]);
  });

  it("packs the paragraphs of a long section into bodies of at most 2,000 characters without breaking a paragraph", () => {
    const p = (letter: string) => letter.repeat(900);
    expect(bodies(`<p>${p("ก")}</p><p>${p("ข")}</p><p>${p("ค")}</p>`)).toEqual([`${p("ก")}\n${p("ข")}`, p("ค")]);
  });

  it("cuts one paragraph longer than 2,000 characters at a space", () => {
    const paragraph = "word ".repeat(1000).trim();
    const parts = bodies(`<p>${paragraph}</p>`);
    expect(parts.length).toBe(3);
    for (const part of parts) {
      expect(length(part)).toBeLessThanOrEqual(2000);
      expect(part).toBe(part.trim());
    }
    expect(parts.join(" ")).toBe(paragraph);
  });

  it("never cuts between a Thai letter and its vowel or tone mark", () => {
    const parts = bodies(`<p>x${"กี".repeat(1500)}</p>`);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(length(part)).toBeLessThanOrEqual(2000);
      expect(/^\p{M}/u.test(part)).toBe(false);
    }
    expect(parts.join("")).toBe(`x${"กี".repeat(1500)}`);
  });

  it("asks to embed only chunks whose hash has no embedding yet, each hash once (spec §11 hash comparison)", () => {
    const [a, b] = chunkArticle({ categoryName: null, title: "t", html: "<h2>a</h2><p>x</p><h2>b</h2><p>y</p>" });
    const twin = { ...a, chunkIndex: 2 };
    expect(missingChunks([a, b, twin], new Set([b.contentHash]))).toEqual([a]);
    expect(missingChunks([a, b], new Set([a.contentHash, b.contentHash]))).toEqual([]);
  });

  it("hashes each chunk text with SHA-256", () => {
    expect(contentHash("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const [chunk] = chunkArticle({ categoryName: null, title: "t", html: "<p>x</p>" });
    expect(chunk.contentHash).toBe(contentHash(chunk.chunkText));
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/features/search/_internal/chunker.test.ts`
Expected: FAIL. `./chunker` cannot be resolved.

- [ ] **Step 3: Write the constants and the chunker**

`src/features/search/_internal/constants.ts`:

```ts
/** Spec §8: the tuning numbers of indexing and search, in this one file. Plan 1D decisions 5, 9–14. */

/** Longest chunk body, in code points (spec §8 step 3). */
export const MAX_CHUNK_CHARS = 2000;
/** Lowest cosine similarity a chunk needs to count as a match by meaning (spec §8 step 3). */
export const SEMANTIC_MIN_SIMILARITY = 0.35;
/** How many chunks the meaning search and how many articles the word search keep before fusion. */
export const CANDIDATE_LIMIT = 30;
/** Reciprocal Rank Fusion constant: 1 / (RRF_K + rank). */
export const RRF_K = 60;
/** Articles returned by searchArticles. */
export const RESULT_LIMIT = 10;
/** Lowest pg_trgm word_similarity a title, excerpt or text needs to count as a match by words (plan decision 9). */
export const LEXICAL_MIN_SIMILARITY = 0.3;
/** How long a search waits for the query embedding (spec §8 step 3). */
export const QUERY_EMBED_TIMEOUT_MS = 3000;
export const QUERY_MIN_CHARS = 2;
export const QUERY_MAX_CHARS = 200;
/** Longest snippet shown under a result. */
export const SNIPPET_CHARS = 240;
export const KNOWLEDGE_DEFAULT_LIMIT = 5;
export const KNOWLEDGE_MAX_LIMIT = 20;
/** Searches per client IP per window (spec §8 public API). */
export const SEARCH_RATE_LIMIT = { limit: 30, windowSec: 60 } as const;
/** sweep-pending-index: how often, and how long a translation must have been PENDING (spec §7). */
export const SWEEP_EVERY_MS = 10 * 60_000;
export const SWEEP_MIN_AGE_MS = 5 * 60_000;
/** Attempts of one index-translation job (spec §7). */
export const INDEX_ATTEMPTS = 3;
```

`src/features/search/_internal/chunker.ts`:

```ts
import { createHash } from "node:crypto";
import { MAX_CHUNK_CHARS } from "./constants";

/**
 * Article HTML → chunks (spec §8 step 3), ported from SRC's chunkTiptapLesson to take sanitized HTML (spec §12).
 * Sections start at h1–h3; a body holds whole paragraphs up to MAX_CHUNK_CHARS; every chunk starts with a header line
 * "category › title › heading". The HTML was sanitized when it was saved, so regular expressions are enough here.
 */
export interface ChunkDraft {
  chunkIndex: number;
  chunkText: string;
  contentHash: string;
}

const HEADING = /<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1\s*>/gi;
const BLOCK_END = /<\/(?:p|li|h[1-6]|blockquote|pre|ul|ol|div)\s*>|<br\s*\/?>|<hr\b[^>]*>/gi;
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith("#")) {
      const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** The paragraphs of an HTML fragment: one per block element or line break, tags removed, entities decoded, spaces collapsed. */
export function htmlParagraphs(html: string): string[] {
  return decode(html.replace(BLOCK_END, "\n").replace(/<[^>]*>/g, ""))
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

const length = (text: string) => Array.from(text).length;
const isMark = (ch: string | undefined) => ch !== undefined && /\p{M}/u.test(ch);

/** A paragraph longer than the limit, cut at the last space past the middle of each window, else at the limit, never before a combining mark. */
function cut(paragraph: string): string[] {
  const chars = Array.from(paragraph);
  const pieces: string[] = [];
  let start = 0;
  while (chars.length - start > MAX_CHUNK_CHARS) {
    let end = start + MAX_CHUNK_CHARS;
    const space = chars.lastIndexOf(" ", end - 1);
    if (space > start + MAX_CHUNK_CHARS / 2) end = space;
    while (end > start + 1 && isMark(chars[end])) end--;
    pieces.push(chars.slice(start, end).join("").trim());
    start = end;
  }
  pieces.push(chars.slice(start).join("").trim());
  return pieces.filter(Boolean);
}

/** Paragraphs packed in order into bodies of at most MAX_CHUNK_CHARS. */
function pack(paragraphs: string[]): string[] {
  const bodies: string[] = [];
  let buffer = "";
  for (const paragraph of paragraphs.flatMap((p) => (length(p) > MAX_CHUNK_CHARS ? cut(p) : [p]))) {
    if (buffer && length(buffer) + 1 + length(paragraph) > MAX_CHUNK_CHARS) {
      bodies.push(buffer);
      buffer = "";
    }
    buffer = buffer ? `${buffer}\n${paragraph}` : paragraph;
  }
  if (buffer) bodies.push(buffer);
  return bodies;
}

/** The chunks that need an embedding (spec §8 step 4): those whose hash has none yet, each hash once. */
export function missingChunks(drafts: readonly ChunkDraft[], embeddedHashes: ReadonlySet<string>): ChunkDraft[] {
  const out = new Map<string, ChunkDraft>();
  for (const draft of drafts) if (!embeddedHashes.has(draft.contentHash) && !out.has(draft.contentHash)) out.set(draft.contentHash, draft);
  return [...out.values()];
}

/** SHA-256 of a chunk's text (spec §4 `contentHash`). */
export function contentHash(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function chunkArticle(input: { categoryName: string | null; title: string; html: string }): ChunkDraft[] {
  const sections: Array<{ heading: string | null; html: string }> = [];
  let last = 0;
  let heading: string | null = null;
  for (const match of input.html.matchAll(HEADING)) {
    sections.push({ heading, html: input.html.slice(last, match.index) });
    heading = htmlParagraphs(match[2]).join(" ") || null;
    last = match.index + match[0].length;
  }
  sections.push({ heading, html: input.html.slice(last) });

  const chunks: ChunkDraft[] = [];
  for (const section of sections) {
    const header = [input.categoryName, input.title, section.heading]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(" › ");
    for (const body of pack(htmlParagraphs(section.html))) {
      const chunkText = `${header}\n${body}`;
      chunks.push({ chunkIndex: chunks.length, chunkText, contentHash: contentHash(chunkText) });
    }
  }
  return chunks;
}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest run src/features/search/_internal/chunker.test.ts`
Expected: PASS (10 tests).

- [ ] **Step 5: Commit**

```bash
git add src/features/search/_internal/constants.ts src/features/search/_internal/chunker.ts src/features/search/_internal/chunker.test.ts
git commit -m "feat(search): chunk article HTML by heading and paragraph

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Index job, worker and sweep

**Files:**
- Create: `src/features/search/_internal/index.service.ts`, `src/features/search/_internal/index-queue.ts`, `src/features/search/server.ts`, `src/features/search/worker.ts`, `scripts/index-rebuild.ts`, `tests/db/search-helpers.ts`
- Modify: `worker.ts`, `package.json` (script `index:rebuild`), `README.md`
- Test: `tests/db/index.db.test.ts`

**Interfaces:**
- Consumes:
  - `chunkArticle`, `ChunkDraft`, constants (Task 2)
  - `getAi`, `setAiProviderForTests`, `toVectorLiteral`, `AiProvider`, `EMBEDDING_DIMENSIONS` (Task 1)
  - `defineQueue`, `defineSchedule` (`@/shared/lib/infra/queue/define-queue`)
  - `createArticle`, `createArticleInput` (`@/features/articles/server`)
- Produces:
  - `index.service.ts`: `type IndexOutcome = { status: "indexed"; chunks: number; embedded: number } | { status: "skipped" } | { status: "stale" }`, `indexTranslation(id): Promise<IndexOutcome>`, `markIndexFailed(id, err): Promise<void>`, `findPendingIds(before: Date): Promise<string[]>`
  - `index-queue.ts`: `indexQueue` (the `QueueHandle<{ translationId: string }>`), `runIndexJob(id)`, `enqueueIndexJobs(ids, options?: { shared?: boolean }): Promise<void>`, `startIndexWorker()`, `sweepPendingIndex(now?): Promise<number>`, `startIndexSweep()`, `rebuildIndex(): Promise<number>`
  - `server.ts`: `enqueueIndexJobs`
  - `worker.ts` (feature): `startIndexWorker`, `startIndexSweep`, `rebuildIndex`
  - `tests/db/search-helpers.ts`: `axis(n)`, `axisProvider(patterns)`, `staffUser()`, `category(slug, th, en?, isActive?)`, `article(userId, raw)`, `clearIndexQueue()`, `queuedTranslationIds()`

- [ ] **Step 1: Write the db test helpers**

`tests/db/search-helpers.ts`:

```ts
import { randomUUID } from "node:crypto";
import { createArticle, createArticleInput } from "@/features/articles/server";
import { indexQueue } from "@/features/search/_internal/index-queue";
import { EMBEDDING_DIMENSIONS, type AiProvider } from "@/shared/lib/ai/types";
import { prisma } from "@/shared/lib/infra/prisma";

/** A unit vector along axis `n`. */
export function axis(n: number): number[] {
  return Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => (i === n ? 1 : 0));
}

/**
 * A provider for db tests: a text that matches patterns[i] points along axis i (the first match wins), any other text
 * along the last axis. So texts about the same thing have similarity 1 and others 0. `state.embedded` collects every
 * embedded text; `state.failing` makes embed throw; `state.onEmbed` runs before an embed answers.
 */
export function axisProvider(patterns: RegExp[]) {
  const state = { embedded: [] as string[], failing: false, onEmbed: null as null | (() => Promise<void>) };
  const provider: AiProvider = {
    name: "axis-test",
    embeddingModel: "axis-test",
    textModel: "axis-test",
    async embed(texts) {
      if (state.onEmbed) await state.onEmbed();
      if (state.failing) throw new Error("embedding service is down");
      state.embedded.push(...texts);
      return texts.map((text) => {
        const i = patterns.findIndex((pattern) => pattern.test(text));
        return axis(i === -1 ? EMBEDDING_DIMENSIONS - 1 : i);
      });
    },
    async generateText() {
      throw new Error("not used in these tests");
    },
  };
  return { provider, state };
}

export async function staffUser(): Promise<string> {
  const user = await prisma.user.create({ data: { name: "Staff", email: `staff-${randomUUID()}@example.com`, role: "STAFF" } });
  return user.id;
}

export async function category(slug: string, th: string, en?: string, isActive = true): Promise<string> {
  const row = await prisma.category.create({
    data: { slug, isActive, translations: { create: [{ locale: "th", name: th }, ...(en ? [{ locale: "en" as const, name: en }] : [])] } },
  });
  return row.id;
}

/** Creates an article through the service (no index job is queued) and returns its id and its translations' ids. */
export async function article(userId: string, raw: Record<string, unknown>): Promise<{ id: string; th: string; en: string | null }> {
  const { article: saved } = await createArticle(userId, createArticleInput.parse(raw));
  const rows = await prisma.articleTranslation.findMany({ where: { articleId: saved.id }, select: { id: true, locale: true } });
  return { id: saved.id, th: rows.find((r) => r.locale === "th")!.id, en: rows.find((r) => r.locale === "en")?.id ?? null };
}

export async function clearIndexQueue(): Promise<void> {
  await indexQueue.queue()?.obliterate({ force: true });
}

/** The translation ids of the index jobs waiting in Redis, sorted. */
export async function queuedTranslationIds(): Promise<string[]> {
  const queue = indexQueue.queue();
  if (!queue) return [];
  const jobs = await queue.getJobs(["waiting", "delayed", "prioritized", "active"]);
  return jobs.map((job) => job.data.translationId).sort();
}
```

- [ ] **Step 2: Write the failing db test**

`tests/db/index.db.test.ts`:

```ts
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { updateArticle, updateArticleInput } from "@/features/articles/server";
import { indexTranslation, markIndexFailed } from "@/features/search/_internal/index.service";
import { enqueueIndexJobs, rebuildIndex, startIndexWorker, sweepPendingIndex } from "@/features/search/_internal/index-queue";
import { setAiProviderForTests } from "@/shared/lib/ai/provider";
import { prisma } from "@/shared/lib/infra/prisma";
import { runShutdownHooks } from "@/shared/lib/infra/shutdown";
import { resetContent } from "./content-helpers";
import { article, axisProvider, category, clearIndexQueue, queuedTranslationIds, staffUser } from "./search-helpers";

const { provider, state } = axisProvider([/รหัสผ่าน/]);
const CONTENT = "<h2>ลืมรหัสผ่าน</h2><p>กดลิงก์ลืมรหัสผ่านที่หน้าเข้าสู่ระบบ</p><h2>ติดต่อ</h2><p>โทร 02-000-0000</p>";
let userId: string;

beforeAll(async () => {
  setAiProviderForTests(provider);
  await clearIndexQueue();
});

beforeEach(async () => {
  await resetContent();
  state.embedded.length = 0;
  state.failing = false;
  state.onEmbed = null;
  userId = await staffUser();
});

afterAll(async () => {
  setAiProviderForTests(null);
  await clearIndexQueue();
  await runShutdownHooks(10_000);
  await prisma.$disconnect();
});

const chunks = (translationId: string) =>
  prisma.$queryRaw<Array<{ chunk_index: number; chunk_text: string }>>`
    SELECT chunk_index, chunk_text FROM article_chunks WHERE translation_id = ${translationId}::uuid ORDER BY chunk_index`;
const translation = (id: string) => prisma.articleTranslation.findUniqueOrThrow({ where: { id } });

async function publishedThai(content = CONTENT) {
  const categoryId = await category("account", "บัญชีผู้ใช้", "Accounts");
  return article(userId, { categoryId, th: { title: "การใช้บัญชี", content, status: "PUBLISHED" } });
}

describe("indexTranslation (spec §8)", () => {
  it("writes one chunk per section, headed by category, title and heading, and marks the translation READY", async () => {
    const { th } = await publishedThai();
    expect(await indexTranslation(th)).toEqual({ status: "indexed", chunks: 2, embedded: 2 });
    expect((await chunks(th)).map((c) => c.chunk_text)).toEqual([
      "บัญชีผู้ใช้ › การใช้บัญชี › ลืมรหัสผ่าน\nกดลิงก์ลืมรหัสผ่านที่หน้าเข้าสู่ระบบ",
      "บัญชีผู้ใช้ › การใช้บัญชี › ติดต่อ\nโทร 02-000-0000",
    ]);
    const row = await translation(th);
    expect(row.indexStatus).toBe("READY");
    expect(row.indexError).toBeNull();
    expect(row.indexedAt).toBeInstanceOf(Date);
  });

  it("names the category in the translation's own language", async () => {
    const categoryId = await category("account", "บัญชีผู้ใช้", "Accounts");
    const { en } = await article(userId, {
      categoryId,
      th: { title: "บัญชี", content: "<p>ไทย</p>", status: "PUBLISHED" },
      en: { title: "Account", content: "<p>English</p>", status: "PUBLISHED" },
    });
    await indexTranslation(en!);
    expect((await chunks(en!)).map((c) => c.chunk_text)).toEqual(["Accounts › Account\nEnglish"]);
  });

  it("embeds nothing again when nothing changed, and only the changed section when one did", async () => {
    const { id, th } = await publishedThai();
    await indexTranslation(th);
    // The admin form sends both languages on every save: the same content comes back PENDING.
    await updateArticle(userId, id, updateArticleInput.parse({ th: { title: "การใช้บัญชี", content: CONTENT } }));
    expect(await indexTranslation(th)).toEqual({ status: "indexed", chunks: 2, embedded: 0 });

    await updateArticle(userId, id, updateArticleInput.parse({ th: { title: "การใช้บัญชี", content: CONTENT.replace("02-000-0000", "02-111-1111") } }));
    state.embedded.length = 0;
    expect(await indexTranslation(th)).toEqual({ status: "indexed", chunks: 2, embedded: 1 });
    expect(state.embedded).toEqual(["บัญชีผู้ใช้ › การใช้บัญชี › ติดต่อ\nโทร 02-111-1111"]);
  });

  it("skips a draft and a translation that does not exist", async () => {
    const { th } = await article(userId, { th: { title: "ร่าง", content: "<p>x</p>" } });
    expect(await indexTranslation(th)).toEqual({ status: "skipped" });
    expect(await chunks(th)).toEqual([]);
    expect(await indexTranslation(randomUUID())).toEqual({ status: "skipped" });
  });

  it("writes nothing when the translation changed while its chunks were embedded, and indexes it on the next run", async () => {
    const { id, th } = await publishedThai();
    state.onEmbed = async () => {
      state.onEmbed = null;
      await updateArticle(userId, id, updateArticleInput.parse({ th: { title: "ชื่อใหม่", content: CONTENT } }));
    };
    expect(await indexTranslation(th)).toEqual({ status: "stale" });
    expect(await chunks(th)).toEqual([]);
    expect((await translation(th)).indexStatus).toBe("PENDING");
    expect(await indexTranslation(th)).toMatchObject({ status: "indexed" });
    expect((await chunks(th))[0].chunk_text.startsWith("บัญชีผู้ใช้ › ชื่อใหม่")).toBe(true);
  });

  it("marks a PENDING translation FAILED with the error and keeps its old chunks", async () => {
    const { id, th } = await publishedThai();
    await indexTranslation(th);
    await updateArticle(userId, id, updateArticleInput.parse({ th: { title: "การใช้บัญชี", content: `${CONTENT}<p>เพิ่ม</p>` } }));
    state.failing = true;
    await expect(indexTranslation(th)).rejects.toThrow("embedding service is down");
    await markIndexFailed(th, new Error("embedding service is down"));
    const row = await translation(th);
    expect(row.indexStatus).toBe("FAILED");
    expect(row.indexError).toBe("embedding service is down");
    expect(await chunks(th)).toHaveLength(2);
  });

  it("does not mark a READY translation FAILED", async () => {
    const { th } = await publishedThai();
    await indexTranslation(th);
    await markIndexFailed(th, new Error("late failure"));
    expect((await translation(th)).indexStatus).toBe("READY");
  });
});

describe("the index queue (spec §7)", () => {
  it("the sweep queues each translation PUBLISHED and PENDING for over five minutes, once", async () => {
    await clearIndexQueue();
    const old = await publishedThai();
    await article(userId, { th: { title: "ใหม่", content: "<p>y</p>", status: "PUBLISHED" } });
    await prisma.$executeRaw`UPDATE article_translations SET updated_at = now() - interval '6 minutes' WHERE id = ${old.th}::uuid`;
    expect(await sweepPendingIndex()).toBe(1);
    expect(await sweepPendingIndex()).toBe(0);
    expect(await queuedTranslationIds()).toEqual([old.th]);
    await clearIndexQueue();
  });

  it("rebuildIndex deletes every chunk, sets every published translation PENDING and queues it", async () => {
    await clearIndexQueue();
    const { th } = await publishedThai();
    await indexTranslation(th);
    const draft = await article(userId, { th: { title: "ร่าง", content: "<p>x</p>" } });
    expect(await rebuildIndex()).toBe(1);
    expect(await chunks(th)).toEqual([]);
    expect((await translation(th)).indexStatus).toBe("PENDING");
    expect((await translation(draft.th)).indexStatus).toBe("NONE");
    expect(await queuedTranslationIds()).toEqual([th]);
    // updated_at stayed old, so the sweep sees it as overdue, but finds its job already waiting
    await prisma.$executeRaw`UPDATE article_translations SET updated_at = now() - interval '6 minutes' WHERE id = ${th}::uuid`;
    expect(await sweepPendingIndex()).toBe(0);
    expect(await queuedTranslationIds()).toEqual([th]);
    await clearIndexQueue();
  });

  it("the worker indexes a queued translation", async () => {
    startIndexWorker();
    const { th } = await publishedThai();
    await enqueueIndexJobs([th]);
    await vi.waitFor(async () => expect((await translation(th)).indexStatus).toBe("READY"), { timeout: 15_000, interval: 200 });
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npm run test:db`
Expected: FAIL. `index.db.test.ts` cannot resolve `@/features/search/_internal/index-queue`.

- [ ] **Step 4: Write the index service**

`src/features/search/_internal/index.service.ts`:

```ts
import "server-only";
import type { Prisma } from "@/generated/prisma";
import { getAi } from "@/shared/lib/ai/provider";
import { toVectorLiteral } from "@/shared/lib/ai/vector";
import { prisma } from "@/shared/lib/infra/prisma";
import { chunkArticle, missingChunks, type ChunkDraft } from "./chunker";

export type IndexOutcome = { status: "indexed"; chunks: number; embedded: number } | { status: "skipped" } | { status: "stale" };

type Db = Prisma.TransactionClient | typeof prisma;

interface Source {
  articleId: string;
  locale: "th" | "en";
  status: "DRAFT" | "PUBLISHED";
  title: string;
  content: string;
  categoryName: string | null;
}

async function loadSource(db: Db, id: string): Promise<Source | null> {
  const row = await db.articleTranslation.findUnique({
    where: { id },
    select: {
      articleId: true,
      locale: true,
      status: true,
      title: true,
      content: true,
      article: { select: { category: { select: { translations: { select: { locale: true, name: true } } } } } },
    },
  });
  if (!row) return null;
  const names = row.article.category?.translations ?? [];
  const name = names.find((n) => n.locale === row.locale) ?? names.find((n) => n.locale === "th");
  return { articleId: row.articleId, locale: row.locale, status: row.status, title: row.title, content: row.content, categoryName: name?.name ?? null };
}

const chunksOf = (source: Source): ChunkDraft[] => chunkArticle({ categoryName: source.categoryName, title: source.title, html: source.content });
const sameChunks = (a: ChunkDraft[], b: ChunkDraft[]) => a.length === b.length && a.every((chunk, i) => chunk.contentHash === b[i].contentHash);

/**
 * Index one translation (spec §8 steps 3–5). Embeddings of chunks whose text did not change are reused (by contentHash),
 * so a save that changed nothing embeds nothing. The write happens in one transaction holding the translation's row
 * lock (saves update that row, so they wait for it), after chunking the row again: when it changed meanwhile the job
 * writes nothing ("stale") and the newer job, or the sweep, indexes it. Index columns are written with raw SQL so `updated_at` keeps meaning "last edited by a person".
 */
export async function indexTranslation(translationId: string): Promise<IndexOutcome> {
  const source = await loadSource(prisma, translationId);
  if (!source || source.status !== "PUBLISHED") return { status: "skipped" };
  const drafts = chunksOf(source);

  const existing = await prisma.$queryRaw<Array<{ content_hash: string; embedding: string }>>`
    SELECT content_hash, embedding::text AS embedding FROM article_chunks WHERE translation_id = ${translationId}::uuid`;
  const vectors = new Map(existing.map((row) => [row.content_hash, row.embedding]));
  const missing = missingChunks(drafts, new Set(vectors.keys()));
  if (missing.length > 0) {
    const embedded = await getAi().embed(missing.map((d) => d.chunkText), "document");
    missing.forEach((d, i) => vectors.set(d.contentHash, toVectorLiteral(embedded[i])));
  }

  return prisma.$transaction(
    async (tx): Promise<IndexOutcome> => {
      await tx.$queryRaw`SELECT id FROM article_translations WHERE id = ${translationId}::uuid FOR UPDATE`;
      const current = await loadSource(tx, translationId);
      if (!current || current.status !== "PUBLISHED") return { status: "skipped" };
      if (!sameChunks(chunksOf(current), drafts)) return { status: "stale" };

      await tx.$executeRaw`DELETE FROM article_chunks WHERE translation_id = ${translationId}::uuid`;
      for (const d of drafts) {
        await tx.$executeRaw`
          INSERT INTO article_chunks (id, translation_id, article_id, locale, chunk_index, chunk_text, content_hash, embedding, created_at, updated_at)
          VALUES (gen_random_uuid(), ${translationId}::uuid, ${current.articleId}::uuid, ${current.locale}::"Locale", ${d.chunkIndex},
                  ${d.chunkText}, ${d.contentHash}, ${vectors.get(d.contentHash)!}::vector, now(), now())`;
      }
      await tx.$executeRaw`
        UPDATE article_translations SET index_status = 'READY', index_error = NULL, indexed_at = now() WHERE id = ${translationId}::uuid`;
      return { status: "indexed", chunks: drafts.length, embedded: missing.length };
    },
    { timeout: 30_000 },
  );
}

/** After the last attempt (spec §8 step 6): FAILED with the error; the old chunks stay. Only a translation still waiting is touched. */
export async function markIndexFailed(translationId: string, error: unknown): Promise<void> {
  const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
  await prisma.$executeRaw`
    UPDATE article_translations SET index_status = 'FAILED', index_error = ${message}
    WHERE id = ${translationId}::uuid AND status = 'PUBLISHED' AND index_status = 'PENDING'`;
}

/** Published translations that have waited for the index since before `before` (spec §7 sweep-pending-index). */
export async function findPendingIds(before: Date): Promise<string[]> {
  const rows = await prisma.articleTranslation.findMany({
    where: { status: "PUBLISHED", indexStatus: "PENDING", updatedAt: { lt: before } },
    select: { id: true },
    orderBy: { updatedAt: "asc" },
    take: 500,
  });
  return rows.map((row) => row.id);
}
```

- [ ] **Step 5: Write the queue, the sweep and the entries**

`src/features/search/_internal/index-queue.ts`:

```ts
import "server-only";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { defineQueue, defineSchedule } from "@/shared/lib/infra/queue/define-queue";
import { INDEX_ATTEMPTS, SWEEP_EVERY_MS, SWEEP_MIN_AGE_MS } from "./constants";
import { findPendingIds, indexTranslation, markIndexFailed, type IndexOutcome } from "./index.service";

type IndexJob = { translationId: string };

const errMsg = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** spec §7 `index-translation`. Exported for the db tests. */
export const indexQueue = defineQueue<IndexJob>({
  name: "index-translation",
  defaultJobOptions: { attempts: INDEX_ATTEMPTS, backoff: { type: "exponential", delay: 10_000 }, removeOnComplete: 200, removeOnFail: 500 },
  inlineGlobalKey: "__ufaqIndexInline",
});

export async function runIndexJob(translationId: string): Promise<IndexOutcome> {
  const outcome = await indexTranslation(translationId);
  logger.info("index-translation done", { component: "search", translationId, ...outcome });
  return outcome;
}

function failed(translationId: string, err: unknown): void {
  logger.error("index-translation failed", { component: "search", translationId, err: errMsg(err) });
  void markIndexFailed(translationId, err).catch((e: unknown) =>
    logger.error("index-translation: could not mark FAILED", { component: "search", translationId, err: errMsg(e) }),
  );
}

function enqueueOne(translationId: string, jobId?: string) {
  return indexQueue.enqueue(
    { translationId },
    {
      jobName: "index-translation",
      ...(jobId ? { jobId, skipIfBusy: true } : {}),
      inline: { key: `index-${translationId}`, run: () => runIndexJob(translationId), onError: (err) => failed(translationId, err) },
    },
  );
}

/**
 * Queue the index of each translation, after its save has committed (spec §8 step 2). Never throws: on the first failure
 * (Redis down) it stops and logs, and the rest stay PENDING for the sweep. Save jobs carry no job id, so a save made while
 * a job runs still gets its own. `shared: true` (re-index, rebuild) uses the sweep's job id instead, so the sweep does not
 * queue the same translation a second time (plan decision 5).
 */
export async function enqueueIndexJobs(ids: readonly string[], options: { shared?: boolean } = {}): Promise<void> {
  for (const translationId of ids) {
    try {
      await enqueueOne(translationId, options.shared ? `sweep-${translationId}` : undefined);
    } catch (err) {
      logger.warn("index-translation not queued; the sweep will queue it", { component: "search", left: ids.length, err: errMsg(err) });
      return;
    }
  }
}

export function startIndexWorker(): void {
  indexQueue.startWorker({
    shutdownName: "index-worker",
    options: { concurrency: 2 },
    process: (job) => runIndexJob(job.data.translationId),
    onFailed: (job, err) => {
      if (!job) return;
      if (job.attemptsMade >= (job.opts.attempts ?? 1)) failed(job.data.translationId, err);
      else logger.warn("index-translation attempt failed", { component: "search", translationId: job.data.translationId, attempt: job.attemptsMade, err: err.message });
    },
    logs: { noRedis: ["index worker not started: REDIS_URL is not set"], started: ["index worker started"] },
  });
}

/** spec §7 `sweep-pending-index`: queue what has waited over five minutes. One job per translation (`sweep-<id>`). */
export async function sweepPendingIndex(now = new Date()): Promise<number> {
  let queued = 0;
  for (const id of await findPendingIds(new Date(now.getTime() - SWEEP_MIN_AGE_MS))) {
    const outcome = await enqueueOne(id, `sweep-${id}`);
    if (outcome.status !== "busy") queued++;
  }
  return queued;
}

const sweep = defineSchedule({
  name: "sweep-pending-index",
  everyMs: SWEEP_EVERY_MS,
  tickJobId: "sweep-pending-index",
  keep: 10,
  shutdownName: "index-sweep",
  component: "search",
  label: "sweep-pending-index",
  run: () => sweepPendingIndex(),
});

/** The 10-minute sweep, plus one run now: what waited while the worker was down (or since plan 1C) is queued at start. */
export function startIndexSweep(): void {
  sweep.start();
  void sweepPendingIndex().catch((err: unknown) => logger.error("sweep-pending-index failed", { component: "search", err: errMsg(err) }));
}

/** `npm run index:rebuild` (plan decision 7): drop every chunk, mark every published translation PENDING, queue them all. */
export async function rebuildIndex(): Promise<number> {
  const ids = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`DELETE FROM article_chunks`;
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE article_translations SET index_status = 'PENDING', index_error = NULL, indexed_at = NULL
      WHERE status = 'PUBLISHED' RETURNING id`;
    return rows.map((row) => row.id);
  });
  await enqueueIndexJobs(ids, { shared: true });
  return ids.length;
}
```

`src/features/search/server.ts`:

```ts
import "server-only";

/** The server-only face of the search feature. Other code imports from here, never from _internal. */
export { enqueueIndexJobs } from "./_internal/index-queue";
```

`src/features/search/worker.ts`:

```ts
import "server-only";

/**
 * What worker.ts and scripts start for search: a small public module of its own, so the worker process never loads the
 * Portal components (next/link) that server.ts carries.
 */
export { rebuildIndex, startIndexSweep, startIndexWorker } from "./_internal/index-queue";
```

In the root `worker.ts`, replace

```ts
  const { startMagicLinkWorker } = await import("@/features/auth/server");

  startEmailWorker();
  startMagicLinkWorker();
```

with

```ts
  const { startMagicLinkWorker } = await import("@/features/auth/server");
  const { startIndexSweep, startIndexWorker } = await import("@/features/search/worker");

  startEmailWorker();
  startMagicLinkWorker();
  startIndexWorker();
  startIndexSweep();
```

`scripts/index-rebuild.ts`:

```ts
/**
 * `npm run index:rebuild` — after changing AI_PROVIDER (plan 1D decision 7): delete every chunk, set every published
 * translation PENDING and queue it. The worker (`npm run worker`) does the indexing. Without Redis the jobs would run
 * in this process and be cut off by the exit below; they stay PENDING and the worker's sweep picks them up.
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

async function main() {
  const { validateEnv } = await import("@/shared/lib/env");
  validateEnv();
  const { rebuildIndex } = await import("@/features/search/worker");
  const count = await rebuildIndex();
  console.log(`queued ${count} published translations for the search index`);
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error("index:rebuild failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
```

In `package.json` `scripts`, after `"admin:create"`, add:

```json
    "index:rebuild": "tsx --conditions=react-server scripts/index-rebuild.ts",
```

In `README.md`, after the "AI provider" section, add:

```markdown
## Search index

Publishing a translation, editing a published one, moving an article to another category, or renaming or deleting a category marks the affected translations `PENDING` and queues `index-translation` jobs. The worker (`npm run worker`) runs them:

1. It splits the text at `h2`/`h3` into chunks of at most 2,000 characters.
2. It embeds only the chunks whose text changed.
3. It sets the translation `READY`.

A job that still fails after its 3 attempts sets the translation `FAILED`; its old chunks stay searchable. Every 10 minutes, and when the worker starts, `sweep-pending-index` queues anything that has stayed `PENDING` for over 5 minutes, for example after Redis was down. Staff can re-index one article from the article list.

`npm run index:rebuild` deletes every chunk and queues every published translation again. Run it after changing `AI_PROVIDER`.
```

- [ ] **Step 6: Run the db tests**

Run: `npm run test:db`
Expected: PASS, `index.db.test.ts` +10.

- [ ] **Step 7: Check the worker boots**

Run `npm run check`. Expected: PASS.

Then, with `npm run services:local` up, run `npm run worker` in a terminal. Within a few seconds the output must include `index worker started` and `worker ready`. Stop it with Ctrl-C. Expected: `worker stopped` with exit code 0.

- [ ] **Step 8: Commit**

```bash
git add src/features/search worker.ts scripts/index-rebuild.ts package.json README.md tests/db/search-helpers.ts tests/db/index.db.test.ts
git commit -m "feat(search): index-translation jobs, the pending sweep and index:rebuild

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Queue index jobs from saves; index state and re-index in admin

**Files:**
- Modify:
  - `src/features/articles/_internal/types.ts`, `validation.ts`, `validation.test.ts`, `article.service.ts`, `category.service.ts`
  - `src/features/articles/server.ts`, `index.ts`, `components/admin/api.ts`
  - `src/app/api/v1/admin/articles/route.ts`, `src/app/api/v1/admin/articles/[id]/route.ts`, `src/app/api/v1/admin/categories/[id]/route.ts`
  - `src/app/admin/articles/page.tsx`, `src/shared/lib/i18n/messages/content.ts`
- Create: `src/features/articles/components/admin/index-chip.tsx`, `reindex-button.tsx`, `src/app/api/v1/admin/articles/[id]/reindex/route.ts`
- Test: `tests/db/index-wiring.db.test.ts`

**Interfaces:**
- Consumes: `enqueueIndexJobs(ids, options?)` from `@/features/search/server` (Task 3); `clearIndexQueue`, `queuedTranslationIds`, `category`, `article`, `staffUser` from `tests/db/search-helpers.ts`.
- Produces:
  - `type IndexStatus = "NONE" | "PENDING" | "READY" | "FAILED"`, exported from `@/features/articles` and its server.
  - `AdminArticleRow.th` / `.en` gain `indexStatus: IndexStatus`.
  - `articleListQuery` gains `indexStatus`.
  - `requestReindex(id): Promise<string[]>`.
  - `updateCategory(...)` now returns `Promise<{ category: AdminCategory; toIndex: string[] }>`; `deleteCategory(id)` returns `Promise<{ toIndex: string[] }>`.
  - `IndexChip({ status, label, testId? })` and `ReindexButton({ articleId, title, disabled? })` come from `@/features/articles`.
  - Admin row test ids: `index-<articleId>-th` and `index-<articleId>-en`. Task 7's E2E relies on them.

- [ ] **Step 1: Write the failing tests**

Append to `src/features/articles/_internal/validation.test.ts`. Add `articleListQuery` to its import from `./validation` if it is not imported already.

```ts
describe("articleListQuery indexStatus", () => {
  it("accepts the four index states and nothing else", () => {
    expect(articleListQuery.parse({ indexStatus: "FAILED" }).indexStatus).toBe("FAILED");
    expect(articleListQuery.safeParse({ indexStatus: "DONE" }).success).toBe(false);
  });
});
```

`tests/db/index-wiring.db.test.ts`:

```ts
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { POST as createRoute } from "@/app/api/v1/admin/articles/route";
import { PATCH as patchRoute } from "@/app/api/v1/admin/articles/[id]/route";
import { POST as reindexRoute } from "@/app/api/v1/admin/articles/[id]/reindex/route";
import { DELETE as deleteCategoryRoute, PATCH as patchCategoryRoute } from "@/app/api/v1/admin/categories/[id]/route";
import { articleListQuery, listArticles } from "@/features/articles/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";
import { article, category, clearIndexQueue, queuedTranslationIds, staffUser } from "./search-helpers";

const PATH = "/api/v1/admin/articles";

beforeEach(async () => {
  await resetContent();
  await clearIndexQueue();
});

afterAll(async () => {
  await clearIndexQueue();
  await prisma.$disconnect();
});

const translationId = async (articleId: string, locale: "th" | "en") =>
  (await prisma.articleTranslation.findUniqueOrThrow({ where: { articleId_locale: { articleId, locale } } })).id;
const reindex = (cookie: string | undefined, id: string, origin?: string | null) =>
  reindexRoute(apiRequest("POST", `${PATH}/${id}/reindex`, { cookie, origin }), ctx({ id }));

describe("queueing the index after a save (spec §8 step 2)", () => {
  it("queues what a create or an edit published, and nothing for other edits", async () => {
    const { cookie } = await signedIn("STAFF");
    const created = await createRoute(apiRequest("POST", PATH, { cookie, body: { th: { title: "ก", content: "<p>ก</p>", status: "PUBLISHED" } } }));
    const { data } = (await created.json()) as { data: { id: string } };
    expect(await queuedTranslationIds()).toEqual([await translationId(data.id, "th")]);

    await clearIndexQueue();
    await patchRoute(apiRequest("PATCH", `${PATH}/${data.id}`, { cookie, body: { sortOrder: 3 } }), ctx({ id: data.id }));
    expect(await queuedTranslationIds()).toEqual([]);

    await patchRoute(
      apiRequest("PATCH", `${PATH}/${data.id}`, { cookie, body: { en: { title: "E", content: "<p>e</p>", status: "PUBLISHED" } } }),
      ctx({ id: data.id }),
    );
    expect(await queuedTranslationIds()).toEqual([await translationId(data.id, "en")]);
  });

  it("queues the published translations of a renamed or deleted category", async () => {
    const { cookie } = await signedIn("STAFF");
    const categoryId = await category("money", "การเงิน");
    const { th } = await article(await staffUser(), { categoryId, th: { title: "ค่าเทอม", content: "<p>x</p>", status: "PUBLISHED" } });

    const renamed = await patchCategoryRoute(
      apiRequest("PATCH", `/api/v1/admin/categories/${categoryId}`, { cookie, body: { th: { name: "การเงินและทุน" } } }),
      ctx({ id: categoryId }),
    );
    expect(renamed.status).toBe(200);
    expect(((await renamed.json()) as { data: { th: { name: string } } }).data.th.name).toBe("การเงินและทุน");
    expect(await queuedTranslationIds()).toEqual([th]);

    await clearIndexQueue();
    const deleted = await deleteCategoryRoute(apiRequest("DELETE", `/api/v1/admin/categories/${categoryId}`, { cookie }), ctx({ id: categoryId }));
    expect(deleted.status).toBe(200);
    expect(await queuedTranslationIds()).toEqual([th]);
  });
});

describe("POST /api/v1/admin/articles/[id]/reindex", () => {
  it("sets the published translations PENDING and queues them", async () => {
    const { cookie } = await signedIn("STAFF");
    const { id, th } = await article(await staffUser(), { th: { title: "ก", content: "<p>ก</p>", status: "PUBLISHED" } });
    await prisma.$executeRaw`UPDATE article_translations SET index_status = 'FAILED', index_error = 'x' WHERE id = ${th}::uuid`;

    const res = await reindex(cookie, id);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { queued: 1 } });
    const row = await prisma.articleTranslation.findUniqueOrThrow({ where: { id: th } });
    expect(row.indexStatus).toBe("PENDING");
    expect(row.indexError).toBeNull();
    expect(await queuedTranslationIds()).toEqual([th]);
  });

  it("answers 422 NOTHING_TO_INDEX for a draft, 404 for an unknown article, 403 to another origin and to a USER", async () => {
    const staff = await signedIn("STAFF");
    const { id } = await article(await staffUser(), { th: { title: "ร่าง", content: "<p>x</p>" } });
    const draft = await reindex(staff.cookie, id);
    expect(draft.status).toBe(422);
    expect(((await draft.json()) as { error: { code: string } }).error.code).toBe("NOTHING_TO_INDEX");
    expect((await reindex(staff.cookie, randomUUID())).status).toBe(404);
    expect((await reindex(staff.cookie, id, "https://evil.example")).status).toBe(403);
    const user = await signedIn("USER");
    expect((await reindex(user.cookie, id)).status).toBe(403);
  });
});

describe("the admin list shows and filters the index state (spec §9)", () => {
  it("gives each language its index state and filters by it", async () => {
    const userId = await staffUser();
    const published = await article(userId, { th: { title: "เผยแพร่", content: "<p>x</p>", status: "PUBLISHED" } });
    const draft = await article(userId, { th: { title: "ร่าง", content: "<p>x</p>" } });
    await prisma.$executeRaw`UPDATE article_translations SET index_status = 'READY' WHERE id = ${published.th}::uuid`;

    const ready = await listArticles(articleListQuery.parse({ indexStatus: "READY" }));
    expect(ready.data.map((row) => row.id)).toEqual([published.id]);
    expect(ready.data[0].th).toEqual({ title: "เผยแพร่", status: "PUBLISHED", indexStatus: "READY" });
    expect((await listArticles(articleListQuery.parse({ indexStatus: "NONE" }))).data.map((row) => row.id)).toEqual([draft.id]);
    expect((await listArticles(articleListQuery.parse({ status: "PUBLISHED", indexStatus: "NONE" }))).data).toEqual([]);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/features/articles/_internal/validation.test.ts`
Expected: FAIL on `indexStatus`.

Run: `npm run test:db`
Expected: `index-wiring.db.test.ts` FAILS. The reindex route is missing.

- [ ] **Step 3: Types, validation and the services**

In `src/features/articles/_internal/types.ts`, after `ArticleStatus`, add:

```ts
export type IndexStatus = "NONE" | "PENDING" | "READY" | "FAILED";
```

In the same file, change the two language fields of `AdminArticleRow` to:

```ts
  th: { title: string; status: ArticleStatus; indexStatus: IndexStatus };
  en: { title: string; status: ArticleStatus; indexStatus: IndexStatus } | null;
```

In `src/features/articles/_internal/validation.ts`, after `const type = …`, add `const indexStatus = z.enum(["NONE", "PENDING", "READY", "FAILED"]);`. In `articleListQuery`, after `status: status.optional(),`, add `indexStatus: indexStatus.optional(),`.

In `src/features/articles/_internal/article.service.ts`:

1. In `listArticles`, replace the `where` with:

```ts
  // status and indexStatus each match an article with a translation in that state; AND keeps both conditions.
  const translationFilters: Prisma.ArticleWhereInput[] = [
    ...(query.status ? [{ translations: { some: { status: query.status } } }] : []),
    ...(query.indexStatus ? [{ translations: { some: { indexStatus: query.indexStatus } } }] : []),
  ];
  const where: Prisma.ArticleWhereInput = {
    ...(query.type ? { type: query.type } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId === "none" ? null : query.categoryId } : {}),
    ...(translationFilters.length > 0 ? { AND: translationFilters } : {}),
  };
```

2. In the `findMany` include of `listArticles`, change `translations: { select: { locale: true, title: true, status: true } }` to `translations: { select: { locale: true, title: true, status: true, indexStatus: true } }`.

3. In the row mapping, change the two language lines to:

```ts
      th: { title: th?.title ?? "", status: th?.status ?? "DRAFT", indexStatus: th?.indexStatus ?? "NONE" },
      en: en ? { title: en.title, status: en.status, indexStatus: en.indexStatus } : null,
```

4. After `deleteArticle`, add:

```ts
/**
 * "ทำดัชนีใหม่" (spec §8): every published translation of the article waits for the index again. Raw SQL, so
 * `updated_at` keeps meaning "last edited by a person". Returns the ids to queue.
 */
export async function requestReindex(id: string): Promise<string[]> {
  if (!z.uuid().safeParse(id).success) throw errors.notFound("ไม่พบบทความ");
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    UPDATE article_translations SET index_status = 'PENDING', index_error = NULL
    WHERE article_id = ${id}::uuid AND status = 'PUBLISHED' RETURNING id`;
  if (rows.length > 0) return rows.map((row) => row.id);
  const exists = await prisma.article.findUnique({ where: { id }, select: { id: true } });
  if (!exists) throw errors.notFound("ไม่พบบทความ");
  throw new AppError("NOTHING_TO_INDEX", "บทความนี้ยังไม่มีฉบับที่เผยแพร่", 422);
}
```

In `src/features/articles/_internal/category.service.ts`:

1. Replace `queueReindex` with:

```ts
/**
 * Every chunk of an article starts with its category's name (spec §8 step 3). When that name changes or goes away, the
 * published translations of the category's articles wait for the index again. Returns their ids for the route to queue.
 */
async function queueReindex(tx: Prisma.TransactionClient, categoryId: string): Promise<string[]> {
  const rows = await tx.articleTranslation.findMany({ where: { status: "PUBLISHED", article: { categoryId } }, select: { id: true } });
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  await tx.articleTranslation.updateMany({ where: { id: { in: ids } }, data: { indexStatus: "PENDING", indexError: null } });
  return ids;
}
```

2. In `updateCategory`: change the return type to `Promise<{ category: AdminCategory; toIndex: string[] }>`. Inside the transaction:
   - replace `if (renamed) await queueReindex(tx, id);` with `const toIndex = renamed ? await queueReindex(tx, id) : [];`;
   - make the transaction return `{ row: await tx.category.update({ …same arguments… }), toIndex }`.

   Then replace `return toAdminCategory(row);` with:

```ts
    return { category: toAdminCategory(result.row), toIndex: result.toIndex };
```

   For that line to work, name the transaction's result `result` (`const result = await prisma.$transaction(…)`).

3. Replace `deleteCategory` with:

```ts
export async function deleteCategory(id: string): Promise<{ toIndex: string[] }> {
  await findExisting(id);
  const toIndex = await prisma.$transaction(async (tx) => {
    const ids = await queueReindex(tx, id);
    await tx.category.delete({ where: { id } });
    return ids;
  });
  return { toIndex };
}
```

In `src/features/articles/server.ts`:
- add `requestReindex,` to the `article.service` export list;
- add `type IndexStatus` beside the other type exports by adding this line: `export type { IndexStatus } from "./_internal/types";`.

In `src/features/articles/index.ts`:
- add `IndexStatus,` to the type export list;
- add:

```ts
export { IndexChip } from "./components/admin/index-chip";
export { ReindexButton } from "./components/admin/reindex-button";
```

In `src/features/articles/components/admin/api.ts`, add `NOTHING_TO_INDEX: "content.error.nothingToIndex",` to `ERROR_KEYS`.

- [ ] **Step 4: Routes**

`src/app/api/v1/admin/articles/route.ts`:
- add `import { enqueueIndexJobs } from "@/features/search/server";`;
- in `POST`, replace the comment line and `const { article } = await createArticle(user.id, input);` with:

```ts
    const { article, toIndex } = await createArticle(user.id, input);
    await enqueueIndexJobs(toIndex);
```

`src/app/api/v1/admin/articles/[id]/route.ts`: add the same import. In `PATCH`, replace the comment line and `const { article } = await updateArticle(user.id, id, input);` with:

```ts
    const { article, toIndex } = await updateArticle(user.id, id, input);
    await enqueueIndexJobs(toIndex);
```

`src/app/api/v1/admin/categories/[id]/route.ts`: add `import { enqueueIndexJobs } from "@/features/search/server";`.
- In `PATCH`, replace `return ok(await updateCategory(id, input));` with:

```ts
    const { category, toIndex } = await updateCategory(id, input);
    await enqueueIndexJobs(toIndex);
    return ok(category);
```

- In `DELETE`, replace `await deleteCategory(id);` with:

```ts
    const { toIndex } = await deleteCategory(id);
    await enqueueIndexJobs(toIndex);
```

`src/app/api/v1/admin/articles/[id]/reindex/route.ts`:

```ts
import { requestReindex } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { enqueueIndexJobs } from "@/features/search/server";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

/** Spec §8 "ทำดัชนีใหม่": queue the article's published translations. No body. */
export async function POST(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    const toIndex = await requestReindex(id);
    await enqueueIndexJobs(toIndex, { shared: true });
    return ok({ queued: toIndex.length });
  } catch (error) {
    return handleApiError(error);
  }
}
```

- [ ] **Step 5: Admin components, messages and the table**

`src/features/articles/components/admin/index-chip.tsx`:

```tsx
import type { IndexStatus } from "../../_internal/types";

const TONE: Record<IndexStatus, string> = { NONE: "off", PENDING: "warn", READY: "ok", FAILED: "bad" };

/** Liyon's status chip for the search index of one language. The label comes from the caller's language. */
export function IndexChip({ status, label, testId }: { status: IndexStatus; label: string; testId?: string }) {
  return (
    <span className={`st ${TONE[status]}`} data-testid={testId}>
      {label}
    </span>
  );
}
```

`src/features/articles/components/admin/reindex-button.tsx`:

```tsx
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FOCUS_RING } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";
import { adminFetch, errorKey } from "./api";

/** "ทำดัชนีใหม่" for one article (spec §8): queues its published translations, then reloads the table. */
export function ReindexButton({ articleId, title, disabled = false }: { articleId: string; title: string; disabled?: boolean }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reindex() {
    setBusy(true);
    setError(null);
    try {
      await adminFetch("POST", `/api/v1/admin/articles/${articleId}/reindex`);
      router.refresh();
    } catch (err) {
      setError(t(errorKey(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" className={`btn-sm ${FOCUS_RING}`} onClick={reindex} disabled={disabled || busy} aria-label={t("art.reindex.of", { title })}>
        {t("art.reindex")}
      </button>
      {error ? (
        <span role="alert" className="text-[13px] font-semibold text-[var(--tone-red-ink)]">
          {error}
        </span>
      ) : null}
    </span>
  );
}
```

In `src/shared/lib/i18n/messages/content.ts`:
- after `"content.error.network"`, add:

```ts
  "content.error.nothingToIndex": { th: "บทความนี้ยังไม่มีฉบับที่เผยแพร่", en: "This article has no published version yet." },
```

- after `"art.filter.category"`, add:

```ts
  "art.filter.index": { th: "สถานะดัชนี", en: "Index status" },
  "art.col.index": { th: "ดัชนีค้นหา", en: "Search index" },
  "art.index.NONE": { th: "ไม่ได้ทำดัชนี", en: "Not indexed" },
  "art.index.PENDING": { th: "รอทำดัชนี", en: "Waiting" },
  "art.index.READY": { th: "พร้อมค้นหา", en: "Ready" },
  "art.index.FAILED": { th: "ทำดัชนีไม่สำเร็จ", en: "Failed" },
  "art.reindex": { th: "ทำดัชนีใหม่", en: "Re-index" },
  "art.reindex.of": { th: "ทำดัชนีใหม่: {title}", en: "Re-index: {title}" },
```

In `src/app/admin/articles/page.tsx`:

1. Change the first import to `import { IndexChip, ReindexButton, StatusChip } from "@/features/articles";`, and after the imports add:

```ts
const INDEX_STATUSES = ["PENDING", "READY", "FAILED", "NONE"] as const;
```

2. In `pageHref`, after the `categoryId` line, add `if (query.indexStatus) params.set("indexStatus", query.indexStatus);`.

3. After the category filter's `</div>` (before the submit button), add:

```tsx
        <div className="field">
          <label htmlFor="filter-index">{t("art.filter.index")}</label>
          <select id="filter-index" name="indexStatus" defaultValue={query.indexStatus ?? ""} className="select">
            <option value="">{t("art.filter.all")}</option>
            {INDEX_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`art.index.${status}`)}
              </option>
            ))}
          </select>
        </div>
```

4. In `<thead>`, after the `art.col.en` header cell, add `<th scope="col">{t("art.col.index")}</th>`. Change the empty row's `colSpan={6}` to `colSpan={7}`.

5. In each row, after the English status `<td>`, add:

```tsx
                  <td>
                    <div className="flex flex-col items-start gap-1.5">
                      <IndexChip
                        status={row.th.indexStatus}
                        label={`${t("art.col.th")} · ${t(`art.index.${row.th.indexStatus}`)}`}
                        testId={`index-${row.id}-th`}
                      />
                      {row.en ? (
                        <IndexChip
                          status={row.en.indexStatus}
                          label={`${t("art.col.en")} · ${t(`art.index.${row.en.indexStatus}`)}`}
                          testId={`index-${row.id}-en`}
                        />
                      ) : null}
                      <ReindexButton articleId={row.id} title={row.th.title} disabled={row.th.status !== "PUBLISHED"} />
                    </div>
                  </td>
```

- [ ] **Step 6: Run the tests**

Run: `npm run check`
Expected: PASS. This covers type-check, lint, `validation.test.ts` +1, `messages.test.ts` (both languages present) and `access-guards.test.ts` (it finds the reindex route with both checks).

Run: `npm run test:db`
Expected: PASS, `index-wiring.db.test.ts` +5. The existing `categories.db.test.ts` and `articles.db.test.ts` stay green: their HTTP responses did not change.

- [ ] **Step 7: Commit**

```bash
git add src/features/articles src/app/api/v1/admin src/app/admin/articles/page.tsx src/shared/lib/i18n/messages/content.ts tests/db/index-wiring.db.test.ts
git commit -m "feat(admin): queue index jobs after saves, show index state, re-index an article

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Hybrid search services

**Files:**
- Create: `src/features/search/_internal/types.ts`, `query.ts`, `fusion.ts`, `snippet.ts`, `search.service.ts`, `src/features/search/index.ts`
- Modify: `src/features/search/server.ts`, `src/features/articles/_internal/public.service.ts`, `src/features/articles/server.ts`
- Test: `src/features/search/_internal/{query,fusion,snippet}.test.ts`, `tests/db/search.db.test.ts`

**Interfaces:**
- Consumes:
  - constants (Task 2)
  - `getAi`, `toVectorLiteral`, `setAiProviderForTests` (Task 1)
  - `indexTranslation` (Task 3)
  - `withTimeout` (`@/shared/lib/infra/queue/define-queue`)
  - test helpers (Task 3)
- Produces:
  - `types.ts`: `SearchHit extends PublicArticleLink { score: number; snippet: string | null }`, `SearchResult { query: string; hits: SearchHit[]; semantic: "ok" | "unavailable" }`, `KnowledgeChunk { articleId; translationId; locale; title; slug; chunkText; score }`
  - `query.ts`: `type QueryCheck = { ok: true; query: string } | { ok: false; reason: "short" | "long" }`, `normalizeQuery(raw): QueryCheck`
  - `fusion.ts`: `fuseRanks(lists, k?): Array<{ id: string; score: number }>`
  - `snippet.ts`: `chunkBody(chunkText)`, `makeSnippet(text, max?)`
  - `search.service.ts`: `searchArticles({ query, locale, limit? }): Promise<SearchResult>`, `searchKnowledge({ query, locale, limit? }): Promise<KnowledgeChunk[]>`
  - articles: `getPublicArticleLinks(locale, ids): Promise<Map<string, PublicArticleLink>>`
  - `search/server.ts` adds `searchArticles`, `searchKnowledge`, `normalizeQuery` and the types. `search/index.ts` exports the types.

- [ ] **Step 1: Write the failing unit tests**

`src/features/search/_internal/query.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { normalizeQuery } from "./query";

describe("normalizeQuery (spec §8 step 1)", () => {
  it("trims and collapses spaces", () => {
    expect(normalizeQuery("  ลืม   รหัสผ่าน \n")).toEqual({ ok: true, query: "ลืม รหัสผ่าน" });
  });

  it("needs 2 to 200 characters, counted as code points", () => {
    expect(normalizeQuery(" ก ")).toEqual({ ok: false, reason: "short" });
    expect(normalizeQuery("กา")).toEqual({ ok: true, query: "กา" });
    expect(normalizeQuery("ก".repeat(200))).toMatchObject({ ok: true });
    expect(normalizeQuery("ก".repeat(201))).toEqual({ ok: false, reason: "long" });
  });
});
```

`src/features/search/_internal/fusion.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { fuseRanks } from "./fusion";

describe("fuseRanks (Reciprocal Rank Fusion, spec §8 step 4)", () => {
  it("adds 1 / (60 + rank) from each list", () => {
    expect(fuseRanks([["a", "b"]])).toEqual([
      { id: "a", score: 1 / 61 },
      { id: "b", score: 1 / 62 },
    ]);
  });

  it("ranks an id found in both lists first", () => {
    expect(fuseRanks([["a", "b"], ["b", "c"]]).map((r) => r.id)).toEqual(["b", "a", "c"]);
    expect(fuseRanks([["a", "b"], ["b", "c"]])[0].score).toBeCloseTo(1 / 62 + 1 / 61);
  });

  it("keeps the order of first appearance for equal scores, and counts an id once per list", () => {
    expect(fuseRanks([["a"], ["b"]]).map((r) => r.id)).toEqual(["a", "b"]);
    expect(fuseRanks([["a", "a"]])).toEqual([{ id: "a", score: 1 / 61 }]);
    expect(fuseRanks([[], []])).toEqual([]);
  });
});
```

`src/features/search/_internal/snippet.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { chunkBody, makeSnippet } from "./snippet";

describe("snippets", () => {
  it("drops the header line of a chunk", () => {
    expect(chunkBody("หมวด › เรื่อง\nบรรทัดหนึ่ง\nบรรทัดสอง")).toBe("บรรทัดหนึ่ง\nบรรทัดสอง");
    expect(chunkBody("no header")).toBe("no header");
  });

  it("keeps a short text on one line as it is", () => {
    expect(makeSnippet("หนึ่ง\nสอง")).toBe("หนึ่ง สอง");
  });

  it("cuts a long text at a space near the end and adds an ellipsis", () => {
    const snippet = makeSnippet("word ".repeat(100), 30);
    expect(snippet).toBe("word word word word word word…");
  });

  it("never cuts before a Thai vowel or tone mark", () => {
    const snippet = makeSnippet("กี".repeat(100), 31);
    expect(/\p{M}…$/u.test(snippet) || /[^\p{M}]…$/u.test(snippet)).toBe(true);
    expect(Array.from(snippet.slice(0, -1)).length % 2).toBe(0);
  });
});
```

The last test works like this: the text alternates letter and mark. At max 31 the cut would fall on index 31, which is a mark, so the cut moves back to 30. That leaves 30 code points ending with a mark, and the count without the ellipsis is even.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/features/search/_internal`
Expected: FAIL. `./query`, `./fusion` and `./snippet` are missing.

- [ ] **Step 3: Write the pure helpers**

`src/features/search/_internal/query.ts`:

```ts
import { QUERY_MAX_CHARS, QUERY_MIN_CHARS } from "./constants";

export type QueryCheck = { ok: true; query: string } | { ok: false; reason: "short" | "long" };

/** Spec §8 step 1: spaces collapsed and trimmed, 2–200 characters (code points, so Thai marks count as the database does). */
export function normalizeQuery(raw: string): QueryCheck {
  const query = raw.replace(/\s+/g, " ").trim();
  const length = Array.from(query).length;
  if (length < QUERY_MIN_CHARS) return { ok: false, reason: "short" };
  if (length > QUERY_MAX_CHARS) return { ok: false, reason: "long" };
  return { ok: true, query };
}
```

`src/features/search/_internal/fusion.ts`:

```ts
import { RRF_K } from "./constants";

/**
 * Reciprocal Rank Fusion (spec §8 step 4): every list adds 1 / (k + rank) for each id in it, rank counted from 1. Highest
 * score first; equal scores keep the order in which ids were first seen (the sort is stable). An id counts once per list.
 */
export function fuseRanks(lists: ReadonlyArray<readonly string[]>, k = RRF_K): Array<{ id: string; score: number }> {
  const scores = new Map<string, number>();
  for (const list of lists) {
    const seen = new Set<string>();
    let rank = 0;
    for (const id of list) {
      if (seen.has(id)) continue;
      seen.add(id);
      rank++;
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + rank));
    }
  }
  return [...scores].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score);
}
```

`src/features/search/_internal/snippet.ts`:

```ts
import { SNIPPET_CHARS } from "./constants";

/** A chunk's text without its first line ("category › title › heading", spec §8 step 3). */
export function chunkBody(chunkText: string): string {
  const newline = chunkText.indexOf("\n");
  return newline === -1 ? chunkText : chunkText.slice(newline + 1);
}

/** At most `max` characters on one line: cut at a space in the last 40% when there is one, never before a combining mark, with "…". */
export function makeSnippet(text: string, max = SNIPPET_CHARS): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(flat);
  if (chars.length <= max) return flat;
  let end = max;
  const space = chars.lastIndexOf(" ", max);
  if (space > max * 0.6) end = space;
  while (end > 1 && /\p{M}/u.test(chars[end])) end--;
  return `${chars.slice(0, end).join("").trimEnd()}…`;
}
```

Run: `npx vitest run src/features/search/_internal`
Expected: PASS.

- [ ] **Step 4: Write the failing db test**

`tests/db/search.db.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { indexTranslation } from "@/features/search/_internal/index.service";
import { searchArticles, searchKnowledge } from "@/features/search/server";
import { setAiProviderForTests } from "@/shared/lib/ai/provider";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";
import { article, axisProvider, category, staffUser } from "./search-helpers";

const { provider, state } = axisProvider([/รหัสผ่าน|password/i, /ห้องสมุด|library/i]);
let userId: string;

beforeAll(() => setAiProviderForTests(provider));

beforeEach(async () => {
  await resetContent();
  await prisma.$executeRawUnsafe(`TRUNCATE "search_logs", "ai_usage"`);
  state.failing = false;
  userId = await staffUser();
});

afterAll(async () => {
  setAiProviderForTests(null);
  await prisma.$disconnect();
});

/** Creates an article and indexes its translations, as the worker would. */
async function indexed(raw: Record<string, unknown>) {
  const created = await article(userId, raw);
  await indexTranslation(created.th);
  if (created.en) await indexTranslation(created.en);
  return created;
}

const titles = (result: { hits: Array<{ title: string }> }) => result.hits.map((hit) => hit.title);

describe("searchArticles (spec §8)", () => {
  it("finds an article by words and by meaning, with its category and the best chunk as snippet", async () => {
    const categoryId = await category("account", "บัญชี");
    await indexed({ categoryId, th: { title: "วิธีรีเซ็ตรหัสผ่าน", excerpt: "ทำได้เองที่หน้าเข้าสู่ระบบ", content: "<p>กดลิงก์ที่หน้าเข้าสู่ระบบ</p>", status: "PUBLISHED" } });
    await indexed({ th: { title: "เวลาเปิดห้องสมุด", content: "<p>เปิด 8 โมง</p>", status: "PUBLISHED" } });

    const result = await searchArticles({ query: "รีเซ็ตรหัสผ่าน", locale: "th" });
    expect(result.semantic).toBe("ok");
    expect(titles(result)).toEqual(["วิธีรีเซ็ตรหัสผ่าน"]);
    expect(result.hits[0]).toMatchObject({ contentLocale: "th", category: { slug: "account", name: "บัญชี" }, snippet: "กดลิงก์ที่หน้าเข้าสู่ระบบ" });
  });

  it("finds an article by meaning alone when no word matches", async () => {
    await indexed({ th: { title: "นโยบายบัญชี", content: "<p>password policy</p>", status: "PUBLISHED" } });
    expect(titles(await searchArticles({ query: "รหัสผ่าน", locale: "th" }))).toEqual(["นโยบายบัญชี"]);
  });

  it("uses words alone when the query cannot be embedded, and then shows the excerpt", async () => {
    await indexed({ th: { title: "วิธีรีเซ็ตรหัสผ่าน", excerpt: "ทำได้เองที่หน้าเข้าสู่ระบบ", content: "<p>กดลิงก์</p>", status: "PUBLISHED" } });
    state.failing = true;
    const result = await searchArticles({ query: "รีเซ็ตรหัสผ่าน", locale: "th" });
    expect(result.semantic).toBe("unavailable");
    expect(result.hits.map((hit) => [hit.title, hit.snippet])).toEqual([["วิธีรีเซ็ตรหัสผ่าน", "ทำได้เองที่หน้าเข้าสู่ระบบ"]]);
  });

  it("ranks an article found both ways above one found by meaning only", async () => {
    await indexed({ th: { title: "นโยบายบัญชี", content: "<p>password policy</p>", status: "PUBLISHED" } });
    await indexed({ th: { title: "รหัสผ่านอีเมล", content: "<p>ตั้งรหัสผ่านใหม่</p>", status: "PUBLISHED" } });
    expect(titles(await searchArticles({ query: "รหัสผ่าน", locale: "th" }))).toEqual(["รหัสผ่านอีเมล", "นโยบายบัญชี"]);
  });

  it("in English: the English text when it is published, the Thai text otherwise, never both", async () => {
    await indexed({
      th: { title: "ห้องสมุดเปิดกี่โมง", content: "<p>ห้องสมุดเปิด 8 โมง</p>", status: "PUBLISHED" },
      en: { title: "Library opening hours", content: "<p>The library opens at 8.</p>", status: "PUBLISHED" },
    });
    await indexed({ th: { title: "ห้องสมุดคณะ", content: "<p>ห้องสมุดของคณะ</p>", status: "PUBLISHED" } });

    const result = await searchArticles({ query: "ห้องสมุด", locale: "en" });
    expect(result.hits.map((hit) => [hit.title, hit.contentLocale]).sort()).toEqual([
      ["Library opening hours", "en"],
      ["ห้องสมุดคณะ", "th"],
    ]);
  });

  it("leaves out drafts and the articles of a hidden category", async () => {
    const hidden = await category("hidden", "ซ่อน", undefined, false);
    await indexed({ th: { title: "รหัสผ่านทั่วไป", content: "<p>รหัสผ่าน</p>", status: "PUBLISHED" } });
    await indexed({ th: { title: "รหัสผ่านร่าง", content: "<p>รหัสผ่าน</p>" } });
    await indexed({ categoryId: hidden, th: { title: "รหัสผ่านซ่อน", content: "<p>รหัสผ่าน</p>", status: "PUBLISHED" } });
    expect(titles(await searchArticles({ query: "รหัสผ่าน", locale: "th" }))).toEqual(["รหัสผ่านทั่วไป"]);
  });

  it("logs the query, its language and the number of results, and nothing about the person", async () => {
    await indexed({ th: { title: "รหัสผ่าน", content: "<p>x</p>", status: "PUBLISHED" } });
    await searchArticles({ query: "  รหัสผ่าน ", locale: "th" });
    expect(await prisma.searchLog.findMany({ select: { query: true, locale: true, resultCount: true } })).toEqual([
      { query: "รหัสผ่าน", locale: "th", resultCount: 1 },
    ]);
    const columns = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'search_logs' ORDER BY column_name`;
    expect(columns.map((c) => c.column_name)).toEqual(["created_at", "id", "locale", "query", "result_count", "updated_at"]);
  });

  it("refuses a query shorter than 2 or longer than 200 characters", async () => {
    await expect(searchArticles({ query: " ก ", locale: "th" })).rejects.toMatchObject({ code: "QUERY_INVALID", statusCode: 422 });
    await expect(searchArticles({ query: "ก".repeat(201), locale: "th" })).rejects.toMatchObject({ code: "QUERY_INVALID" });
  });
});

describe("searchKnowledge (spec §8, for the chatbot)", () => {
  it("returns the best chunks by meaning with article, title, slug, language and score", async () => {
    const { id, th } = await indexed({ th: { title: "บัญชีผู้ใช้", content: "<h2>ลืมรหัสผ่าน</h2><p>กดลิงก์</p><h2>ติดต่อ</h2><p>โทร</p>", status: "PUBLISHED" } });
    const slug = (await prisma.articleTranslation.findUniqueOrThrow({ where: { id: th } })).slug;
    const chunks = await searchKnowledge({ query: "password", locale: "th" });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ articleId: id, translationId: th, locale: "th", title: "บัญชีผู้ใช้", slug, chunkText: "บัญชีผู้ใช้ › ลืมรหัสผ่าน\nกดลิงก์" });
    expect(chunks[0].score).toBeCloseTo(1);
  });

  it("throws when the query cannot be embedded: the caller decides", async () => {
    state.failing = true;
    await expect(searchKnowledge({ query: "password", locale: "th" })).rejects.toThrow("embedding service is down");
  });
});
```

Run: `npm run test:db`
Expected: `search.db.test.ts` FAILS. `searchArticles` is not exported.

- [ ] **Step 5: Add `getPublicArticleLinks` to the articles feature**

In `src/features/articles/_internal/public.service.ts`, after `listPublicArticles`, add:

```ts
/** The links of these articles in `locale`, for search results: listed articles only (hidden categories and drafts are not). */
export async function getPublicArticleLinks(locale: Locale, ids: readonly string[]): Promise<Map<string, PublicArticleLink>> {
  const out = new Map<string, PublicArticleLink>();
  if (ids.length === 0) return out;
  const rows = await prisma.article.findMany({ where: { ...LISTED, id: { in: [...ids] } }, include: LINK_INCLUDE });
  for (const row of rows) {
    const link = toLink(row, locale);
    if (link) out.set(row.id, link);
  }
  return out;
}
```

In `src/features/articles/server.ts`, add `getPublicArticleLinks,` to the `public.service` export list.

- [ ] **Step 6: Write the search service**

`src/features/search/_internal/types.ts`:

```ts
import type { PublicArticleLink } from "@/features/articles";
import type { Locale } from "@/shared/lib/i18n/config";

/** One Portal search result: the article as a link, its fused score, and the text to show under it. */
export interface SearchHit extends PublicArticleLink {
  score: number;
  snippet: string | null;
}

export interface SearchResult {
  /** the normalized query */
  query: string;
  hits: SearchHit[];
  /** "unavailable": the query could not be embedded, so only exact words were searched (spec §10) */
  semantic: "ok" | "unavailable";
}

/** One chunk for the chatbot (spec §8 searchKnowledge). `score` is the cosine similarity. */
export interface KnowledgeChunk {
  articleId: string;
  translationId: string;
  locale: Locale;
  title: string;
  slug: string;
  chunkText: string;
  score: number;
}
```

`src/features/search/_internal/search.service.ts`:

```ts
import "server-only";
import { Prisma } from "@/generated/prisma";
import { getPublicArticleLinks } from "@/features/articles/server";
import { getAi } from "@/shared/lib/ai/provider";
import { toVectorLiteral } from "@/shared/lib/ai/vector";
import type { Locale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { withTimeout } from "@/shared/lib/infra/queue/define-queue";
import { AppError } from "@/shared/lib/utils/errors";
import {
  CANDIDATE_LIMIT,
  KNOWLEDGE_DEFAULT_LIMIT,
  KNOWLEDGE_MAX_LIMIT,
  LEXICAL_MIN_SIMILARITY,
  QUERY_EMBED_TIMEOUT_MS,
  RESULT_LIMIT,
  SEMANTIC_MIN_SIMILARITY,
} from "./constants";
import { fuseRanks } from "./fusion";
import { normalizeQuery } from "./query";
import { chunkBody, makeSnippet } from "./snippet";
import type { KnowledgeChunk, SearchHit, SearchResult } from "./types";

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(Math.trunc(n), min), max);
const errMsg = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * The translations a search in `locale` covers (spec §8 step 2, plan decision 8): published, of a public article (Thai
 * published), not in a hidden category (1C decision 15); in `locale`, or for `en` the Thai one of an article without a
 * published English translation. So an article has at most one candidate, the one the Portal shows.
 */
function candidates(locale: Locale): Prisma.Sql {
  return Prisma.sql`
    SELECT t.id, t.article_id, t.locale, t.title, t.slug, t.excerpt, t.content_text
    FROM article_translations t
    JOIN articles a ON a.id = t.article_id
    LEFT JOIN categories c ON c.id = a.category_id
    WHERE t.status = 'PUBLISHED'
      AND (a.category_id IS NULL OR c.is_active)
      AND EXISTS (SELECT 1 FROM article_translations th WHERE th.article_id = t.article_id AND th.locale = 'th' AND th.status = 'PUBLISHED')
      AND (t.locale = ${locale}::"Locale"
           OR (${locale}::text = 'en' AND t.locale = 'th' AND NOT EXISTS (
                 SELECT 1 FROM article_translations e WHERE e.article_id = t.article_id AND e.locale = 'en' AND e.status = 'PUBLISHED')))`;
}

function invalidQuery(): AppError {
  return new AppError("QUERY_INVALID", "คำค้นต้องยาว 2–200 ตัวอักษร", 422);
}

interface SemanticChunk {
  articleId: string;
  translationId: string;
  locale: Locale;
  title: string;
  slug: string;
  chunkText: string;
  similarity: number;
}

/** The chunks nearest to `vector` among the candidates, at SEMANTIC_MIN_SIMILARITY or more, nearest first. */
async function nearestChunks(vector: number[], locale: Locale, limit: number): Promise<SemanticChunk[]> {
  const literal = toVectorLiteral(vector);
  const rows = await prisma.$queryRaw<
    Array<{ translation_id: string; article_id: string; locale: Locale; title: string; slug: string; chunk_text: string; similarity: number }>
  >`
    WITH cand AS (${candidates(locale)})
    SELECT ch.translation_id, ch.article_id, cand.locale::text AS locale, cand.title, cand.slug, ch.chunk_text,
           (1 - (ch.embedding <=> ${literal}::vector))::float8 AS similarity
    FROM article_chunks ch JOIN cand ON cand.id = ch.translation_id
    ORDER BY ch.embedding <=> ${literal}::vector
    LIMIT ${limit}`;
  return rows
    .filter((row) => row.similarity >= SEMANTIC_MIN_SIMILARITY)
    .map((row) => ({
      articleId: row.article_id,
      translationId: row.translation_id,
      locale: row.locale,
      title: row.title,
      slug: row.slug,
      chunkText: row.chunk_text,
      similarity: row.similarity,
    }));
}

const embedQuery = (query: string) =>
  withTimeout(getAi().embed([query], "query"), QUERY_EMBED_TIMEOUT_MS, () => new Error("query embedding timed out")).then(([vector]) => vector);

/** By meaning: the best chunk of each article, best first; null when the query could not be embedded (spec §10). */
async function byMeaning(query: string, locale: Locale): Promise<SemanticChunk[] | null> {
  let vector: number[];
  try {
    vector = await embedQuery(query);
  } catch (err) {
    logger.warn("search: meaning skipped, words only", { component: "search", err: errMsg(err) });
    return null;
  }
  const best = new Map<string, SemanticChunk>();
  for (const chunk of await nearestChunks(vector, locale, CANDIDATE_LIMIT)) if (!best.has(chunk.articleId)) best.set(chunk.articleId, chunk);
  return [...best.values()];
}

/** By exact words (spec §8 step 3, plan decision 9): pg_trgm word_similarity, the title counted twice. */
async function byWords(query: string, locale: Locale): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ article_id: string }>>`
    WITH cand AS (${candidates(locale)}),
    scored AS (
      SELECT id, article_id,
             word_similarity(${query}::text, title) AS w_title,
             GREATEST(word_similarity(${query}::text, coalesce(excerpt, '')), word_similarity(${query}::text, content_text)) AS w_body
      FROM cand)
    SELECT article_id FROM scored
    WHERE GREATEST(w_title, w_body) >= ${LEXICAL_MIN_SIMILARITY}::float8
    ORDER BY (2 * w_title + w_body) DESC, id
    LIMIT ${CANDIDATE_LIMIT}`;
  return rows.map((row) => row.article_id);
}

async function logSearch(query: string, locale: Locale, resultCount: number): Promise<void> {
  try {
    await prisma.searchLog.create({ data: { query, locale, resultCount } });
  } catch (err) {
    logger.warn("search log not written", { component: "search", err: errMsg(err) });
  }
}

/** Spec §8 searchArticles: the Portal search. Both ways run at once; the results are fused with RRF. */
export async function searchArticles(params: { query: string; locale: Locale; limit?: number }): Promise<SearchResult> {
  const checked = normalizeQuery(params.query);
  if (!checked.ok) throw invalidQuery();
  const { query } = checked;
  const limit = clamp(params.limit ?? RESULT_LIMIT, 1, CANDIDATE_LIMIT);

  const [meaning, words] = await Promise.all([byMeaning(query, params.locale), byWords(query, params.locale)]);
  const fused = fuseRanks([(meaning ?? []).map((chunk) => chunk.articleId), words]).slice(0, limit);
  const links = await getPublicArticleLinks(params.locale, fused.map((entry) => entry.id));
  const chunkOf = new Map((meaning ?? []).map((chunk) => [chunk.articleId, chunk.chunkText]));

  const hits: SearchHit[] = fused.flatMap(({ id, score }) => {
    const link = links.get(id);
    if (!link) return [];
    const chunk = chunkOf.get(id);
    return [{ ...link, score, snippet: chunk ? makeSnippet(chunkBody(chunk)) : link.excerpt }];
  });
  await logSearch(query, params.locale, hits.length);
  return { query, hits, semantic: meaning ? "ok" : "unavailable" };
}

/** Spec §8 searchKnowledge: the chunks nearest in meaning, for the chatbot of spec 3. Throws when the query cannot be embedded. */
export async function searchKnowledge(params: { query: string; locale: Locale; limit?: number }): Promise<KnowledgeChunk[]> {
  const checked = normalizeQuery(params.query);
  if (!checked.ok) throw invalidQuery();
  const limit = clamp(params.limit ?? KNOWLEDGE_DEFAULT_LIMIT, 1, KNOWLEDGE_MAX_LIMIT);
  const chunks = await nearestChunks(await embedQuery(checked.query), params.locale, limit);
  return chunks.map((chunk) => ({
    articleId: chunk.articleId,
    translationId: chunk.translationId,
    locale: chunk.locale,
    title: chunk.title,
    slug: chunk.slug,
    chunkText: chunk.chunkText,
    score: chunk.similarity,
  }));
}
```

Replace `src/features/search/server.ts` with:

```ts
import "server-only";

/** The server-only face of the search feature. Other code imports from here, never from _internal. */
export { enqueueIndexJobs } from "./_internal/index-queue";
export { normalizeQuery, type QueryCheck } from "./_internal/query";
export { searchArticles, searchKnowledge } from "./_internal/search.service";
export type { KnowledgeChunk, SearchHit, SearchResult } from "./_internal/types";
```

`src/features/search/index.ts`:

```ts
/** The client-safe face of the search feature: types only. */
export type { KnowledgeChunk, SearchHit, SearchResult } from "./_internal/types";
```

- [ ] **Step 7: Run the tests**

Run: `npm run check`
Expected: PASS (the query, fusion and snippet tests).

Run: `npm run test:db`
Expected: PASS, `search.db.test.ts` +10.

- [ ] **Step 8: Commit**

```bash
git add src/features/search src/features/articles/_internal/public.service.ts src/features/articles/server.ts tests/db/search.db.test.ts
git commit -m "feat(search): hybrid searchArticles and searchKnowledge with RRF and a search log

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Rate limit, client IP and the public search API

**Files:**
- Modify: `package.json` (add `"@better-auth/core": "1.7.14"`), `src/features/search/server.ts`, `README.md`
- Create:
  - `src/shared/lib/infra/rate-limit.ts`
  - `src/features/auth/_internal/client-ip.ts`, `src/features/auth/client-ip.ts`
  - `src/features/search/_internal/rate-limit.ts`, `src/features/search/_internal/validation.ts`
  - `src/app/api/v1/public/search/route.ts`
- Test: `src/shared/lib/infra/rate-limit.test.ts`, `src/features/auth/_internal/client-ip.test.ts`, `tests/db/search-api.db.test.ts`

**Interfaces:**
- Consumes:
  - `searchArticles`, `normalizeQuery` (Task 5)
  - `SEARCH_RATE_LIMIT` (Task 2)
  - `ClientIpConfig`, `readAuthEnv` (`features/auth/_internal/auth-env.ts`)
  - `cleanQuery` (`@/features/articles/server`)
  - `withTimeout`, `redis`
- Produces:
  - `rate-limit.ts` (shared): `interface RateLimitStore { incr; expire }`, `type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSec: number }`, `hitRateLimit({ key, limit, windowSec, store?, now? })`
  - `clientIpOf(headers, config, production?)` and `requestClientIp(headers): string | null` (from `@/features/auth/client-ip`)
  - `checkSearchRateLimit(ip): Promise<RateLimitResult>`, `searchApiQuery` (zod), both from `@/features/search/server`
  - `GET /api/v1/public/search?q=&locale=` → `{ success: true, data: SearchResult }`, or 429 `RATE_LIMITED` with `Retry-After`, or 422 `QUERY_INVALID` / `VALIDATION_ERROR`

- [ ] **Step 1: Add the dependency**

In `package.json` `dependencies`, after `"@google/genai"`, add `"@better-auth/core": "1.7.14",`. It is the version `better-auth` 1.7.14 already installs. Run `npm install`.
Expected: exits 0, and `package-lock.json` lists `@better-auth/core` as a direct dependency.

- [ ] **Step 2: Write the failing unit tests**

`src/shared/lib/infra/rate-limit.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { hitRateLimit, type RateLimitStore } from "./rate-limit";

function memoryStore() {
  const counts = new Map<string, number>();
  const expiries = new Map<string, number>();
  const store: RateLimitStore = {
    async incr(key) {
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return n;
    },
    async expire(key, seconds) {
      expiries.set(key, seconds);
      return 1;
    },
  };
  return { store, expiries };
}

const at15s = 135_000; // 15 s into the 60 s window number 2

describe("hitRateLimit", () => {
  it("allows `limit` hits in a window and refuses the next with the seconds left", async () => {
    const { store, expiries } = memoryStore();
    const hit = () => hitRateLimit({ key: "search:1.2.3.4", limit: 3, windowSec: 60, store, now: at15s });
    for (let i = 0; i < 3; i++) expect(await hit()).toEqual({ allowed: true });
    expect(await hit()).toEqual({ allowed: false, retryAfterSec: 45 });
    expect(expiries.get("rl:search:1.2.3.4:2")).toBe(61);
  });

  it("starts again in the next window and keeps keys apart", async () => {
    const { store } = memoryStore();
    const hit = (key: string, now: number) => hitRateLimit({ key, limit: 1, windowSec: 60, store, now });
    expect(await hit("a", at15s)).toEqual({ allowed: true });
    expect(await hit("a", at15s)).toMatchObject({ allowed: false });
    expect(await hit("b", at15s)).toEqual({ allowed: true });
    expect(await hit("a", 180_000)).toEqual({ allowed: true });
  });

  it("allows when there is no store, when it fails, and when it does not answer in time", async () => {
    expect(await hitRateLimit({ key: "k", limit: 0, windowSec: 60, store: null })).toEqual({ allowed: true });
    const failing: RateLimitStore = { incr: () => Promise.reject(new Error("down")), expire: async () => 1 };
    expect(await hitRateLimit({ key: "k", limit: 0, windowSec: 60, store: failing })).toEqual({ allowed: true });
    const silent: RateLimitStore = { incr: () => new Promise<number>(() => {}), expire: async () => 1 };
    expect(await hitRateLimit({ key: "k", limit: 0, windowSec: 60, store: silent })).toEqual({ allowed: true });
  });
});
```

`src/features/auth/_internal/client-ip.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { clientIpOf } from "./client-ip";

const headers = (values: Record<string, string>) => new Headers(values);
const DEFAULT = { ipAddressHeaders: ["x-forwarded-for"] as [string] };

describe("clientIpOf (the address better-auth's limiter uses)", () => {
  it("reads a single address from x-forwarded-for", () => {
    expect(clientIpOf(headers({ "x-forwarded-for": "203.0.113.7" }), DEFAULT, true)).toBe("203.0.113.7");
  });

  it("does not trust a chain without TRUSTED_PROXIES, and walks it from the right with them", () => {
    const chain = headers({ "x-forwarded-for": "198.51.100.9, 10.0.0.2" });
    expect(clientIpOf(chain, DEFAULT, true)).toBeNull();
    expect(clientIpOf(chain, { ...DEFAULT, trustedProxies: ["10.0.0.0/8"] }, true)).toBe("198.51.100.9");
  });

  it("reads the one header named by CLIENT_IP_HEADER", () => {
    expect(clientIpOf(headers({ "x-real-ip": "203.0.113.8", "x-forwarded-for": "1.1.1.1" }), { ipAddressHeaders: ["x-real-ip"] }, true)).toBe("203.0.113.8");
  });

  it("collapses IPv6 to its /64", () => {
    expect(clientIpOf(headers({ "x-forwarded-for": "2001:db8::1" }), DEFAULT, true)).toBe("2001:0db8:0000:0000:0000:0000:0000:0000");
  });

  it("without an address: 127.0.0.1 outside production, null in production", () => {
    expect(clientIpOf(headers({}), DEFAULT, false)).toBe("127.0.0.1");
    expect(clientIpOf(headers({}), DEFAULT, true)).toBeNull();
  });
});
```

Run: `npx vitest run src/shared/lib/infra/rate-limit.test.ts src/features/auth/_internal/client-ip.test.ts`
Expected: FAIL. Both modules are missing.

- [ ] **Step 3: Write the limiter and the client IP**

`src/shared/lib/infra/rate-limit.ts`:

```ts
import { logger } from "@/shared/lib/infra/logger";
import { withTimeout } from "@/shared/lib/infra/queue/define-queue";
import { redis } from "@/shared/lib/infra/redis";

export interface RateLimitStore {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
}

export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSec: number };

const STORE_TIMEOUT_MS = 500;
let lastWarning = 0;

function allow(reason: string): RateLimitResult {
  const now = Date.now();
  if (now - lastWarning > 60_000) {
    lastWarning = now;
    logger.warn("rate limit not applied", { component: "rate-limit", reason });
  }
  return { allowed: true };
}

/**
 * A fixed-window counter in Redis: `limit` hits per `windowSec` for one key, shared by every web instance (spec §8).
 * Without Redis, or when it fails or takes over 500 ms, the hit is allowed and a warning is logged at most once a minute.
 * The key is never logged (it holds a client address).
 */
export async function hitRateLimit(opts: {
  key: string;
  limit: number;
  windowSec: number;
  /** undefined: the app's Redis client · null: none */
  store?: RateLimitStore | null;
  now?: number;
}): Promise<RateLimitResult> {
  const store: RateLimitStore | null = opts.store === undefined ? redis : opts.store;
  if (!store) return allow("no store");
  const nowSec = Math.floor((opts.now ?? Date.now()) / 1000);
  const window = Math.floor(nowSec / opts.windowSec);
  const key = `rl:${opts.key}:${window}`;
  const timeout = () => new Error("rate limit store timed out");
  try {
    const count = await withTimeout(store.incr(key), STORE_TIMEOUT_MS, timeout);
    if (count === 1) await withTimeout(store.expire(key, opts.windowSec + 1), STORE_TIMEOUT_MS, timeout);
    if (count <= opts.limit) return { allowed: true };
    return { allowed: false, retryAfterSec: Math.max(1, (window + 1) * opts.windowSec - nowSec) };
  } catch (err) {
    return allow(err instanceof Error ? err.message : String(err));
  }
}
```

`src/features/auth/_internal/client-ip.ts`:

```ts
import { getIPFromHeader } from "@better-auth/core/utils/ip";
import type { ClientIpConfig } from "./auth-env";

/**
 * The client IP of a request, read exactly as better-auth's rate limiter reads it (CLIENT_IP_HEADER, TRUSTED_PROXIES),
 * so our own limits key on the same address. Outside production a request without one counts as 127.0.0.1, as in
 * better-auth; in production it is null (no trustworthy address: README "Production: client IP and rate limits").
 */
export function clientIpOf(
  headers: Pick<Headers, "get">,
  config: ClientIpConfig,
  production = process.env.NODE_ENV === "production",
): string | null {
  for (const name of config.ipAddressHeaders) {
    const value = headers.get(name);
    if (!value) continue;
    const ip = getIPFromHeader(value, config.trustedProxies ? { trustedProxies: config.trustedProxies } : {});
    if (ip) return ip;
  }
  return production ? null : "127.0.0.1";
}
```

`src/features/auth/client-ip.ts`:

```ts
import "server-only";
import { readAuthEnv } from "./_internal/auth-env";
import { clientIpOf } from "./_internal/client-ip";

/** The client IP for rate limits outside better-auth. A small public module: importing it does not build the better-auth instance. */
export function requestClientIp(headers: Pick<Headers, "get">): string | null {
  return clientIpOf(headers, readAuthEnv(process.env).ipAddress);
}
```

`src/features/search/_internal/rate-limit.ts`:

```ts
import { hitRateLimit, type RateLimitResult } from "@/shared/lib/infra/rate-limit";
import { SEARCH_RATE_LIMIT } from "./constants";

/** Spec §8: 30 searches a minute per client IP, for the public API and the search page. No trustworthy IP: not limited. */
export function checkSearchRateLimit(ip: string | null): Promise<RateLimitResult> {
  if (!ip) return Promise.resolve({ allowed: true });
  return hitRateLimit({ key: `search:${ip}`, limit: SEARCH_RATE_LIMIT.limit, windowSec: SEARCH_RATE_LIMIT.windowSec });
}
```

`src/features/search/_internal/validation.ts`:

```ts
import { z } from "zod";
import { LOCALES } from "@/shared/lib/i18n/config";

/** `GET /api/v1/public/search?q=&locale=`. The 2–200 rule is searchArticles' own (QUERY_INVALID). */
export const searchApiQuery = z.object({
  q: z.string().max(1000).default(""),
  locale: z.enum(LOCALES).default("th"),
});
```

In `src/features/search/server.ts`, add:

```ts
export { checkSearchRateLimit } from "./_internal/rate-limit";
export { searchApiQuery } from "./_internal/validation";
```

Run: `npx vitest run src/shared/lib/infra/rate-limit.test.ts src/features/auth/_internal/client-ip.test.ts`
Expected: PASS.

- [ ] **Step 4: Write the failing db test for the route**

`tests/db/search-api.db.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET } from "@/app/api/v1/public/search/route";
import { setAiProviderForTests } from "@/shared/lib/ai/provider";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";
import { article, axisProvider, staffUser } from "./search-helpers";

const { provider } = axisProvider([/รหัสผ่าน/]);
/** A fresh address per run, so counts from an earlier run in the same minute do not interfere. */
const ip = () => `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const get = (query: string, from: string) =>
  GET(new Request(`http://localhost:3000/api/v1/public/search?${query}`, { headers: { "x-forwarded-for": from } }));

beforeAll(() => setAiProviderForTests(provider));
beforeEach(resetContent);
afterAll(async () => {
  setAiProviderForTests(null);
  await prisma.$disconnect();
});

describe("GET /api/v1/public/search (spec §8)", () => {
  it("answers the search result without sign-in", async () => {
    await article(await staffUser(), { th: { title: "วิธีรีเซ็ตรหัสผ่าน", content: "<p>x</p>", status: "PUBLISHED" } });
    const res = await get(`q=${encodeURIComponent("รหัสผ่าน")}&locale=th`, ip());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { query: string; hits: Array<{ title: string }> } };
    expect(body.data.query).toBe("รหัสผ่าน");
    expect(body.data.hits.map((hit) => hit.title)).toEqual(["วิธีรีเซ็ตรหัสผ่าน"]);
  });

  it("answers 422 QUERY_INVALID for a missing or one-letter query and 422 VALIDATION_ERROR for an unknown language", async () => {
    const from = ip();
    for (const query of ["locale=th", "q=%E0%B8%81"]) {
      const res = await get(query, from);
      expect(res.status).toBe(422);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("QUERY_INVALID");
    }
    const res = await get("q=abc&locale=fr", from);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("VALIDATION_ERROR");
  });

  it("refuses the 31st search in a minute from one address with 429 and Retry-After, and not another address", async () => {
    const from = ip();
    for (let i = 0; i < 30; i++) expect((await get("q=abc", from)).status).toBe(200);
    const limited = await get("q=abc", from);
    expect(limited.status).toBe(429);
    expect(((await limited.json()) as { error: { code: string } }).error.code).toBe("RATE_LIMITED");
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await get("q=abc", ip())).status).toBe(200);
  });
});
```

This test may straddle a minute boundary. If it does, the 31st request lands in a new window and the third test fails once. Rerun it before investigating anything else, and say so in the report if it happened.

Run: `npm run test:db`
Expected: `search-api.db.test.ts` FAILS. The route is missing.

- [ ] **Step 5: Write the route and document the limit**

`src/app/api/v1/public/search/route.ts`:

```ts
import { cleanQuery } from "@/features/articles/server";
import { requestClientIp } from "@/features/auth/client-ip";
import { checkSearchRateLimit, searchApiQuery, searchArticles } from "@/features/search/server";
import { fail, ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Spec §8: searchArticles for anyone, at most 30 requests a minute per client IP. */
export async function GET(request: Request) {
  try {
    const { q, locale } = searchApiQuery.parse(cleanQuery(new URL(request.url).searchParams));
    const limit = await checkSearchRateLimit(requestClientIp(request.headers));
    if (!limit.allowed) {
      const response = fail("RATE_LIMITED", "ค้นหาบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่", 429);
      response.headers.set("Retry-After", String(limit.retryAfterSec));
      return response;
    }
    return ok(await searchArticles({ query: q, locale }));
  } catch (error) {
    return handleApiError(error);
  }
}
```

In `README.md`, at the end of the section "Production: client IP and rate limits", add:

```markdown
The Portal search (`/[locale]/search` and `GET /api/v1/public/search`) allows 30 searches a minute per client IP. It counts them in Redis and reads the client IP from the same `CLIENT_IP_HEADER` / `TRUSTED_PROXIES` settings. When no trustworthy address can be read in production, or Redis is unavailable, searches are not limited, and a warning is logged.
```

- [ ] **Step 6: Run the tests**

Run: `npm run check`
Expected: PASS.

Run: `npm run test:db`
Expected: PASS, `search-api.db.test.ts` +3.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json README.md src/shared/lib/infra/rate-limit.ts src/shared/lib/infra/rate-limit.test.ts src/features/auth/client-ip.ts src/features/auth/_internal/client-ip.ts src/features/auth/_internal/client-ip.test.ts src/features/search src/app/api/v1/public/search tests/db/search-api.db.test.ts
git commit -m "feat(search): public search API with a per-IP limit in Redis

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Portal search page, search box and E2E

**Files:**
- Create: `src/shared/components/search-box.tsx`, `src/shared/lib/i18n/messages/search.ts`, `src/features/search/components/search-results.tsx`, `src/app/[locale]/search/page.tsx`, `e2e/search.spec.ts`
- Modify: `src/shared/lib/i18n/messages.ts`, `src/features/search/server.ts`, `src/app/[locale]/page.tsx`

**Interfaces:**
- Consumes:
  - `searchArticles`, `normalizeQuery`, `checkSearchRateLimit`, `SearchHit`, `SearchResult` (`@/features/search/server`)
  - `requestClientIp` (`@/features/auth/client-ip`)
  - `articlePath`, `cleanQuery` (`@/features/articles/server`)
  - admin test ids `index-<id>-<locale>` and the `ทำดัชนีใหม่: <title>` button (Task 4)
  - `adminApi`, `signInAsAdmin` (`e2e/staff.ts`)
- Produces: `SearchBox({ locale, defaultValue?, className? })`, `SearchResults({ locale, hits })`, the page `/[locale]/search?q=`.

- [ ] **Step 1: Write the E2E test (it fails until the page exists)**

`e2e/search.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { adminApi, signInAsAdmin } from "./staff";

type Saved = { id: string; th: { slug: string }; en: { slug: string } | null };

test("a visitor finds a published article in Thai and in English; staff see it indexed and can re-index it", async ({ page, browser }) => {
  test.setTimeout(120_000); // three index polls of up to 30 s each
  const stamp = Date.now();
  await signInAsAdmin(page);
  const category = await adminApi<{ id: string }>(page, "post", "/api/v1/admin/categories", {
    slug: `e2e-search-${stamp}`,
    th: { name: `หมวดค้นหา ${stamp}` },
    en: { name: `Search topics ${stamp}` },
  });
  const both = await adminApi<Saved>(page, "post", "/api/v1/admin/articles", {
    categoryId: category.id,
    th: { title: `ลงทะเบียนเรียน ${stamp}`, content: `<p>ขั้นตอนการลงทะเบียนเรียนออนไลน์ รหัส ${stamp}</p>`, status: "PUBLISHED" },
    en: { title: `Course registration ${stamp}`, content: `<p>How to register for courses online, code ${stamp}</p>`, status: "PUBLISHED" },
  });
  await adminApi<Saved>(page, "post", "/api/v1/admin/articles", {
    categoryId: category.id,
    th: { title: `ทุนการศึกษา ${stamp}`, content: `<p>สมัครทุนได้ที่สำนักงาน ${stamp}</p>`, status: "PUBLISHED" },
  });

  // Staff: the worker (AI_PROVIDER=fake) indexes both languages, then again on request.
  await page.goto(`/admin/articles?categoryId=${category.id}`);
  const ready = async (lang: "th" | "en") => {
    await expect
      .poll(
        async () => {
          await page.reload();
          return page.getByTestId(`index-${both.id}-${lang}`).textContent();
        },
        { timeout: 30_000 },
      )
      .toContain("พร้อมค้นหา");
  };
  await ready("th");
  await ready("en");
  await page.getByRole("button", { name: `ทำดัชนีใหม่: ลงทะเบียนเรียน ${stamp}` }).click();
  await expect(page.getByTestId(`index-${both.id}-th`)).toContainText(/รอทำดัชนี|พร้อมค้นหา/);
  // Scoped to the table: Next's route announcer is a role="alert" element on every page.
  await expect(page.locator("table").getByRole("alert")).toHaveCount(0);
  await ready("th");

  // A visitor who is not signed in, from the home page's search box.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/th");
  const box = visitor.getByRole("searchbox", { name: "ค้นหาบทความ" });
  await box.fill(`ลงทะเบียนเรียน ${stamp}`);
  await box.press("Enter");
  await expect(visitor).toHaveURL(/\/th\/search\?q=/);
  await expect(visitor.getByRole("heading", { level: 1 })).toContainText(`ลงทะเบียนเรียน ${stamp}`);
  await visitor.getByRole("link", { name: new RegExp(`ลงทะเบียนเรียน ${stamp}`) }).first().click();
  await expect(visitor).toHaveURL(new RegExp(`/th/a/${encodeURIComponent(both.th.slug)}$`));

  await visitor.goto(`/en/search?q=${encodeURIComponent(`Course registration ${stamp}`)}`);
  await expect(visitor.getByRole("link", { name: new RegExp(`Course registration ${stamp}`) })).toBeVisible();

  await visitor.goto(`/en/search?q=${encodeURIComponent(`ทุนการศึกษา ${stamp}`)}`);
  const thaiOnly = visitor.getByRole("link", { name: new RegExp(`ทุนการศึกษา ${stamp}`) });
  await expect(thaiOnly).toBeVisible();
  await expect(thaiOnly).toContainText("In Thai");
  await visitor.context().close();
});

test("the search page asks for at least two characters and says when nothing matches", async ({ page }) => {
  await page.goto("/th/search?q=%E0%B8%81");
  await expect(page.getByText("พิมพ์อย่างน้อย 2 ตัวอักษร")).toBeVisible();

  const nonsense = `zq${Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 8)}xj`;
  await page.goto(`/en/search?q=${nonsense}`);
  await expect(page.getByText(`No articles match “${nonsense}”`, { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "Browse all categories" })).toBeVisible();
});
```

- [ ] **Step 2: Messages**

`src/shared/lib/i18n/messages/search.ts`:

```ts
import type { Message } from "../messages";

/** The Portal search box and the search page. */
export const MESSAGES: Record<string, Message> = {
  "search.label": { th: "ค้นหาบทความ", en: "Search articles" },
  "search.placeholder": { th: "พิมพ์คำถามหรือคำค้น", en: "Type a question or keywords" },
  "search.submit": { th: "ค้นหา", en: "Search" },
  "search.title": { th: "ค้นหา", en: "Search" },
  "search.resultsFor": { th: "ผลการค้นหา “{query}”", en: "Results for “{query}”" },
  "search.count": { th: "พบ {count} บทความ", en: "{count} articles found" },
  "search.countOne": { th: "พบ {count} บทความ", en: "{count} article found" },
  "search.empty": { th: "พิมพ์สิ่งที่ต้องการค้นหาในช่องด้านบน", en: "Type what you are looking for above." },
  "search.tooShort": { th: "พิมพ์อย่างน้อย 2 ตัวอักษร", en: "Type at least 2 characters." },
  "search.tooLong": { th: "คำค้นยาวเกิน 200 ตัวอักษร", en: "Use at most 200 characters." },
  "search.none": {
    th: "ไม่พบบทความที่ตรงกับ “{query}” ลองใช้คำอื่น หรือดูตามหมวดหมู่",
    en: "No articles match “{query}”. Try other words, or browse the categories.",
  },
  "search.browse": { th: "ดูหมวดหมู่ทั้งหมด", en: "Browse all categories" },
  "search.limited": { th: "ค้นหาบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่", en: "Too many searches. Wait a moment and try again." },
};
```

In `src/shared/lib/i18n/messages.ts`, add `import { MESSAGES as search } from "./messages/search";` after the portal import, and `...search,` after `...portal,`.

- [ ] **Step 3: Search box, results and page**

`src/shared/components/search-box.tsx`:

```tsx
import { Search } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { BTN_PRIMARY } from "./ui";

/** The Portal search form (spec §9): a plain GET form to /[locale]/search, so it works without JavaScript. */
export function SearchBox({ locale, defaultValue = "", className = "" }: { locale: Locale; defaultValue?: string; className?: string }) {
  const id = "portal-search-q";
  return (
    <form role="search" method="get" action={`/${locale}/search`} className={`flex w-full max-w-[560px] gap-2 ${className}`}>
      <label htmlFor={id} className="sr-only">
        {translate(locale, "search.label")}
      </label>
      <input
        id={id}
        name="q"
        type="search"
        required
        minLength={2}
        maxLength={200}
        defaultValue={defaultValue}
        placeholder={translate(locale, "search.placeholder")}
        className="input min-w-0 flex-1"
      />
      <button type="submit" className={BTN_PRIMARY}>
        <Search aria-hidden className="size-4" />
        {translate(locale, "search.submit")}
      </button>
    </form>
  );
}
```

`src/features/search/components/search-results.tsx`:

```tsx
import Link from "next/link";
import { articlePath } from "@/features/articles/server";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import type { SearchHit } from "../_internal/types";

/** Search results as article links with category and snippet. In /en, a result in Thai carries the "In Thai" badge. */
export function SearchResults({ locale, hits }: { locale: Locale; hits: SearchHit[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {hits.map((hit) => (
        <li key={hit.id}>
          <Link href={articlePath(locale, hit.slug)} className="glass flex flex-col gap-1 rounded-[14px] px-5 py-4 hover:bg-[var(--glass-hover)]">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink" lang={hit.contentLocale}>
                {hit.title}
              </span>
              {hit.contentLocale !== locale ? <span className="st info">{translate(locale, "portal.thaiBadge")}</span> : null}
              {hit.category ? <span className="text-[13px] text-ink-2">{hit.category.name}</span> : null}
            </span>
            {hit.snippet ? (
              <span className="text-[14px] text-ink-2" lang={hit.contentLocale}>
                {hit.snippet}
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ol>
  );
}
```

In `src/features/search/server.ts`, add `export { SearchResults } from "./components/search-results";`.

`src/app/[locale]/search/page.tsx`:

```tsx
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cleanQuery } from "@/features/articles/server";
import { requestClientIp } from "@/features/auth/client-ip";
import { checkSearchRateLimit, normalizeQuery, searchArticles, SearchResults, type SearchResult } from "@/features/search/server";
import { PortalHeader } from "@/shared/components/portal-header";
import { SearchBox } from "@/shared/components/search-box";
import { FOCUS_RING } from "@/shared/components/ui";
import { isLocale, type Locale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type View = { kind: "empty" } | { kind: "short" } | { kind: "long" } | { kind: "limited" } | { kind: "results"; result: SearchResult };

const readQuery = async (searchParams: Props["searchParams"]) => cleanQuery(await searchParams).q ?? "";

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const checked = normalizeQuery(await readQuery(searchParams));
  const title = checked.ok ? translate(locale, "search.resultsFor", { query: checked.query }) : translate(locale, "search.title");
  return { title: `${title} | ${translate(locale, "site.name")}`, robots: { index: false, follow: true } };
}

/** Spec §8: the page shares the API's per-IP limit, because every search pays for a query embedding (plan decision 14). */
async function load(locale: Locale, raw: string): Promise<View> {
  if (!raw.trim()) return { kind: "empty" };
  const checked = normalizeQuery(raw);
  if (!checked.ok) return { kind: checked.reason };
  const limit = await checkSearchRateLimit(requestClientIp(await headers()));
  if (!limit.allowed) return { kind: "limited" };
  return { kind: "results", result: await searchArticles({ query: checked.query, locale }) };
}

/** /[locale]/search?q= (spec §9): results with the matching passage, or a message when there is nothing to show. */
export default async function SearchPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = makeT(locale);
  const raw = await readQuery(searchParams);
  const view = await load(locale, raw);

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <div className="page-head">
          <div className="head-row">
            <h1>{view.kind === "results" ? t("search.resultsFor", { query: view.result.query }) : t("search.title")}</h1>
          </div>
          <SearchBox locale={locale} defaultValue={raw} className="mt-5" />
        </div>

        <section className="faq" aria-live="polite">
          {view.kind === "empty" ? <p className="text-ink-2">{t("search.empty")}</p> : null}
          {view.kind === "short" ? <p className="text-ink-2">{t("search.tooShort")}</p> : null}
          {view.kind === "long" ? <p className="text-ink-2">{t("search.tooLong")}</p> : null}
          {view.kind === "limited" ? (
            <p role="alert" className="font-semibold text-[var(--tone-red-ink)]">
              {t("search.limited")}
            </p>
          ) : null}
          {view.kind === "results" && view.result.hits.length === 0 ? (
            <div className="flex flex-col items-start gap-3">
              <p className="text-ink-2">{t("search.none", { query: view.result.query })}</p>
              <Link href={`/${locale}`} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
                {t("search.browse")}
              </Link>
            </div>
          ) : null}
          {view.kind === "results" && view.result.hits.length > 0 ? (
            <>
              <p className="mb-3 text-[14px] text-ink-2">
                {t(view.result.hits.length === 1 ? "search.countOne" : "search.count", { count: view.result.hits.length })}
              </p>
              <SearchResults locale={locale} hits={view.result.hits} />
            </>
          ) : null}
        </section>
      </main>
    </>
  );
}
```

In `src/app/[locale]/page.tsx`:
1. Add `import { SearchBox } from "@/shared/components/search-box";` after the PortalHeader import.
2. Change the doc comment to `/** The Portal home: the search box, the categories and the most read articles (spec §9). */`.
3. Inside `<div className="page-head">`, after the `head-row` div, add `<SearchBox locale={locale} className="mt-5" />`.

- [ ] **Step 4: Run unit checks and look at the page**

Run: `npm run check`
Expected: PASS. `messages.test.ts` confirms that every `search.*` key has both languages.

With `npm run dev` (port 3010) and `npm run worker` running, open these pages:
- http://localhost:3010/th: the search box sits under the heading.
- http://localhost:3010/th/search?q=ก: shows "พิมพ์อย่างน้อย 2 ตัวอักษร".
- http://localhost:3010/en/search?q=password: shows results or the no-match message. The language switch keeps `?q=`.

Check that the box and the results look right at 375 px wide (browser pane, mobile preset), and reset the size afterwards.

- [ ] **Step 5: Run the E2E suite**

First make sure `npm run test:db` is not running. Then run: `npm run test:e2e`
Expected: PASS, the 9 existing tests + 2 in `search.spec.ts`.

- [ ] **Step 6: Build**

Run: `NEXT_DIST_DIR=.next-e2e npx next build`
Expected: the build succeeds, and `/[locale]/search` is listed as dynamic (ƒ).

- [ ] **Step 7: Commit**

```bash
git add src/shared/components/search-box.tsx src/shared/lib/i18n/messages/search.ts src/shared/lib/i18n/messages.ts src/features/search 'src/app/[locale]/page.tsx' 'src/app/[locale]/search' e2e/search.spec.ts
git commit -m "feat(portal): search page and search box in two languages

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Spec coverage

| Spec | Where |
|---|---|
| §7 `index-translation` (translationId, idempotent, 3 attempts with back-off) | Task 3 |
| §7 `sweep-pending-index` (every 10 min, PENDING over 5 min) | Task 3 |
| §8 provider interface, `gemini` / `fake`, 768 normalized dimensions, AiUsage | Task 1 |
| §8 indexing steps 1–2: PENDING in the save transaction, queue after commit, sweep as fallback | 1C (step 1), Task 4 (step 2), Task 3 (sweep) |
| §8 indexing step 3: headings, then 2,000 by paragraph, with category and title | Task 2 |
| §8 indexing step 4: embed only new or changed chunks | Task 3 |
| §8 indexing steps 5–6: one transaction, READY and indexedAt; FAILED with error, old chunks kept | Task 3 |
| §8 drafts and deletes remove chunks in the save transaction | 1C (unchanged); Task 3 skips drafts |
| §8 admin index state and the re-index button | Task 4 |
| §8 `searchKnowledge` | Task 5 |
| §8 `searchArticles` steps 1–6 and the constants in one file | Task 5, Task 2 (`constants.ts`) |
| §8 public search API, 30/min per IP in Redis, works without Redis | Task 6 |
| §9 `/[locale]/search`, home search box, admin filter by index state | Tasks 7, 4 |
| §10 embedding failure while indexing: still found by words | Task 3 (FAILED keeps chunks; lexical needs none), Task 5 |
| §10 embedding failure or timeout while searching: words only, logged | Task 5 |
| §10 worker down: web and search still work, jobs wait | Task 3 (enqueue only), Task 5 (lexical works without chunks) |
| §10 Redis down: reads and search work, saves leave PENDING, the sweep catches up | Tasks 3, 4, 6 |
| §11 unit: chunker, hash comparison, RRF | Tasks 2, 3 (hash reuse in db), 5 |
| §11 integration: indexing, chunk deletion on unpublish (1C), hybrid search with a test provider, Thai trigrams (1A) | Tasks 3–6 |
| §11 E2E path 1, search in both languages | Task 7 (the AI draft step is 1E) |
| §12 rows `content-chunker`, `vector-store`, `ai/*`, `embedding.queue` | Tasks 2, 5, 1, 3 |
| §14 `AI_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_TEXT_MODEL` | Task 1 |
| §15 Gemini model ids | Task 1 step 1 |

## After this plan

- Update `docs/superpowers/HANDOFF.md`:
  - "Where things stand": 1D merged, with the new test counts.
  - Remove the "Plan 1D" section and fold its open items into the backlog:
    - `listPublicArticles` clamp
    - `GEMINI_API_KEY` and the model choice
  - Add the 1D facts the next plan needs:
    - `getAi()` and `setAiProviderForTests`
    - `features/search/worker.ts`
    - `npm run index:rebuild` after a provider change
- Plan 1E builds on these pieces:
  - `getAi().generateText` (recorded as `TRANSLATE`)
  - the `defineQueue` pattern of `index-queue.ts`
  - the index flow: an English draft is not indexed until it is published
