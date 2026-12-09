# U-FAQ 1A: Project Skeleton Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running U-FAQ skeleton: Next.js app with Thai/English routing, the full content database schema, a BullMQ worker that sends email, a health endpoint, and Docker Compose for dev and deploy.

**Architecture:** One Next.js 16 app (`web`) plus a separate Node process (`worker`) sharing the same source tree and image. PostgreSQL holds content and vectors; Redis holds queues. Infrastructure code is ported from U-Course-Builder (`/Users/jira/SoftwareDev/U-Course-Builder`, called SRC below) where it has no LMS dependencies.

**Tech Stack:** Next.js 16.4.6, React 19.2.8, TypeScript 5.9, Tailwind 4, Prisma 7.10 + `@prisma/adapter-pg`, PostgreSQL 16 + pgvector + `pg_trgm`, BullMQ 5.71 + ioredis 5.10, nodemailer 10, zod 4, Vitest 4.

**Spec:** `docs/superpowers/specs/2026-12-09-u-faq-1-foundation-design.md` (overview: `docs/superpowers/specs/2026-12-09-u-faq-overview.md`)

## Plan series

Spec 1 is built by six plans, one per build stage in spec section 13. Each later plan is written when the one before it is merged, because its code depends on the files that exist by then.

| Plan | Spec stage | Content |
|---|---|---|
| **1A (this plan)** | 1 | Skeleton, schema, i18n, queue, email, Docker |
| 1B | 2 | better-auth, three login routes, `requireRole`, `admin:create`, login and account pages |
| 1C | 3 | Categories and articles: Admin and Portal, two languages |
| 1D | 4 | AI provider, chunker, indexing job, hybrid search, search page |
| 1E | 5 | AI translation draft |
| 1F | 6 | `/admin/users`, `/admin/settings`, privacy page |

Deviations from spec section 13 stage 1, both deliberate:

- The better-auth tables (`user`, `session`, `account`, `verification`) are created in plan 1B, generated from the better-auth version in use. In this plan `Article.createdById` and `ArticleTranslation.updatedById` are plain nullable text columns; 1B adds the foreign keys.
- `shared/lib/i18n/server.ts` (cookie locale for `/admin`) is added in plan 1B with the first admin page.

## Global Constraints

- Node `>=22.0.0`. Package versions are pinned to SRC's `package.json`; install with the exact version ranges given in each task.
- Docker images: `pgvector/pgvector:pg16`, `redis:7-alpine`, `axllent/mailpit`.
- Dev ports: PostgreSQL `5433`, Redis `6380`, Mailpit SMTP `1026`, Mailpit UI/API `8026`, web `3000`. They differ from SRC's so both projects can run on one machine.
- Locales are exactly `th` and `en`; `th` is the default.
- Every table uses a UUID `id` plus `created_at` and `updated_at`; table and column names are snake_case via `@@map` / `@map`.
- Never run `prisma migrate dev` without `--create-only`. Create migrations with `--create-only`, review the SQL, apply with `prisma migrate deploy`.
- The index `article_chunks_embedding_hnsw` is hand-written SQL that Prisma cannot represent. If a generated migration contains `DROP INDEX "article_chunks_embedding_hnsw"`, delete that line.
- Unit tests (`npm test`) touch no database, Redis, network or SMTP. Tests that need PostgreSQL, Redis or Mailpit are named `*.db.test.ts` and run only with `npm run test:db`.
- Tests import `describe`, `it`, `expect`, `vi` from `vitest` explicitly (no globals).
- Files under `src/shared` never import from `src/features`.
- Commit after every task with the message given in its last step.

---

### Task 1: Project scaffold and tooling

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `vitest.config.ts`, `vitest.setup.ts`, `tests/stubs/server-only.ts`, `.gitignore`, `.nvmrc`, `.env.example`, `public/.gitkeep`
- Create: `src/app/globals.css`, `src/app/layout.tsx`, `src/app/page.tsx` (both replaced in Task 4)
- Create: `src/shared/lib/utils/slug.ts`
- Test: `src/shared/lib/utils/slug.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces: npm scripts `dev`, `build`, `start`, `lint`, `type-check`, `test`, `check`; path alias `@/*` → `src/*`; `generateSlug(title: string): string`

- [ ] **Step 1: Write `package.json`**

```json
{
  "name": "u-faq",
  "version": "0.1.0",
  "private": true,
  "engines": { "node": ">=22.0.0" },
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "eslint",
    "type-check": "tsc --noEmit",
    "test": "vitest run",
    "check": "npm run type-check && npm run lint && npm test"
  }
}
```

- [ ] **Step 2: Install dependencies**

```bash
npm install next@16.4.6 react@19.2.8 react-dom@19.2.8 @next/env@16.1.6 zod@^4.6.7 clsx@^2.1.1 tailwind-merge@^3.5.0 server-only@^0.0.1 tsx@^4.21.0
```

```bash
npm install -D typescript@^5.9.0 @types/node@^22.19.0 @types/react@^19.2.0 @types/react-dom@^19.2.0 tailwindcss@^4.3.3 @tailwindcss/postcss@^4.3.3 eslint@^9.39.0 eslint-config-next@16.1.6 vitest@^4.1.0
```

- [ ] **Step 3: Write the config files**

`.nvmrc`:

```
22
```

`.gitignore`:

```
node_modules
.next
src/generated
.env
.env.*
!.env.example
next-env.d.ts
tsconfig.tsbuildinfo
coverage
test-results
```

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "react-jsx",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", "**/*.mts", ".next/types/**/*.ts", ".next/dev/types/**/*.ts"],
  "exclude": ["node_modules", "vitest.config.ts"]
}
```

`next.config.ts`:

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
};

export default nextConfig;
```

`postcss.config.mjs`:

```js
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
```

`eslint.config.mjs`:

```js
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "src/generated/**", "next-env.d.ts"]),
]);
```

`vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";
import path from "path";

const dbRun = process.env.UFAQ_DB_TESTS === "1";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}"],
    exclude: ["node_modules", ".next", "src/generated", ...(dbRun ? [] : ["**/*.db.test.ts"])],
    setupFiles: ["./vitest.setup.ts", ...(dbRun ? ["./tests/db/env.ts"] : [])],
    fileParallelism: !dbRun,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "server-only": path.resolve(__dirname, "./tests/stubs/server-only.ts"),
    },
  },
});
```

`vitest.setup.ts`:

```ts
// Unit tests must never reach a real Redis: an empty REDIS_URL puts every queue in in-process mode.
// The db run (UFAQ_DB_TESTS=1) sets its own URLs in tests/db/env.ts.
if (process.env.UFAQ_DB_TESTS !== "1") process.env.REDIS_URL = "";
```

`tests/stubs/server-only.ts`:

```ts
// `server-only` throws when imported outside a Next server bundle. Tests alias it to this empty module.
export {};
```

`.env.example`:

```
DATABASE_URL=postgresql://ufaq:ufaq@localhost:5433/ufaq
REDIS_URL=redis://localhost:6380
APP_URL=http://localhost:3000
SMTP_HOST=localhost
SMTP_PORT=1026
SMTP_USER=
SMTP_PASS=
MAIL_FROM=U-FAQ <no-reply@localhost>
```

Then create the empty file `public/.gitkeep` and copy `.env.example` to `.env`.

- [ ] **Step 4: Write the temporary app shell**

`src/app/globals.css`:

```css
@import "tailwindcss";

@theme inline {
  --font-sans: var(--font-sarabun), var(--font-inter), ui-sans-serif, system-ui, sans-serif;
}
```

`src/app/layout.tsx`:

```tsx
import "./globals.css";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
```

`src/app/page.tsx`:

```tsx
export default function Home() {
  return <main className="p-8 text-2xl font-semibold">U-FAQ</main>;
}
```

- [ ] **Step 5: Write the failing test**

`src/shared/lib/utils/slug.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { generateSlug } from "./slug";

describe("generateSlug", () => {
  it("keeps Thai letters and turns spaces into hyphens", () => {
    expect(generateSlug("วิธี รีเซ็ต รหัสผ่าน")).toMatch(/^วิธี-รีเซ็ต-รหัสผ่าน-[a-z0-9]{1,6}$/);
  });

  it("lowercases Latin text and drops punctuation", () => {
    expect(generateSlug("  Hello, World!  ")).toMatch(/^hello-world-[a-z0-9]{1,6}$/);
  });

  it("gives two different slugs for the same title", () => {
    expect(generateSlug("same")).not.toBe(generateSlug("same"));
  });
});
```

- [ ] **Step 6: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL, cannot resolve `./slug`

- [ ] **Step 7: Write the implementation**

SRC's `slug.ts` keeps only `\p{L}` and `\p{N}`, which strips Thai vowel and tone marks (they are `\p{M}`) and turns "วิธี" into "วธ". Do not copy it. Write `src/shared/lib/utils/slug.ts`:

```ts
/**
 * A URL slug: a kebab-case base that keeps letters, combining marks and numbers of every script (Thai vowel and tone
 * marks are combining marks), plus a short random suffix for uniqueness.
 */
export function generateSlug(title: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, "") // keep letters, marks, numbers, spaces, hyphens
    .replace(/[\s_]+/g, "-") // spaces and underscores become hyphens
    .replace(/-+/g, "-") // collapse repeated hyphens
    .replace(/^-|-$/g, ""); // trim leading and trailing hyphens

  const suffix = Math.random().toString(36).substring(2, 8);
  return `${base}-${suffix}`;
}
```

- [ ] **Step 8: Verify everything passes**

Run: `npm run check`
Expected: type-check clean, lint clean, 3 tests pass

Run: `npm run build`
Expected: build succeeds and lists the route `/`

- [ ] **Step 9: Commit**

```bash
git add -A && git commit -m "chore: scaffold Next.js app with lint, type-check and vitest"
```

---

### Task 2: Shared utilities

**Files:**
- Create: `src/shared/types/index.ts`, `src/shared/lib/utils/errors.ts`, `src/shared/lib/env.ts`
- Copy from SRC: `src/shared/lib/infra/logger.ts`, `src/shared/lib/infra/shutdown.ts`, `src/shared/lib/utils/api-response.ts`, `src/shared/lib/utils/text.ts`
- Test: `src/shared/lib/utils/errors.test.ts`, `src/shared/lib/utils/text.test.ts`, `src/shared/lib/env.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `logger.debug|info|warn|error(msg: string, ctx?: Record<string, unknown>)` from `@/shared/lib/infra/logger`
  - `registerShutdownHook(name: string, fn: () => Promise<void> | void): void`, `runShutdownHooks(timeoutMs: number): Promise<{ closed: string[]; failed: string[]; timedOut: string[] }>` from `@/shared/lib/infra/shutdown`
  - `ok(data, init?)`, `okEmpty(init?)`, `okList(data, meta, init?)`, `fail(code, message, status, details?)` from `@/shared/lib/utils/api-response`
  - `AppError`, `errors.{unauthorized,forbidden,notFound,conflict,badRequest,validation,internal}(message?)`, `handleApiError(error: unknown): NextResponse` from `@/shared/lib/utils/errors`
  - `stripHtml(html: string): string` from `@/shared/lib/utils/text`
  - `validateEnv(env?: NodeJS.ProcessEnv): AppEnv` from `@/shared/lib/env`
  - `ApiResponse<T>`, `ApiError`, `PaginationMeta`, `buildPaginationMeta(page, perPage, total)`, `RouteContext<T>` from `@/shared/types`

- [ ] **Step 1: Write the failing tests**

`src/shared/lib/utils/errors.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { errors, handleApiError } from "./errors";

vi.mock("@/shared/lib/infra/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));

describe("handleApiError", () => {
  it("answers a zod error as 422 with one detail per field", async () => {
    const parsed = z.object({ title: z.string().min(1) }).safeParse({ title: "" });
    const res = handleApiError(parsed.error);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details[0].field).toBe("title");
  });

  it("answers an AppError with its own status and code", async () => {
    const res = handleApiError(errors.notFound("ไม่พบบทความ"));
    expect(res.status).toBe(404);
    expect((await res.json()).error).toEqual({ code: "NOT_FOUND", message: "ไม่พบบทความ" });
  });

  it("answers an unknown error as 500 without leaking its message", async () => {
    const res = handleApiError(new Error("connection string with password"));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("password");
  });
});
```

`src/shared/lib/utils/text.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { stripHtml } from "./text";

describe("stripHtml", () => {
  it("removes tags, decodes entities and collapses whitespace", () => {
    expect(stripHtml("<h2>หัวข้อ</h2>\n<p>A &amp; B&nbsp;&lt;c&gt;</p>")).toBe("หัวข้อ A & B <c>");
  });
});
```

`src/shared/lib/env.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { validateEnv } from "./env";

const good = {
  DATABASE_URL: "postgresql://u:p@localhost:5433/ufaq",
  REDIS_URL: "redis://localhost:6380",
  APP_URL: "http://localhost:3000",
  SMTP_HOST: "localhost",
  SMTP_PORT: "1026",
  MAIL_FROM: "U-FAQ <no-reply@localhost>",
} as unknown as NodeJS.ProcessEnv;

describe("validateEnv", () => {
  it("returns the parsed values when everything is set", () => {
    expect(validateEnv(good).SMTP_PORT).toBe(1026);
  });

  it("names every missing variable in one error", () => {
    const partial: Record<string, string | undefined> = { ...good };
    delete partial.REDIS_URL;
    delete partial.MAIL_FROM;
    expect(() => validateEnv(partial as unknown as NodeJS.ProcessEnv)).toThrow(/REDIS_URL.*MAIL_FROM/);
  });

  it("rejects a port that is not a number", () => {
    expect(() => validateEnv({ ...good, SMTP_PORT: "abc" } as unknown as NodeJS.ProcessEnv)).toThrow(/SMTP_PORT/);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test`
Expected: FAIL, cannot resolve `./errors`, `./text`, `./env`

- [ ] **Step 3: Copy the files that port unchanged**

```bash
mkdir -p src/shared/lib/infra src/shared/types
S=/Users/jira/SoftwareDev/U-Course-Builder/src/shared
cp $S/lib/infra/logger.ts src/shared/lib/infra/logger.ts
cp $S/lib/infra/shutdown.ts src/shared/lib/infra/shutdown.ts
cp $S/lib/utils/api-response.ts src/shared/lib/utils/api-response.ts
cp $S/lib/utils/text.ts src/shared/lib/utils/text.ts
```

In `src/shared/lib/infra/shutdown.ts` replace both occurrences of `__ulmsShutdownHooks` with `__ufaqShutdownHooks`.

Open `src/shared/lib/infra/logger.ts` and confirm it has no `import` lines. If it has any, stop and report them instead of porting further.

- [ ] **Step 4: Write `src/shared/types/index.ts`**

```ts
export interface PaginationMeta {
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiError {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Array<{ field: string; message: string }>;
  };
}

export type ApiResult<T> = ApiResponse<T> | ApiError;

export function buildPaginationMeta(page: number, perPage: number, total: number): PaginationMeta {
  return { page, perPage, total, totalPages: Math.ceil(total / perPage) };
}

/** Route context of a Next.js dynamic route handler. */
export type RouteContext<T extends string = "id"> = {
  params: Promise<Record<T, string>>;
};
```

- [ ] **Step 5: Write `src/shared/lib/utils/errors.ts`**

```ts
import type { NextResponse } from "next/server";
import { logger } from "@/shared/lib/infra/logger";
import { fail } from "./api-response";

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public statusCode: number = 400,
    /** machine-readable payload the client acts on (sent as `error.details`) */
    public details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const errors = {
  unauthorized: (message = "กรุณาเข้าสู่ระบบ") => new AppError("UNAUTHORIZED", message, 401),
  forbidden: (message = "ไม่มีสิทธิ์ดำเนินการ") => new AppError("FORBIDDEN", message, 403),
  notFound: (message = "ไม่พบข้อมูล") => new AppError("NOT_FOUND", message, 404),
  conflict: (message = "ข้อมูลซ้ำ") => new AppError("CONFLICT", message, 409),
  badRequest: (message = "คำขอไม่ถูกต้อง") => new AppError("BAD_REQUEST", message, 400),
  validation: (message = "ข้อมูลไม่ถูกต้อง") => new AppError("VALIDATION_ERROR", message, 422),
  internal: (message = "เกิดข้อผิดพลาดภายในระบบ") => new AppError("INTERNAL_ERROR", message, 500),
};

type ZodLike = { issues: Array<{ path: PropertyKey[]; message: string }> };

function isZodError(error: unknown): error is ZodLike {
  return error !== null && typeof error === "object" && Array.isArray((error as { issues?: unknown }).issues);
}

/** Prisma P2023 and Postgres 22P02 both mean "this id is not a uuid": no such row, not a server fault. */
function isMalformedId(error: unknown): boolean {
  if (error === null || typeof error !== "object") return false;
  const e = error as { name?: unknown; code?: unknown; message?: unknown };
  if (e.name === "PrismaClientKnownRequestError" && e.code === "P2023") return true;
  return String(e.name).startsWith("PrismaClient") && String(e.message).includes("22P02");
}

export function handleApiError(error: unknown): NextResponse {
  if (isZodError(error)) {
    return fail(
      "VALIDATION_ERROR",
      "ข้อมูลไม่ถูกต้อง",
      422,
      error.issues.map((issue) => ({ field: issue.path.map(String).join("."), message: issue.message })),
    );
  }

  if (error instanceof AppError) {
    return fail(error.code, error.message, error.statusCode, error.details);
  }

  if (isMalformedId(error)) {
    return fail("NOT_FOUND", "ไม่พบข้อมูล", 404);
  }

  logger.error("Unhandled API error", {
    err: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  return fail("INTERNAL_ERROR", "เกิดข้อผิดพลาดภายในระบบ", 500);
}
```

- [ ] **Step 6: Write `src/shared/lib/env.ts`**

```ts
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  APP_URL: z.string().min(1),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
  MAIL_FROM: z.string().min(1),
});

export type AppEnv = z.infer<typeof schema>;

/** Fail fast with every problem named, instead of one crash per missing variable at first use. */
export function validateEnv(env: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid environment: ${problems.join("; ")}`);
  }
  return parsed.data;
}
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `npm run check`
Expected: type-check clean, lint clean, 10 tests pass

- [ ] **Step 8: Commit**

```bash
git add -A && git commit -m "feat: shared logger, errors, API envelope, text utils and env validation"
```

---

### Task 3: Database schema and migration

**Files:**
- Create: `docker-compose.yml`, `docker/initdb/01-test-db.sql`, `prisma.config.ts`, `prisma/schema.prisma`, `prisma/migrations/<timestamp>_init/migration.sql` (generated, then edited), `src/shared/lib/infra/prisma.ts`, `tests/db/env.ts`, `scripts/test-db.sh`
- Copy from SRC: `src/shared/lib/infra/pg-adapter.mjs`, `src/shared/lib/infra/pg-adapter.d.mts`
- Modify: `package.json` (scripts)
- Test: `tests/db/schema.db.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `prisma` (a `PrismaClient`) from `@/shared/lib/infra/prisma`
  - Prisma models `Category`, `CategoryTranslation`, `Article`, `ArticleTranslation`, `ArticleChunk`, `Setting`, `AiUsage`, `SearchLog`; enums `Locale { th, en }`, `ArticleType { FAQ, GUIDE }`, `ArticleStatus { DRAFT, PUBLISHED }`, `IndexStatus { NONE, PENDING, READY, FAILED }`, `AiFeature { EMBED_DOCUMENT, EMBED_QUERY, TRANSLATE }`, all imported from `@/generated/prisma`
  - Tables `categories`, `category_translations`, `articles`, `article_translations`, `article_chunks`, `settings`, `ai_usage`, `search_logs`
  - npm scripts `db:up`, `db:migrate`, `test:db`
  - Test databases: `UFAQ_TEST_DATABASE_URL` (default `postgresql://ufaq:ufaq@localhost:5433/ufaq_test`), `UFAQ_TEST_REDIS_URL` (default `redis://localhost:6380/15`), `MAILPIT_API` (default `http://localhost:8026`)

- [ ] **Step 1: Write `docker-compose.yml` and the init script**

`docker-compose.yml`:

```yaml
name: u-faq

services:
  db:
    image: pgvector/pgvector:pg16
    restart: unless-stopped
    environment:
      POSTGRES_DB: ufaq
      POSTGRES_USER: ufaq
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-ufaq}
    volumes:
      - db_data:/var/lib/postgresql/data
      - ./docker/initdb:/docker-entrypoint-initdb.d:ro
    ports:
      - "${DB_PORT:-5433}:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ufaq"]
      interval: 5s
      timeout: 5s
      retries: 10

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    volumes:
      - redis_data:/data
    ports:
      - "${REDIS_PORT:-6380}:6379"
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 5s
      retries: 10

  mailpit:
    image: axllent/mailpit
    restart: unless-stopped
    ports:
      - "${MAILPIT_SMTP_PORT:-1026}:1025"
      - "${MAILPIT_UI_PORT:-8026}:8025"

volumes:
  db_data:
  redis_data:
```

`docker/initdb/01-test-db.sql`:

```sql
-- Runs once, when the data volume is first created. The throwaway database of `npm run test:db`.
CREATE DATABASE ufaq_test OWNER ufaq;
```

- [ ] **Step 2: Start the services**

```bash
docker compose up -d --wait
```

Expected: `db`, `redis` healthy and `mailpit` running.

- [ ] **Step 3: Install Prisma and copy the adapter**

```bash
npm install @prisma/client@^7.10.1 @prisma/adapter-pg@^7.10.1 prisma@^7.10.1
```

```bash
S=/Users/jira/SoftwareDev/U-Course-Builder/src/shared/lib/infra
cp $S/pg-adapter.mjs src/shared/lib/infra/pg-adapter.mjs
cp $S/pg-adapter.d.mts src/shared/lib/infra/pg-adapter.d.mts
```

- [ ] **Step 4: Write `prisma.config.ts`**

```ts
import { loadEnvConfig } from "@next/env";
import { defineConfig } from "prisma/config";

// Prisma 7 does not read .env by itself. @next/env never overrides a variable that is already set,
// so `DATABASE_URL=... prisma migrate deploy` (scripts/test-db.sh, Docker) keeps its own value.
loadEnvConfig(process.cwd());

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // No URL at all is allowed: `prisma generate` (postinstall, Docker build) does not need one.
  datasource: {
    ...(process.env.DATABASE_URL ? { url: process.env.DATABASE_URL } : {}),
  },
});
```

- [ ] **Step 5: Write `prisma/schema.prisma`**

```prisma
// U-FAQ — content schema. The better-auth tables are added in plan 1B.

generator client {
  provider = "prisma-client-js"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}

enum Locale {
  th
  en
}

enum ArticleType {
  FAQ
  GUIDE
}

enum ArticleStatus {
  DRAFT
  PUBLISHED
}

enum IndexStatus {
  NONE
  PENDING
  READY
  FAILED
}

enum AiFeature {
  EMBED_DOCUMENT
  EMBED_QUERY
  TRANSLATE
}

model Category {
  id        String   @id @default(uuid()) @db.Uuid
  slug      String   @unique @db.VarChar(100)
  icon      String?  @db.VarChar(50)
  sortOrder Int      @default(0) @map("sort_order")
  isActive  Boolean  @default(true) @map("is_active")
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz()

  translations CategoryTranslation[]
  articles     Article[]

  @@map("categories")
}

model CategoryTranslation {
  id          String   @id @default(uuid()) @db.Uuid
  categoryId  String   @map("category_id") @db.Uuid
  locale      Locale
  name        String   @db.VarChar(255)
  description String?  @db.Text
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt   DateTime @updatedAt @map("updated_at") @db.Timestamptz()

  category Category @relation(fields: [categoryId], references: [id], onDelete: Cascade)

  @@unique([categoryId, locale])
  @@map("category_translations")
}

model Article {
  id               String      @id @default(uuid()) @db.Uuid
  categoryId       String?     @map("category_id") @db.Uuid
  type             ArticleType @default(FAQ)
  sortOrder        Int         @default(0) @map("sort_order")
  viewCount        Int         @default(0) @map("view_count")
  // The question this article was converted from. The foreign key is added with the questions table (spec 2).
  sourceQuestionId String?     @map("source_question_id") @db.Uuid
  // A better-auth user id. The foreign key is added in plan 1B.
  createdById      String?     @map("created_by_id")
  createdAt        DateTime    @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt        DateTime    @updatedAt @map("updated_at") @db.Timestamptz()

  category     Category?            @relation(fields: [categoryId], references: [id], onDelete: SetNull)
  translations ArticleTranslation[]

  @@index([categoryId])
  @@index([type])
  @@map("articles")
}

model ArticleTranslation {
  id          String        @id @default(uuid()) @db.Uuid
  articleId   String        @map("article_id") @db.Uuid
  locale      Locale
  title       String        @db.VarChar(500)
  slug        String        @db.VarChar(255)
  excerpt     String?       @db.VarChar(500)
  content     String        @db.Text // sanitized HTML
  contentText String        @default("") @map("content_text") @db.Text // plain text of `content`, for pg_trgm
  status      ArticleStatus @default(DRAFT)
  publishedAt DateTime?     @map("published_at") @db.Timestamptz()
  aiDrafted   Boolean       @default(false) @map("ai_drafted")
  indexStatus IndexStatus   @default(NONE) @map("index_status")
  indexError  String?       @map("index_error") @db.Text
  indexedAt   DateTime?     @map("indexed_at") @db.Timestamptz()
  // A better-auth user id. The foreign key is added in plan 1B.
  updatedById String?       @map("updated_by_id")
  createdAt   DateTime      @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt   DateTime      @updatedAt @map("updated_at") @db.Timestamptz()

  article Article        @relation(fields: [articleId], references: [id], onDelete: Cascade)
  chunks  ArticleChunk[]

  @@unique([articleId, locale])
  @@unique([locale, slug])
  @@index([locale, status])
  @@index([status, indexStatus])
  @@index([title(ops: raw("gin_trgm_ops"))], type: Gin, map: "article_translations_title_trgm")
  @@index([excerpt(ops: raw("gin_trgm_ops"))], type: Gin, map: "article_translations_excerpt_trgm")
  @@index([contentText(ops: raw("gin_trgm_ops"))], type: Gin, map: "article_translations_content_text_trgm")
  @@map("article_translations")
}

// Rows exist only for PUBLISHED translations. `embedding` has no Prisma type: read and write it with $queryRaw / $executeRaw.
model ArticleChunk {
  id            String                     @id @default(uuid()) @db.Uuid
  translationId String                     @map("translation_id") @db.Uuid
  articleId     String                     @map("article_id") @db.Uuid
  locale        Locale
  chunkIndex    Int                        @map("chunk_index")
  chunkText     String                     @map("chunk_text") @db.Text
  contentHash   String                     @map("content_hash") @db.VarChar(64)
  embedding     Unsupported("vector(768)")
  createdAt     DateTime                   @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt     DateTime                   @updatedAt @map("updated_at") @db.Timestamptz()

  translation ArticleTranslation @relation(fields: [translationId], references: [id], onDelete: Cascade)

  @@unique([translationId, chunkIndex])
  @@index([articleId])
  @@index([locale])
  @@map("article_chunks")
}

model Setting {
  id        String   @id @default(uuid()) @db.Uuid
  key       String   @unique @db.VarChar(100)
  value     Json     @db.JsonB
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz()

  @@map("settings")
}

model AiUsage {
  id           String    @id @default(uuid()) @db.Uuid
  feature      AiFeature
  model        String    @db.VarChar(100)
  inputTokens  Int       @default(0) @map("input_tokens")
  outputTokens Int       @default(0) @map("output_tokens")
  createdAt    DateTime  @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt    DateTime  @updatedAt @map("updated_at") @db.Timestamptz()

  @@index([createdAt])
  @@index([feature, createdAt])
  @@map("ai_usage")
}

// No IP address and no user id: what people search for, never who searched.
model SearchLog {
  id          String   @id @default(uuid()) @db.Uuid
  query       String   @db.VarChar(200)
  locale      Locale
  resultCount Int      @map("result_count")
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt   DateTime @updatedAt @map("updated_at") @db.Timestamptz()

  @@index([createdAt])
  @@map("search_logs")
}
```

- [ ] **Step 6: Generate the migration without applying it**

```bash
npx prisma migrate dev --name init --create-only
```

Expected: a new folder `prisma/migrations/<timestamp>_init/` holding `migration.sql`. Nothing is applied yet.

- [ ] **Step 7: Edit the generated `migration.sql`**

Add these lines at the very top of the file, before the first `CREATE TYPE`:

```sql
-- pgvector: the `vector` column type. pg_trgm: trigram search over Thai and English text.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
```

Add these lines at the very end of the file:

```sql
-- Hand-written: Prisma cannot declare an index on an Unsupported column. Never drop it in a later migration.
CREATE INDEX "article_chunks_embedding_hnsw" ON "article_chunks" USING hnsw ("embedding" vector_cosine_ops);
```

Confirm the generated body contains three lines of the form `CREATE INDEX "article_translations_..._trgm" ON "article_translations" USING GIN (... gin_trgm_ops);`. If it does not, stop and report the generated SQL.

- [ ] **Step 8: Write `src/shared/lib/infra/prisma.ts`**

```ts
import { PrismaClient } from "@/generated/prisma";
import { createPgAdapter } from "./pg-adapter.mjs";

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined };

function createPrismaClient() {
  return new PrismaClient({
    adapter: createPgAdapter(process.env.DATABASE_URL),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
```

- [ ] **Step 9: Add the scripts and the db test harness**

In `package.json`, add to `scripts`:

```json
"db:up": "docker compose up -d --wait",
"db:migrate": "prisma migrate deploy",
"test:db": "sh scripts/test-db.sh",
"postinstall": "prisma generate"
```

`scripts/test-db.sh`:

```sh
#!/bin/sh
# Applies the migrations to the throwaway database, then runs the *.db.test.ts files against it.
set -e
export DATABASE_URL="${UFAQ_TEST_DATABASE_URL:-postgresql://ufaq:ufaq@localhost:5433/ufaq_test}"
npx prisma migrate deploy
UFAQ_DB_TESTS=1 npx vitest run .db.test.ts "$@"
```

`tests/db/env.ts`:

```ts
/**
 * Setup of the *.db.test.ts run (UFAQ_DB_TESTS=1). Points every client at the THROWAWAY database, Redis and Mailpit
 * before any module reads them. A database whose name does not contain "test" is refused, so a mistyped URL can never
 * truncate the dev database.
 */
const db = process.env.UFAQ_TEST_DATABASE_URL ?? "postgresql://ufaq:ufaq@localhost:5433/ufaq_test";
const dbName = new URL(db).pathname.slice(1);
if (!dbName.includes("test")) {
  throw new Error(`Refusing to run db tests against "${dbName}": the database name must contain "test"`);
}

process.env.DATABASE_URL = db;
process.env.REDIS_URL = process.env.UFAQ_TEST_REDIS_URL ?? "redis://localhost:6380/15";
process.env.MAILPIT_API ??= "http://localhost:8026";
process.env.SMTP_HOST = "localhost";
process.env.SMTP_PORT = process.env.MAILPIT_SMTP_PORT ?? "1026";
process.env.SMTP_USER = "";
process.env.SMTP_PASS = "";
process.env.MAIL_FROM = "U-FAQ Test <test@localhost>";
process.env.APP_URL ??= "http://localhost:3000";
```

- [ ] **Step 10: Write the failing db test**

`tests/db/schema.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/infra/prisma";

const TABLES = [
  "article_chunks",
  "article_translations",
  "articles",
  "category_translations",
  "categories",
  "settings",
  "ai_usage",
  "search_logs",
];

/** A 768-dimension unit vector along axis `axis`, as a pgvector literal. */
function unitVector(axis: number): string {
  return `[${Array.from({ length: 768 }, (_, i) => (i === axis ? 1 : 0)).join(",")}]`;
}

async function createThaiArticle(title: string) {
  const article = await prisma.article.create({ data: { type: "FAQ" } });
  const translation = await prisma.articleTranslation.create({
    data: {
      articleId: article.id,
      locale: "th",
      title,
      slug: `slug-${article.id}`,
      content: `<p>${title}</p>`,
      contentText: title,
      status: "PUBLISHED",
    },
  });
  return { article, translation };
}

async function insertChunk(translationId: string, articleId: string, chunkIndex: number, axis: number) {
  await prisma.$executeRaw`
    INSERT INTO article_chunks (id, translation_id, article_id, locale, chunk_index, chunk_text, content_hash, embedding, updated_at)
    VALUES (gen_random_uuid(), ${translationId}::uuid, ${articleId}::uuid, 'th'::"Locale", ${chunkIndex},
            ${`chunk ${chunkIndex}`}, ${`hash-${chunkIndex}`}, ${unitVector(axis)}::vector, now())`;
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(", ")} CASCADE`);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("database schema", () => {
  it("builds trigrams from Thai text (fails when the database ctype is C)", async () => {
    const rows = await prisma.$queryRaw<{ n: number }[]>`SELECT cardinality(show_trgm('รหัสผ่าน')) AS n`;
    expect(rows[0].n).toBeGreaterThan(0);
  });

  it("ranks a Thai title that contains the query above an unrelated one", async () => {
    const hit = await createThaiArticle("วิธีรีเซ็ตรหัสผ่าน");
    const miss = await createThaiArticle("ตารางเวลาเปิดทำการ");
    const rows = await prisma.$queryRaw<{ id: string; score: number }[]>`
      SELECT id, word_similarity('รหัสผ่าน', title) AS score FROM article_translations ORDER BY score DESC`;
    expect(rows[0].id).toBe(hit.translation.id);
    expect(rows[0].score).toBeGreaterThan(0.5);
    expect(rows.find((r) => r.id === miss.translation.id)!.score).toBeLessThan(0.3);
  });

  it("returns the nearest chunk by cosine distance", async () => {
    const { article, translation } = await createThaiArticle("บทความ");
    await insertChunk(translation.id, article.id, 0, 0);
    await insertChunk(translation.id, article.id, 1, 1);
    const rows = await prisma.$queryRaw<{ chunk_index: number; similarity: number }[]>`
      SELECT chunk_index, 1 - (embedding <=> ${unitVector(1)}::vector) AS similarity
      FROM article_chunks ORDER BY embedding <=> ${unitVector(1)}::vector LIMIT 1`;
    expect(rows[0].chunk_index).toBe(1);
    expect(rows[0].similarity).toBeCloseTo(1, 5);
  });

  it("has the hand-written HNSW index and the three trigram indexes", async () => {
    const rows = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE tablename IN ('article_chunks', 'article_translations')`;
    const names = rows.map((r) => r.indexname);
    expect(names).toEqual(
      expect.arrayContaining([
        "article_chunks_embedding_hnsw",
        "article_translations_title_trgm",
        "article_translations_excerpt_trgm",
        "article_translations_content_text_trgm",
      ]),
    );
  });

  it("deletes a translation's chunks with the translation", async () => {
    const { article, translation } = await createThaiArticle("บทความ");
    await insertChunk(translation.id, article.id, 0, 0);
    await prisma.articleTranslation.delete({ where: { id: translation.id } });
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM article_chunks`;
    expect(Number(rows[0].n)).toBe(0);
  });

  it("refuses a second translation of the same article in the same language", async () => {
    const { article } = await createThaiArticle("บทความ");
    await expect(
      prisma.articleTranslation.create({
        data: { articleId: article.id, locale: "th", title: "ซ้ำ", slug: "another-slug", content: "" },
      }),
    ).rejects.toThrow();
  });

  it("sets an article's category to null when the category is deleted", async () => {
    const category = await prisma.category.create({ data: { slug: "general" } });
    const article = await prisma.article.create({ data: { categoryId: category.id } });
    await prisma.category.delete({ where: { id: category.id } });
    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).categoryId).toBeNull();
  });
});
```

- [ ] **Step 11: Run the db tests to verify they pass**

```bash
npx prisma generate
```

```bash
npm run test:db
```

Expected: `prisma migrate deploy` applies `<timestamp>_init` to `ufaq_test`, then 7 tests pass.

If the first test fails with `n` equal to 0, the database was created with ctype `C`. Stop and report it: the image or its locale settings must change before any search work.

- [ ] **Step 12: Apply the migration to the dev database and run the full check**

```bash
npm run db:migrate
```

Expected: `<timestamp>_init` applied to `ufaq`.

Run: `npm run check`
Expected: type-check clean, lint clean, 10 unit tests pass (the db test is not part of this run)

- [ ] **Step 13: Commit**

```bash
git add -A && git commit -m "feat: content schema with pgvector and trigram indexes, db test harness"
```

---

### Task 4: Two-language routing

**Files:**
- Create: `src/shared/lib/i18n/config.ts`, `src/shared/lib/i18n/messages.ts`, `src/shared/lib/i18n/messages/core.ts`, `src/proxy.ts`, `src/app/[locale]/layout.tsx`, `src/app/[locale]/page.tsx`
- Copy from SRC: `src/shared/lib/i18n/translate.ts`, `src/shared/lib/i18n/client.tsx`
- Delete: `src/app/layout.tsx`, `src/app/page.tsx`
- Test: `src/shared/lib/i18n/config.test.ts`, `src/shared/lib/i18n/translate.test.ts`, `src/shared/lib/i18n/messages.test.ts`, `src/proxy.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `LOCALES`, `type Locale = "th" | "en"`, `DEFAULT_LOCALE`, `LOCALE_COOKIE = "NEXT_LOCALE"`, `isLocale(v: string): v is Locale`, `asLocale(v): Locale`, `negotiateLocale(cookie: string | null | undefined, acceptLanguage: string | null | undefined): Locale` from `@/shared/lib/i18n/config`
  - `translate(locale, key, params?)`, `makeT(locale): TFunction`, `hasMessage(key)` from `@/shared/lib/i18n/translate`
  - `I18nProvider`, `useLocale()`, `useT()` from `@/shared/lib/i18n/client`
  - `UI_MESSAGES: Record<string, Record<Locale, string>>` from `@/shared/lib/i18n/messages`; message keys `site.name`, `site.tagline`, `lang.th`, `lang.en`, `email.test.subject`, `email.test.body`
  - Routes `/` (redirects to `/th` or `/en`), `/th`, `/en`

- [ ] **Step 1: Write the failing tests**

`src/shared/lib/i18n/config.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { isLocale, negotiateLocale } from "./config";

describe("negotiateLocale", () => {
  it("prefers a valid cookie over the header", () => {
    expect(negotiateLocale("en", "th-TH,th;q=0.9")).toBe("en");
  });

  it("ignores a cookie that is not a supported locale", () => {
    expect(negotiateLocale("fr", "en-US,en;q=0.9")).toBe("en");
  });

  it("picks the supported language with the highest q", () => {
    expect(negotiateLocale(null, "fr;q=0.9,en;q=0.8,th;q=0.7")).toBe("en");
    expect(negotiateLocale(null, "en;q=0.5,th")).toBe("th");
  });

  it("falls back to Thai when nothing matches", () => {
    expect(negotiateLocale(undefined, "fr-FR,de;q=0.8")).toBe("th");
    expect(negotiateLocale(undefined, null)).toBe("th");
  });
});

describe("isLocale", () => {
  it("accepts th and en only", () => {
    expect(isLocale("th")).toBe(true);
    expect(isLocale("en")).toBe(true);
    expect(isLocale("admin")).toBe(false);
  });
});
```

`src/shared/lib/i18n/translate.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { makeT, translate } from "./translate";

describe("translate", () => {
  it("returns the message of the requested locale", () => {
    expect(translate("th", "lang.en")).toBe("English");
    expect(translate("en", "lang.th")).toBe("ไทย");
  });

  it("fills {name} placeholders", () => {
    expect(makeT("en")("email.test.body", { siteName: "U-FAQ" })).toContain("U-FAQ");
  });

  it("returns the key itself when the key is unknown", () => {
    expect(translate("en", "no.such.key")).toBe("no.such.key");
  });
});
```

`src/shared/lib/i18n/messages.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { UI_MESSAGES } from "./messages";

describe("UI_MESSAGES", () => {
  it("has a non-empty Thai and English text for every key", () => {
    const incomplete = Object.entries(UI_MESSAGES)
      .filter(([, message]) => !message.th?.trim() || !message.en?.trim())
      .map(([key]) => key);
    expect(incomplete).toEqual([]);
  });
});
```

`src/proxy.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

function request(headers: Record<string, string>) {
  return new NextRequest("http://localhost:3000/", { headers });
}

describe("proxy", () => {
  it("sends / to the language of the cookie", () => {
    const res = proxy(request({ cookie: "NEXT_LOCALE=en", "accept-language": "th" }));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/en");
  });

  it("sends / to the language of Accept-Language when there is no cookie", () => {
    expect(proxy(request({ "accept-language": "en-US,en;q=0.9" })).headers.get("location")).toBe("http://localhost:3000/en");
  });

  it("sends / to Thai by default", () => {
    expect(proxy(request({})).headers.get("location")).toBe("http://localhost:3000/th");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test`
Expected: FAIL, cannot resolve `./config`, `./translate`, `./messages`, `./proxy`

- [ ] **Step 3: Write `src/shared/lib/i18n/config.ts`**

```ts
/**
 * App-wide i18n config (Thai / English).
 *
 * The Portal carries the locale in the URL (`/th/...`, `/en/...`). `/` is redirected by src/proxy.ts using
 * `negotiateLocale`. The Admin area reads the NEXT_LOCALE cookie instead (plan 1B).
 */
export const LOCALES = ["th", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "th";
export const LOCALE_COOKIE = "NEXT_LOCALE";

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

/** Narrow an arbitrary string to a supported Locale (falls back to the default). */
export function asLocale(value: string | undefined | null): Locale {
  return value && isLocale(value) ? value : DEFAULT_LOCALE;
}

/** The language for a visitor with no locale in the URL: the cookie, then Accept-Language by q, then Thai. */
export function negotiateLocale(cookie: string | undefined | null, acceptLanguage: string | undefined | null): Locale {
  if (cookie && isLocale(cookie)) return cookie;
  if (!acceptLanguage) return DEFAULT_LOCALE;

  const ranked = acceptLanguage
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { lang: tag.toLowerCase().split("-")[0], q: q === undefined ? 1 : Number(q) };
    })
    .filter((entry) => !Number.isNaN(entry.q))
    .sort((a, b) => b.q - a.q);

  for (const { lang } of ranked) {
    if (isLocale(lang)) return lang;
  }
  return DEFAULT_LOCALE;
}
```

- [ ] **Step 4: Write the message dictionary**

`src/shared/lib/i18n/messages/core.ts`:

```ts
import type { Message } from "../messages";

export const MESSAGES: Record<string, Message> = {
  "site.name": { th: "ศูนย์ช่วยเหลือ U-FAQ", en: "U-FAQ Help Center" },
  "site.tagline": { th: "ค้นหาคู่มือและคำถามที่พบบ่อย", en: "Search guides and frequently asked questions" },
  "lang.th": { th: "ไทย", en: "ไทย" },
  "lang.en": { th: "English", en: "English" },
  "email.test.subject": { th: "อีเมลทดสอบจาก {siteName}", en: "Test email from {siteName}" },
  "email.test.body": {
    th: "ถ้าคุณได้รับอีเมลฉบับนี้ แสดงว่าระบบส่งอีเมลของ {siteName} ทำงานถูกต้อง",
    en: "If you received this message, outgoing email from {siteName} is working.",
  },
};
```

`src/shared/lib/i18n/messages.ts`:

```ts
import type { Locale } from "./config";
import { MESSAGES as core } from "./messages/core";

/**
 * UI message dictionary (Thai / English): the one source of system UI strings. Not for content (articles, categories),
 * which lives in the database per language.
 *
 * One slice per area under ./messages/. Keys are globally unique: prefix every key with its area, because a duplicate
 * key across slices would silently last-win here.
 */
export type Message = Record<Locale, string>;

export const UI_MESSAGES: Record<string, Message> = {
  ...core,
};
```

- [ ] **Step 5: Copy the translator and the client provider**

```bash
S=/Users/jira/SoftwareDev/U-Course-Builder/src/shared/lib/i18n
cp $S/translate.ts src/shared/lib/i18n/translate.ts
cp $S/client.tsx src/shared/lib/i18n/client.tsx
```

- [ ] **Step 6: Write `src/proxy.ts`**

```ts
import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_COOKIE, negotiateLocale } from "@/shared/lib/i18n/config";

/** `/` has no language: send the visitor to `/th` or `/en`. Every other path already carries its locale. */
export function proxy(request: NextRequest) {
  const locale = negotiateLocale(request.cookies.get(LOCALE_COOKIE)?.value, request.headers.get("accept-language"));
  return NextResponse.redirect(new URL(`/${locale}`, request.url));
}

export const config = { matcher: ["/"] };
```

- [ ] **Step 7: Replace the temporary app shell**

Delete `src/app/layout.tsx` and `src/app/page.tsx`.

`src/app/[locale]/layout.tsx`:

```tsx
import type { Metadata } from "next";
import { Inter, Sarabun } from "next/font/google";
import { notFound } from "next/navigation";
import "../globals.css";
import { LOCALES, isLocale } from "@/shared/lib/i18n/config";
import { I18nProvider } from "@/shared/lib/i18n/client";
import { translate } from "@/shared/lib/i18n/translate";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const sarabun = Sarabun({
  variable: "--font-sarabun",
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

// Only /th and /en exist under this segment: any other first segment is a 404 without rendering this layout.
export const dynamicParams = false;

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: translate(locale, "site.name"), description: translate(locale, "site.tagline") };
}

/** The root layout of the Portal: there is no src/app/layout.tsx, so `<html lang>` can follow the URL. */
export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  return (
    <html lang={locale}>
      <body className={`${inter.variable} ${sarabun.variable} font-sans antialiased`}>
        <I18nProvider locale={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
```

`src/app/[locale]/page.tsx`:

```tsx
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale, type Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

export default async function PortalHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const t = makeT(locale);
  const other: Locale = locale === "th" ? "en" : "th";

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-3xl font-semibold">{t("site.name")}</h1>
      <p className="mt-2 text-neutral-600">{t("site.tagline")}</p>
      <Link href={`/${other}`} hrefLang={other} className="mt-6 inline-block underline">
        {t(`lang.${other}`)}
      </Link>
    </main>
  );
}
```

- [ ] **Step 8: Run the tests to verify they pass**

Run: `npm run check`
Expected: type-check clean, lint clean, 22 tests pass

Run: `npm run build`
Expected: build succeeds and lists `/th` and `/en` under `/[locale]`

- [ ] **Step 9: Check the routes in a running server**

Start `npm run dev`, then in another shell:

```bash
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://localhost:3000/
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" -H "Accept-Language: en-US" http://localhost:3000/
curl -s http://localhost:3000/en | grep -o '<html lang="[a-z]*"'
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/fr
```

Expected, in order: `307 http://localhost:3000/th`, `307 http://localhost:3000/en`, `<html lang="en"`, `404`. Stop the dev server.

- [ ] **Step 10: Commit**

```bash
git add -A && git commit -m "feat: Thai/English locale routing and UI message dictionary"
```

---

### Task 5: Redis and the queue helper

**Files:**
- Copy from SRC: `src/shared/lib/infra/redis.ts`, `src/shared/lib/infra/queue/define-queue.ts`
- Test: `src/shared/lib/infra/queue/define-queue.test.ts`, `tests/db/queue.db.test.ts`

**Interfaces:**
- Consumes: `logger` (Task 2), `registerShutdownHook`, `runShutdownHooks` (Task 2)
- Produces:
  - `redis: Redis | null`, `bullConnection`, `createBullConnection(url?)` from `@/shared/lib/infra/redis`. `redis` is `null` when `REDIS_URL` is empty.
  - `defineQueue<T>(def: { name: string; defaultJobOptions?: DefaultJobOptions }): QueueHandle<T>` from `@/shared/lib/infra/queue/define-queue`, where the handle has:
    - `enqueue(data: T, spec: { jobName: string; jobId?: string; skipIfBusy?: boolean; jobOptions?: JobsOptions; inline: { key?: string; dedupe?: boolean; run: () => Promise<unknown>; onError: (err: unknown) => unknown } | { unavailable: () => Error } }): Promise<{ status: "queued"; job: Job<T> } | { status: "busy" } | { status: "inline" }>`
    - `startWorker(def: { shutdownName: string; options: { concurrency?: number }; process: (job: Job<T>) => Promise<unknown>; onFailed?: (job: Job<T> | undefined, err: Error) => unknown; logs?: { noRedis?: [string]; started?: [string] } }): void`
  - `defineSchedule(def)` from the same module (used by plan 1D for `sweep-pending-index`)
  - Without Redis, `enqueue` runs `inline.run()` in the calling process and returns `{ status: "inline" }`. This is the mode of every unit test.

- [ ] **Step 1: Write the failing unit test**

`src/shared/lib/infra/queue/define-queue.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { defineQueue } from "./define-queue";

describe("defineQueue without Redis (unit-test mode)", () => {
  it("runs the job in process and reports it as inline", async () => {
    const queue = defineQueue<{ n: number }>({ name: "test-inline-run" });
    const run = vi.fn().mockResolvedValue(undefined);

    const outcome = await queue.enqueue({ n: 1 }, { jobName: "t", inline: { run, onError: vi.fn() } });

    expect(outcome.status).toBe("inline");
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce());
  });

  it("hands a thrown error to onError instead of rejecting enqueue", async () => {
    const queue = defineQueue<{ n: number }>({ name: "test-inline-error" });
    const boom = new Error("boom");
    const onError = vi.fn();

    await queue.enqueue({ n: 1 }, { jobName: "t", inline: { run: () => Promise.reject(boom), onError } });

    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(boom));
  });

  it("answers busy for a second job with the same key while the first is running", async () => {
    const queue = defineQueue<{ n: number }>({ name: "test-inline-dedupe" });
    let release!: () => void;
    const first = new Promise<void>((resolve) => { release = resolve; });
    const spec = (run: () => Promise<unknown>) => ({ jobName: "t", inline: { key: "same", dedupe: true, run, onError: vi.fn() } });

    expect((await queue.enqueue({ n: 1 }, spec(() => first))).status).toBe("inline");
    expect((await queue.enqueue({ n: 2 }, spec(() => Promise.resolve()))).status).toBe("busy");

    release();
    await vi.waitFor(() => expect(queue.isRunningInline("same")).toBe(false));
  });

  it("does not start a worker", () => {
    const queue = defineQueue<{ n: number }>({ name: "test-inline-worker" });
    const process = vi.fn();
    expect(() => queue.startWorker({ shutdownName: "test-worker", options: { concurrency: 1 }, process })).not.toThrow();
    expect(process).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL, cannot resolve `./define-queue`

- [ ] **Step 3: Install and copy**

```bash
npm install bullmq@^5.71.0 ioredis@^5.10.1
```

```bash
S=/Users/jira/SoftwareDev/U-Course-Builder/src/shared/lib/infra
mkdir -p src/shared/lib/infra/queue
cp $S/redis.ts src/shared/lib/infra/redis.ts
cp $S/queue/define-queue.ts src/shared/lib/infra/queue/define-queue.ts
```

Both files import only `ioredis`, `bullmq`, `@/shared/lib/infra/logger`, `@/shared/lib/infra/redis` and `@/shared/lib/infra/shutdown`. Confirm that with:

```bash
grep -n "^import" src/shared/lib/infra/redis.ts src/shared/lib/infra/queue/define-queue.ts
```

If any other import appears, stop and report it.

- [ ] **Step 4: Run the unit test to verify it passes**

Run: `npm run check`
Expected: type-check clean, lint clean, 26 tests pass

- [ ] **Step 5: Write the Redis integration test**

`tests/db/queue.db.test.ts`:

```ts
import { afterAll, describe, expect, it, vi } from "vitest";
import { defineQueue } from "@/shared/lib/infra/queue/define-queue";
import { runShutdownHooks } from "@/shared/lib/infra/shutdown";

afterAll(async () => {
  await runShutdownHooks(5_000);
});

describe("defineQueue with Redis", () => {
  it("queues the job and a worker processes it", async () => {
    const queue = defineQueue<{ n: number }>({ name: `test-redis-${Date.now()}` });
    const seen: number[] = [];
    const inlineRun = vi.fn();

    queue.startWorker({
      shutdownName: "test-redis-worker",
      options: { concurrency: 1 },
      process: async (job) => { seen.push(job.data.n); },
    });
    const outcome = await queue.enqueue({ n: 42 }, { jobName: "t", inline: { run: inlineRun, onError: vi.fn() } });

    expect(outcome.status).toBe("queued");
    await vi.waitFor(() => expect(seen).toEqual([42]), { timeout: 10_000, interval: 100 });
    expect(inlineRun).not.toHaveBeenCalled();
  });

  it("retries a failing job up to its attempts", async () => {
    const queue = defineQueue<{ n: number }>({
      name: `test-redis-retry-${Date.now()}`,
      defaultJobOptions: { attempts: 3, backoff: { type: "fixed", delay: 50 } },
    });
    let calls = 0;

    queue.startWorker({
      shutdownName: "test-redis-retry-worker",
      options: { concurrency: 1 },
      process: async () => {
        calls += 1;
        if (calls < 3) throw new Error("not yet");
      },
    });
    await queue.enqueue({ n: 1 }, { jobName: "t", inline: { run: vi.fn(), onError: vi.fn() } });

    await vi.waitFor(() => expect(calls).toBe(3), { timeout: 10_000, interval: 100 });
  });
});
```

- [ ] **Step 6: Run the db tests**

Run: `npm run test:db`
Expected: 9 tests pass (7 schema, 2 queue)

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "feat: Redis client and BullMQ queue helper"
```

---

### Task 6: Email and the worker process

**Files:**
- Create: `src/shared/lib/email/templates.ts`, `src/shared/lib/email/mailer.ts`, `src/shared/lib/email/email.queue.ts`, `worker.ts`, `scripts/mail-test.ts`
- Modify: `package.json` (scripts)
- Test: `src/shared/lib/email/templates.test.ts`, `src/shared/lib/email/mailer.test.ts`, `src/shared/lib/email/email.queue.test.ts`, `tests/db/email.db.test.ts`

**Interfaces:**
- Consumes: `defineQueue` (Task 5), `logger`, `runShutdownHooks`, `validateEnv` (Task 2), `makeT`, `Locale` (Task 4)
- Produces:
  - `type EmailSpec = { template: "test"; vars: { siteName: string } }` (a union that later plans extend with one member per template), `renderEmail(spec: EmailSpec, locale: Locale): { subject: string; html: string; text: string }` from `@/shared/lib/email/templates`
  - `sendMail(message: { to: string; subject: string; html: string; text: string }): Promise<void>`, `SmtpNotConfiguredError` from `@/shared/lib/email/mailer`
  - `type SendEmailJob = EmailSpec & { to: string; locale: Locale }`, `enqueueEmail(job: SendEmailJob): Promise<void>`, `processEmailJob(job: SendEmailJob): Promise<void>`, `startEmailWorker(): void` from `@/shared/lib/email/email.queue`
  - npm scripts `worker`, `mail:test`
  - Queue name `send-email`: 3 attempts, exponential backoff starting at 5 seconds

- [ ] **Step 1: Write the failing unit tests**

`src/shared/lib/email/templates.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { renderEmail } from "./templates";

describe("renderEmail", () => {
  it("renders the test template in Thai and English", () => {
    const th = renderEmail({ template: "test", vars: { siteName: "U-FAQ" } }, "th");
    const en = renderEmail({ template: "test", vars: { siteName: "U-FAQ" } }, "en");
    expect(th.subject).toBe("อีเมลทดสอบจาก U-FAQ");
    expect(en.subject).toBe("Test email from U-FAQ");
    expect(en.text).toContain("outgoing email from U-FAQ is working");
    expect(en.html).toContain('<html lang="en">');
  });

  it("escapes HTML in variables", () => {
    const out = renderEmail({ template: "test", vars: { siteName: "<script>x</script>" } }, "en");
    expect(out.html).not.toContain("<script>");
    expect(out.html).toContain("&lt;script&gt;");
  });
});
```

`src/shared/lib/email/mailer.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock is hoisted above the imports, so the mocks it uses must be created with vi.hoisted.
const { sendMailMock, createTransport } = vi.hoisted(() => {
  const sendMailMock = vi.fn(async () => ({ messageId: "1" }));
  return { sendMailMock, createTransport: vi.fn(() => ({ sendMail: sendMailMock })) };
});
vi.mock("nodemailer", () => ({ default: { createTransport } }));

import { SmtpNotConfiguredError, sendMail } from "./mailer";

const message = { to: "reader@example.com", subject: "s", html: "<p>h</p>", text: "h" };
const saved = { ...process.env };

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SMTP_HOST = "smtp.example.com";
  process.env.SMTP_PORT = "587";
  process.env.SMTP_USER = "";
  process.env.SMTP_PASS = "";
  process.env.MAIL_FROM = "U-FAQ <no-reply@example.com>";
});

afterEach(() => {
  process.env = { ...saved };
});

describe("sendMail", () => {
  it("sends through the configured host with the configured sender", async () => {
    await sendMail(message);
    expect(createTransport).toHaveBeenCalledWith({ host: "smtp.example.com", port: 587, secure: false });
    expect(sendMailMock).toHaveBeenCalledWith({ from: "U-FAQ <no-reply@example.com>", ...message });
  });

  it("authenticates only when both user and password are set", async () => {
    process.env.SMTP_USER = "user";
    process.env.SMTP_PASS = "pass";
    await sendMail(message);
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ auth: { user: "user", pass: "pass" } }));
  });

  it("uses implicit TLS on port 465", async () => {
    process.env.SMTP_PORT = "465";
    await sendMail(message);
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ port: 465, secure: true }));
  });

  it("throws instead of pretending to send when SMTP is not configured", async () => {
    process.env.SMTP_HOST = "";
    await expect(sendMail(message)).rejects.toBeInstanceOf(SmtpNotConfiguredError);
    expect(sendMailMock).not.toHaveBeenCalled();
  });
});
```

`src/shared/lib/email/email.queue.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock is hoisted above the imports, so the mocks it uses must be created with vi.hoisted.
const { sendMail, loggerError } = vi.hoisted(() => ({
  sendMail: vi.fn(async (_message: unknown) => undefined),
  loggerError: vi.fn(),
}));
vi.mock("./mailer", () => ({ sendMail }));
vi.mock("@/shared/lib/infra/logger", () => ({ logger: { error: loggerError, info: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));

import { enqueueEmail } from "./email.queue";

const job = { to: "reader@example.com", template: "test", vars: { siteName: "U-FAQ" }, locale: "en" } as const;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("enqueueEmail without Redis (unit-test mode)", () => {
  it("renders the template and sends it in process", async () => {
    await enqueueEmail(job);
    await vi.waitFor(() => expect(sendMail).toHaveBeenCalledOnce());
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "reader@example.com", subject: "Test email from U-FAQ" }),
    );
    expect(loggerError).not.toHaveBeenCalled();
  });

  it("logs a failed send and does not reject", async () => {
    sendMail.mockRejectedValueOnce(new Error("smtp down"));
    await expect(enqueueEmail(job)).resolves.toBeUndefined();
    await vi.waitFor(() => expect(loggerError).toHaveBeenCalledOnce());
    expect(loggerError.mock.calls[0][1]).toMatchObject({ template: "test", err: "smtp down" });
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test`
Expected: FAIL, cannot resolve `./templates`, `./mailer`, `./email.queue`

- [ ] **Step 3: Install nodemailer**

```bash
npm install nodemailer@^10.3.1
```

```bash
npm install -D @types/nodemailer@^7.0.11
```

- [ ] **Step 4: Write `src/shared/lib/email/templates.ts`**

```ts
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

/** One member per template. A plan that adds an email adds a member here and a `case` in renderEmail. */
export type EmailSpec = { template: "test"; vars: { siteName: string } };

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** `subject` and every paragraph are plain text: they are escaped here, once. */
function compose(locale: Locale, subject: string, paragraphs: string[]): RenderedEmail {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`).join("");
  const html =
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>` +
    `<body style="font-family:Sarabun,Arial,sans-serif;font-size:16px;line-height:1.6;color:#1f2937">` +
    `<div style="max-width:560px;margin:0 auto;padding:24px">${body}</div></body></html>`;
  return { subject, html, text: paragraphs.join("\n\n") };
}

export function renderEmail(spec: EmailSpec, locale: Locale): RenderedEmail {
  const t = makeT(locale);
  switch (spec.template) {
    case "test":
      return compose(locale, t("email.test.subject", spec.vars), [t("email.test.body", spec.vars)]);
  }
}
```

- [ ] **Step 5: Write `src/shared/lib/email/mailer.ts`**

```ts
import nodemailer from "nodemailer";

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Retrying does not help: the deployment has no SMTP host or no sender address. */
export class SmtpNotConfiguredError extends Error {
  constructor() {
    super("SMTP is not configured: set SMTP_HOST and MAIL_FROM");
    this.name = "SmtpNotConfiguredError";
  }
}

/** Sends one message. Throws on any failure, so a caller that counts sent mail never counts one that did not leave. */
export async function sendMail(message: MailMessage): Promise<void> {
  const host = process.env.SMTP_HOST;
  const from = process.env.MAIL_FROM;
  if (!host || !from) throw new SmtpNotConfiguredError();

  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    ...(user && pass ? { auth: { user, pass } } : {}),
  });
  await transporter.sendMail({ from, ...message });
}
```

- [ ] **Step 6: Write `src/shared/lib/email/email.queue.ts`**

```ts
import type { Locale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { defineQueue } from "@/shared/lib/infra/queue/define-queue";
import { sendMail } from "./mailer";
import { renderEmail, type EmailSpec } from "./templates";

export type SendEmailJob = EmailSpec & { to: string; locale: Locale };

const errMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

const emailQueue = defineQueue<SendEmailJob>({
  name: "send-email",
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 5_000 },
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});

/** Render and send. Throws on failure so BullMQ retries. Safe to repeat: the worst case is a duplicate message. */
export async function processEmailJob(job: SendEmailJob): Promise<void> {
  const rendered = renderEmail(job, job.locale);
  await sendMail({ to: job.to, ...rendered });
}

/** Queue one email. The recipient address is never logged. */
export async function enqueueEmail(job: SendEmailJob): Promise<void> {
  await emailQueue.enqueue(job, {
    jobName: job.template,
    inline: {
      run: () => processEmailJob(job),
      onError: (err) => logger.error("send-email failed", { component: "email", template: job.template, err: errMessage(err) }),
    },
  });
}

export function startEmailWorker(): void {
  emailQueue.startWorker({
    shutdownName: "email-worker",
    options: { concurrency: 5 },
    process: (job) => processEmailJob(job.data),
    onFailed: (job, err) =>
      logger.error("send-email failed", {
        component: "email",
        template: job?.data.template,
        attempt: job?.attemptsMade,
        err: err.message,
      }),
    logs: {
      noRedis: ["email worker not started: REDIS_URL is not set"],
      started: ["email worker started"],
    },
  });
}
```

- [ ] **Step 7: Run the unit tests to verify they pass**

Run: `npm run check`
Expected: type-check clean, lint clean, 34 tests pass

- [ ] **Step 8: Write `worker.ts` and the mail smoke script**

`worker.ts`:

```ts
/**
 * The worker process: runs every BullMQ worker of the app. Start with `npm run worker`.
 *
 * Everything that reads the environment is imported dynamically, after loadEnvConfig: a static import of redis.ts would
 * read REDIS_URL before .env is loaded.
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

async function main() {
  const { validateEnv } = await import("@/shared/lib/env");
  validateEnv();

  const { logger } = await import("@/shared/lib/infra/logger");
  const { runShutdownHooks } = await import("@/shared/lib/infra/shutdown");
  const { startEmailWorker } = await import("@/shared/lib/email/email.queue");

  startEmailWorker();
  logger.info("worker ready", { component: "worker" });

  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    const result = await runShutdownHooks(25_000);
    logger.info("worker stopped", { component: "worker", signal, ...result });
    process.exit(result.failed.length + result.timedOut.length > 0 ? 1 : 0);
  };
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}

main().catch((err: unknown) => {
  console.error("worker failed to start:", err instanceof Error ? err.message : err);
  process.exit(1);
});
```

`scripts/mail-test.ts`:

```ts
/** `npm run mail:test -- you@example.com [th|en]` sends the test template straight through SMTP (no queue). */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

async function main() {
  const [to, localeArg] = process.argv.slice(2);
  if (!to) {
    console.error("usage: npm run mail:test -- <recipient> [th|en]");
    process.exit(2);
  }
  const { asLocale } = await import("@/shared/lib/i18n/config");
  const { processEmailJob } = await import("@/shared/lib/email/email.queue");
  await processEmailJob({ to, template: "test", vars: { siteName: "U-FAQ" }, locale: asLocale(localeArg) });
  console.log(`sent the test email to ${to}`);
}

main().catch((err: unknown) => {
  console.error("mail test failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
```

In `package.json`, add to `scripts`:

```json
"worker": "tsx --conditions=react-server worker.ts",
"mail:test": "tsx --conditions=react-server scripts/mail-test.ts"
```

- [ ] **Step 9: Write the Mailpit integration test**

`tests/db/email.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { enqueueEmail, startEmailWorker } from "@/shared/lib/email/email.queue";
import { runShutdownHooks } from "@/shared/lib/infra/shutdown";

const api = process.env.MAILPIT_API!;

type MailpitList = { messages: Array<{ Subject: string; To: Array<{ Address: string }> }> };

async function inbox(): Promise<MailpitList["messages"]> {
  const res = await fetch(`${api}/api/v1/messages`);
  return ((await res.json()) as MailpitList).messages;
}

beforeEach(async () => {
  await fetch(`${api}/api/v1/messages`, { method: "DELETE" });
});

afterAll(async () => {
  await runShutdownHooks(5_000);
});

describe("send-email through Redis and SMTP", () => {
  it("delivers a queued email to the recipient in the requested language", async () => {
    startEmailWorker();
    await enqueueEmail({ to: "reader@example.com", template: "test", vars: { siteName: "U-FAQ" }, locale: "th" });

    await vi.waitFor(
      async () => {
        const hit = (await inbox()).find((m) => m.To[0]?.Address === "reader@example.com");
        expect(hit?.Subject).toBe("อีเมลทดสอบจาก U-FAQ");
      },
      { timeout: 15_000, interval: 250 },
    );
  });
});
```

- [ ] **Step 10: Run the db tests and the worker**

Run: `npm run test:db`
Expected: 10 tests pass (7 schema, 2 queue, 1 email)

Run: `npm run mail:test -- you@example.com en`
Expected: prints `sent the test email to you@example.com`, and the message shows at `http://localhost:8026`

Run: `npm run worker`, wait for the log lines `email worker started` and `worker ready`, then press Ctrl+C.
Expected: a `worker stopped` line listing `email-worker` under `closed`, and exit code 0

- [ ] **Step 11: Commit**

```bash
git add -A && git commit -m "feat: email templates, send-email queue and worker process"
```

---

### Task 7: Health endpoint, Docker image and README

**Files:**
- Create: `src/shared/lib/infra/health.ts`, `src/app/api/v1/health/route.ts`, `src/instrumentation.ts`, `Dockerfile`, `.dockerignore`, `README.md`
- Modify: `docker-compose.yml` (add `web` and `worker`)
- Test: `src/shared/lib/infra/health.test.ts`

**Interfaces:**
- Consumes: `prisma` (Task 3), `redis` (Task 5), `ok`, `fail` (Task 2), `validateEnv` (Task 2)
- Produces:
  - `checkHealth(): Promise<{ db: "up" | "down"; redis: "up" | "down" }>` from `@/shared/lib/infra/health`
  - `GET /api/v1/health`: 200 `{ success: true, data: { db: "up", redis: "up" } }`, or 503 `{ success: false, error: { code: "UNHEALTHY", message, details: { db, redis } } }`
  - Compose services `web` and `worker` under the profile `app`

- [ ] **Step 1: Write the failing test**

`src/shared/lib/infra/health.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock is hoisted above the imports, so the mocks it uses must be created with vi.hoisted.
const { queryRaw, ping } = vi.hoisted(() => ({ queryRaw: vi.fn(), ping: vi.fn() }));
vi.mock("./prisma", () => ({ prisma: { $queryRaw: queryRaw } }));
vi.mock("./redis", () => ({ redis: { ping } }));

import { checkHealth } from "./health";

beforeEach(() => {
  vi.clearAllMocks();
  queryRaw.mockResolvedValue([{ ok: 1 }]);
  ping.mockResolvedValue("PONG");
});

describe("checkHealth", () => {
  it("reports both dependencies up", async () => {
    expect(await checkHealth()).toEqual({ db: "up", redis: "up" });
  });

  it("reports the database down without throwing", async () => {
    queryRaw.mockRejectedValue(new Error("connection refused"));
    expect(await checkHealth()).toEqual({ db: "down", redis: "up" });
  });

  it("reports Redis down without throwing", async () => {
    ping.mockRejectedValue(new Error("connection refused"));
    expect(await checkHealth()).toEqual({ db: "up", redis: "down" });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL, cannot resolve `./health`

- [ ] **Step 3: Write the health check, the route and the boot check**

`src/shared/lib/infra/health.ts`:

```ts
import { prisma } from "./prisma";
import { redis } from "./redis";

export type DependencyState = "up" | "down";

async function state(probe: () => Promise<unknown>): Promise<DependencyState> {
  try {
    await probe();
    return "up";
  } catch {
    return "down";
  }
}

/** Never throws: each dependency is probed on its own, so one being down still reports the other. */
export async function checkHealth(): Promise<{ db: DependencyState; redis: DependencyState }> {
  const [db, cache] = await Promise.all([
    state(() => prisma.$queryRaw`SELECT 1 AS ok`),
    state(async () => {
      if (!redis) throw new Error("REDIS_URL is not set");
      await redis.ping();
    }),
  ]);
  return { db, redis: cache };
}
```

`src/app/api/v1/health/route.ts`:

```ts
import { checkHealth } from "@/shared/lib/infra/health";
import { fail, ok } from "@/shared/lib/utils/api-response";

export const dynamic = "force-dynamic";

/** GET /api/v1/health — 200 when PostgreSQL and Redis both answer, 503 otherwise. For Docker and uptime checks. */
export async function GET() {
  const health = await checkHealth();
  if (health.db === "up" && health.redis === "up") return ok(health);
  return fail("UNHEALTHY", "A dependency is not answering", 503, health);
}
```

`src/instrumentation.ts`:

```ts
export async function register() {
  // Server boot on the Node.js runtime only: not the edge runtime, and not `next build` (which has no real env).
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { validateEnv } = await import("@/shared/lib/env");
  validateEnv();
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run check`
Expected: type-check clean, lint clean, 37 tests pass

Start `npm run dev`, then in another shell:

```bash
curl -s -w "\n%{http_code}\n" http://localhost:3000/api/v1/health
```

Expected: `{"success":true,"data":{"db":"up","redis":"up"}}` and `200`. Stop the dev server.

- [ ] **Step 5: Write the Docker files**

`.dockerignore`:

```
node_modules
.next
.git
.env
.env.*
docs
tests
coverage
src/generated
```

`Dockerfile`:

```dockerfile
# One image for both processes: `next start` (web) and `tsx worker.ts` (worker).

FROM node:22-alpine AS deps
WORKDIR /app
RUN apk add --no-cache openssl
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma/
# postinstall runs `prisma generate`, which needs the schema but no database
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app
RUN apk add --no-cache openssl
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/src/generated ./src/generated
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
RUN apk add --no-cache openssl
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nodejs /app/.next ./.next
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/src ./src
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/prisma.config.ts /app/package.json /app/next.config.ts /app/tsconfig.json /app/worker.ts ./
USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
CMD ["node_modules/.bin/next", "start"]
```

In `docker-compose.yml`, add these two services after `mailpit` and before `volumes:`:

```yaml
  # `docker compose --profile app up -d --build` runs the app in containers. Plain `docker compose up -d`
  # starts only db, redis and mailpit, for `npm run dev` on the host.
  web:
    profiles: ["app"]
    build: .
    restart: unless-stopped
    environment: &app-env
      DATABASE_URL: postgresql://ufaq:${POSTGRES_PASSWORD:-ufaq}@db:5432/ufaq
      REDIS_URL: redis://redis:6379
      APP_URL: ${APP_URL:-http://localhost:3000}
      # CONTAINER_* names on purpose: compose also reads the repository .env, whose SMTP_HOST / SMTP_PORT
      # (localhost, 1026) are right for the host and wrong inside the compose network.
      SMTP_HOST: ${CONTAINER_SMTP_HOST:-mailpit}
      SMTP_PORT: ${CONTAINER_SMTP_PORT:-1025}
      SMTP_USER: ${CONTAINER_SMTP_USER:-}
      SMTP_PASS: ${CONTAINER_SMTP_PASS:-}
      MAIL_FROM: ${MAIL_FROM:-U-FAQ <no-reply@localhost>}
    command: sh -c "node_modules/.bin/prisma migrate deploy && node_modules/.bin/next start"
    ports:
      - "${WEB_PORT:-3000}:3000"
    depends_on:
      db: { condition: service_healthy }
      redis: { condition: service_healthy }
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:3000/api/v1/health"]
      interval: 10s
      timeout: 5s
      retries: 10

  worker:
    profiles: ["app"]
    build: .
    restart: unless-stopped
    environment: *app-env
    command: node_modules/.bin/tsx --conditions=react-server worker.ts
    depends_on:
      web: { condition: service_healthy }
```

- [ ] **Step 6: Verify the containers**

```bash
docker compose --profile app up -d --build --wait
```

Expected: `web` healthy and `worker` running.

```bash
curl -s http://localhost:3000/api/v1/health
```

Expected: `{"success":true,"data":{"db":"up","redis":"up"}}`

```bash
docker compose logs worker | grep -E "email worker started|worker ready"
```

Expected: both lines present.

```bash
docker compose --profile app stop web worker
```

- [ ] **Step 7: Write `README.md`**

````markdown
# U-FAQ

Knowledge base and FAQ: a public Portal, an Admin area for staff, and content stored for RAG.
Design: `docs/superpowers/specs/`. Plans: `docs/superpowers/plans/`.

## Requirements

Node 22 and Docker.

## First run

```bash
cp .env.example .env
npm install
npm run db:up
npm run db:migrate
npm run dev
```

Open http://localhost:3000. Mail sent in development is at http://localhost:8026.

Run the worker in a second terminal:

```bash
npm run worker
```

## Commands

| Command | What it does |
|---|---|
| `npm run check` | Type-check, lint and unit tests |
| `npm run test:db` | Tests against the throwaway database, Redis and Mailpit (needs `npm run db:up`) |
| `npm run db:migrate` | Apply migrations to the database in `DATABASE_URL` |
| `npm run mail:test -- you@example.com` | Send a test email through SMTP |

## Changing the schema

1. Edit `prisma/schema.prisma`.
2. `npx prisma migrate dev --name <name> --create-only`
3. Read the generated SQL. Delete any `DROP INDEX "article_chunks_embedding_hnsw"` line.
4. `npm run db:migrate`, then `npm run test:db`.

Never run `prisma migrate dev` without `--create-only`: on drift it resets the database.

## Running in containers

```bash
docker compose --profile app up -d --build --wait
```

To send real mail from the containers, set `CONTAINER_SMTP_HOST`, `CONTAINER_SMTP_PORT`, `CONTAINER_SMTP_USER` and `CONTAINER_SMTP_PASS`.

## Ports in development

PostgreSQL 5433, Redis 6380, Mailpit SMTP 1026, Mailpit UI 8026, web 3000.
````

- [ ] **Step 8: Run every check one last time**

Run: `npm run check`
Expected: type-check clean, lint clean, 37 tests pass

Run: `npm run test:db`
Expected: 10 tests pass

- [ ] **Step 9: Commit**

```bash
git add -A && git commit -m "feat: health endpoint, Docker image, compose app profile and README"
```

---

## Done when

- `npm run check` passes with 37 unit tests and `npm run test:db` passes with 10 tests.
- `/` redirects to `/th` or `/en`; both pages render with the right `<html lang>`.
- `GET /api/v1/health` answers 200 with both dependencies up.
- `npm run worker` starts, delivers a queued email to Mailpit, and stops cleanly on Ctrl+C.
- `docker compose --profile app up` runs `web` and `worker` from one image.
