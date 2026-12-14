# U-FAQ 2A: Supervisor Role, Question Schema, Question Settings, File Store Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lay the ground for the question system: the SUPERVISOR role, the three question tables, the two question settings with their card in `/admin/settings`, a file store, and the question state table. No Portal page and no admin question page yet.

**Architecture:** The role is one more value of the existing `Role` enum and of `STAFF_ROLES`, so every staff check of spec 1 admits it unchanged. Question settings are their own group with their own endpoint, beside the existing settings form. The state rules of spec 2 §5 are one pure function that later plans call before every write. Files go through a small `FileStore` interface with a disk implementation.

**Tech Stack:** Next.js 16.4.6, Prisma 7.10.1, PostgreSQL 17 + pgvector, zod 4, Vitest, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-14-u-faq-2-questions-design.md` (§2 roles, §3 settings, §4 data, §5 states, §9 file store, §12 code layout, §14 step 2A). Parent: `docs/superpowers/specs/2026-12-09-u-faq-1-foundation-design.md`.

## Global Constraints

- Before writing code that touches Next.js APIs, read the relevant guide in `node_modules/next/dist/docs/`. This is Next 16; conventions differ from older versions.
- Write the failing test first, see it fail, then write the code.
- Feature boundaries: `src/shared` never imports `src/features`. Other code imports a feature only through `index.ts` (client-safe), `server.ts` (server-only) or a small public module such as `features/auth/env.ts`.
- Type scale: only `text-display/title/section/card/reading/body/note/tag/field`. `src/shared/styles/type-scale.test.ts` fails on `text-sm`, `text-[13px]` and the like.
- No `<footer>` element anywhere.
- Every UI string is a key in `src/shared/lib/i18n/messages/*.ts` with both `th` and `en`.
- Mutating API routes call `assertSameOrigin(request, process.env.APP_URL ?? "")` first, then `requireRole(...)`, parse with zod, and answer through `ok` / `handleApiError`.
- Never log emails, names, question text, passwords, tokens or link URLs.
- Database safety: never run `prisma migrate reset`, never `prisma migrate dev` without `--create-only`, never drop a database or volume. No Docker.
- Ports: never use or stop port 3000. The dev server on 3010 runs from the main checkout; leave it alone. E2E runs on 3011.
- `next build` only with `NEXT_DIST_DIR=.next-e2e`. Before each E2E run remove only `.next-e2e`.
- Run E2E as `rm -rf .next-e2e; caffeinate -dims npx playwright test > <a log file outside the worktree> 2>&1`. Never run `test:db` and `test:e2e` at the same time (they share the `ufaq_test` database). Never download a browser.
- Never commit `.superpowers/`, `.claude/`, `.env`, `.local-services/` or `.next-e2e/`. Never print `.env`.
- Checks in the worktree: `npx tsc --noEmit`, `npx eslint src e2e tests`, `npx vitest run`, `npm run test:db`.
- Every commit message ends with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Work on branch `feat/2a-roles-schema`, cut from `main`. Merging into `main` waits for the owner's yes.

## Decisions

1. **Two migrations.** `ALTER TYPE ... ADD VALUE` gets a migration of its own, before the one that creates the tables. PostgreSQL refuses to use a new enum value in the transaction that added it; keeping the statement alone removes the question.
2. **`SUPERVISOR` sits before `ADMIN` in the enum** (`ADD VALUE 'SUPERVISOR' BEFORE 'ADMIN'`). `/admin/users` sorts by `role DESC`, so the list reads ADMIN, SUPERVISOR, STAFF.
3. **The tables migration is the SQL below, not Prisma's raw diff.** `prisma migrate diff` also prints `DROP INDEX "article_chunks_embedding_hnsw"`, because that index is hand-written and Prisma does not know it. That line must never reach a migration.
4. **The link from a question to its FAQ is `Article.sourceQuestionId`.** The column has existed since spec 1 with the comment "the foreign key is added with the questions table". This plan adds the foreign key. `Question` gets no `convertedArticleId` column; the spec is corrected in Task 6.
5. **Question settings are a separate group.** `SiteSettings` is documented as "shown to the public" and its form is sent whole with `PUT`; tests and E2E helpers send exactly its three keys. The two new keys get `QuestionSettings`, `GET/PUT /api/v1/admin/settings/questions` and their own card with its own save button.
6. **`getQuestionSettings()` answers `CLOSED` when the settings cannot be read.** A database problem must close the question form, never open it.
7. **Role constants get a public module, `features/auth/roles.ts`.** The state table is pure and runs in the browser bundle of later plans; it must not import `features/auth/server.ts`.
8. **The Docker volume for uploads is left to plan 2B**, where the first file is written. Here `UPLOAD_DIR` is optional and defaults to `.local-services/uploads`, which `.gitignore` already covers.

## File Structure

| File | Responsibility |
|---|---|
| `prisma/migrations/20261214000000_role_supervisor/migration.sql` | adds the enum value |
| `prisma/migrations/20261214000100_questions/migration.sql` | three tables, four enums, the foreign key on `articles` |
| `src/features/auth/roles.ts` | public, client-safe: `Role`, `STAFF_ROLES`, `ADMIN_ROLES`, `QUESTION_MANAGER_ROLES` |
| `src/features/settings/_internal/question-settings.ts` | `QuestionSettings`, keys, defaults, zod input, `questionSettingsFromRows` |
| `src/features/settings/_internal/question-settings.service.ts` | read, cached read with safe default, save |
| `src/features/settings/components/question-settings-card.tsx` | the card in `/admin/settings` |
| `src/app/api/v1/admin/settings/questions/route.ts` | `GET`, `PUT` for an ADMIN |
| `src/shared/lib/i18n/messages/questions.ts` | message slice for the question system (starts with the settings card) |
| `src/shared/lib/storage/file-store.ts` | the `FileStore` interface and storage keys |
| `src/shared/lib/storage/disk-store.ts` | files on disk |
| `src/shared/lib/storage/index.ts` | `getFileStore()` |
| `src/features/questions/_internal/transitions.ts` | the state table of spec 2 §5 |
| `src/features/questions/index.ts` | client-safe face: types of the state table |

---

### Task 1: The SUPERVISOR role

**Files:**
- Create: `prisma/migrations/20261214000000_role_supervisor/migration.sql`, `src/features/auth/roles.ts`, `src/features/auth/_internal/users.validation.test.ts`
- Modify: `prisma/schema.prisma` (enum `Role`), `src/features/auth/_internal/policies.ts`, `policies.test.ts`, `authorize.ts`, `authorize.test.ts`, `admin-nav.test.ts`, `users.validation.ts`, `users.service.ts`, `auth.ts`, `src/features/auth/server.ts`, `src/features/auth/components/admin/user-manager.tsx`, `src/features/auth/components/account-panel.tsx`, `src/shared/lib/i18n/messages/account.ts`, `src/features/dashboard/_internal/types.ts`, `dashboard.service.ts`, `src/features/dashboard/components/users-card.tsx`, `tests/db/auth-helpers.ts`, `tests/db/content-helpers.ts`, `tests/db/users-api.db.test.ts`, `tests/db/dashboard.db.test.ts`, `e2e/dashboard.spec.ts`

**Interfaces:**
- Produces: `type Role = "USER" | "STAFF" | "SUPERVISOR" | "ADMIN"`; `STAFF_ROLES = ["STAFF", "SUPERVISOR", "ADMIN"]`; `QUESTION_MANAGER_ROLES = ["SUPERVISOR", "ADMIN"]`; both exported from `@/features/auth/server` and from `@/features/auth/roles`.

- [ ] **Step 1: Branch and write the failing unit tests**

```bash
git checkout -b feat/2a-roles-schema main
```

In `src/features/auth/_internal/authorize.test.ts`, change the import and add a block at the end of the file:

```ts
import { ADMIN_ROLES, authorize, QUESTION_MANAGER_ROLES, STAFF_ROLES, type CurrentUser } from "./authorize";
```

```ts
describe("SUPERVISOR (spec 2 §2)", () => {
  it("is staff, but not an administrator", () => {
    expect(authorize(user("SUPERVISOR"), STAFF_ROLES)).toEqual({ ok: true, user: user("SUPERVISOR") });
    expect(authorize(user("SUPERVISOR"), ADMIN_ROLES)).toEqual({ ok: false, reason: "forbidden" });
  });

  it("QUESTION_MANAGER_ROLES lets a SUPERVISOR and an ADMIN through, and no one else", () => {
    expect(authorize(user("SUPERVISOR"), QUESTION_MANAGER_ROLES)).toMatchObject({ ok: true });
    expect(authorize(user("ADMIN"), QUESTION_MANAGER_ROLES)).toMatchObject({ ok: true });
    expect(authorize(user("STAFF"), QUESTION_MANAGER_ROLES)).toEqual({ ok: false, reason: "forbidden" });
    expect(authorize(user("USER"), QUESTION_MANAGER_ROLES)).toEqual({ ok: false, reason: "forbidden" });
  });
});
```

In `src/features/auth/_internal/policies.test.ts`, inside `it("refuses staff, admins and inactive accounts", ...)`, add:

```ts
    expect(magicLinkAllowed({ role: "SUPERVISOR", isActive: true })).toBe(false);
```

In `src/features/auth/_internal/admin-nav.test.ts`, inside `describe("navGroupsFor", ...)`, add:

```ts
  it("gives a SUPERVISOR the same groups as STAFF", () => {
    expect(navGroupsFor("SUPERVISOR")).toEqual(navGroupsFor("STAFF"));
  });
```

Create `src/features/auth/_internal/users.validation.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { addStaffInput, updateUserInput } from "./users.validation";

describe("user inputs and the SUPERVISOR role", () => {
  it("adds a person as STAFF, SUPERVISOR or ADMIN, never as USER", () => {
    for (const role of ["STAFF", "SUPERVISOR", "ADMIN"]) {
      expect(addStaffInput.safeParse({ email: "a@example.com", role }).success, role).toBe(true);
    }
    expect(addStaffInput.safeParse({ email: "a@example.com", role: "USER" }).success).toBe(false);
  });

  it("changes a role to any of the four", () => {
    for (const role of ["USER", "STAFF", "SUPERVISOR", "ADMIN"]) {
      expect(updateUserInput.safeParse({ role }).success, role).toBe(true);
    }
    expect(updateUserInput.safeParse({ role: "OWNER" }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/features/auth/_internal`
Expected: FAIL. `QUESTION_MANAGER_ROLES` is not exported, and `"SUPERVISOR"` is refused by the two zod inputs. (`tsc` would also reject `"SUPERVISOR"` as a `Role`.)

- [ ] **Step 3: The enum, in the database and in Prisma**

Create `prisma/migrations/20261214000000_role_supervisor/migration.sql`:

```sql
-- Spec 2 §2: the supervisor hands questions to staff and reviews answers.
-- The value sits before ADMIN: /admin/users sorts by role DESC and reads ADMIN, SUPERVISOR, STAFF.
-- This statement stays alone in its migration: PostgreSQL does not let a transaction use an enum value it added.
ALTER TYPE "Role" ADD VALUE 'SUPERVISOR' BEFORE 'ADMIN';
```

In `prisma/schema.prisma`:

```prisma
enum Role {
  USER
  STAFF
  SUPERVISOR
  ADMIN
}
```

Run: `npx prisma generate`
Expected: "Generated Prisma Client".

- [ ] **Step 4: The role in the auth feature**

`src/features/auth/_internal/policies.ts`:

```ts
export type Role = "USER" | "STAFF" | "SUPERVISOR" | "ADMIN";
```

In the same file, the comment above `magicLinkAllowed` becomes:

```ts
 * Staff, supervisors and admins sign in with Microsoft 365 or a password (spec §5). The caller answers the same either way.
```

`src/features/auth/_internal/authorize.ts`, replacing the two constants:

```ts
/** Everyone who works in /admin: content is theirs to manage (spec 1 §5, spec 2 §2). */
export const STAFF_ROLES: readonly Role[] = ["STAFF", "SUPERVISOR", "ADMIN"];

/** Who sees every question, hands questions out, reviews answers and closes questions (spec 2 §2). */
export const QUESTION_MANAGER_ROLES: readonly Role[] = ["SUPERVISOR", "ADMIN"];

/** Who manages users and settings (spec §5). */
export const ADMIN_ROLES: readonly Role[] = ["ADMIN"];
```

Create `src/features/auth/roles.ts`:

```ts
/**
 * The roles and the role lists, without anything server-only: client components and pure modules (the question state
 * table) import them from here. Server code may keep importing them from ./server.
 */
export { ADMIN_ROLES, QUESTION_MANAGER_ROLES, STAFF_ROLES } from "./_internal/authorize";
export type { Role } from "./_internal/policies";
```

`src/features/auth/server.ts`, the `authorize` export line becomes:

```ts
export { ADMIN_ROLES, authorize, QUESTION_MANAGER_ROLES, STAFF_ROLES, type Authorization, type CurrentUser } from "./_internal/authorize";
```

`src/features/auth/_internal/users.validation.ts`:

```ts
/** Spec §5 step 1: an ADMIN adds an email and a staff role. */
export const addStaffInput = z.strictObject({
  email,
  name: z.string().trim().min(1).max(100).optional(),
  role: z.enum(["STAFF", "SUPERVISOR", "ADMIN"]),
});

export const updateUserInput = z
  .strictObject({
    role: z.enum(["USER", "STAFF", "SUPERVISOR", "ADMIN"]).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => value.role !== undefined || value.isActive !== undefined, { message: "nothing to update" });
```

`src/features/auth/_internal/users.service.ts`, in `listUsers`:

```ts
  if (query.role === "staff") where.role = { not: "USER" };
```

and the comment above `prisma.user.findMany`:

```ts
    // The Role enum is declared USER, STAFF, SUPERVISOR, ADMIN, so descending puts ADMINs first.
```

`src/features/auth/_internal/auth.ts`, the `role` additional field:

```ts
      role: { type: ["USER", "STAFF", "SUPERVISOR", "ADMIN"], required: false, defaultValue: "USER", input: false },
```

- [ ] **Step 5: The role in the UI**

`src/shared/lib/i18n/messages/account.ts`, after `account.role.STAFF`:

```ts
  "account.role.SUPERVISOR": { th: "หัวหน้างาน", en: "Supervisor" },
```

`src/features/auth/components/admin/user-manager.tsx`:

```tsx
const ROLES: readonly Role[] = ["USER", "STAFF", "SUPERVISOR", "ADMIN"];
/** The roles a person can be added with: adding never makes a USER. */
type StaffRole = Exclude<Role, "USER">;
const STAFF_ROLE_OPTIONS: readonly StaffRole[] = ["STAFF", "SUPERVISOR", "ADMIN"];
```

```tsx
  const [role, setRole] = useState<StaffRole>("STAFF");
```

and the select of the "add" form:

```tsx
            <select id={roleId} className="select" value={role} onChange={(event) => setRole(event.target.value as StaffRole)}>
              {STAFF_ROLE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {t(`account.role.${option}`)}
                </option>
              ))}
            </select>
```

`src/features/auth/components/account-panel.tsx`, in `AccountPanelUser`:

```ts
  role: "USER" | "STAFF" | "SUPERVISOR" | "ADMIN";
```

`src/features/dashboard/_internal/types.ts`:

```ts
export type UserRole = "USER" | "STAFF" | "SUPERVISOR" | "ADMIN";
```

`src/features/dashboard/_internal/dashboard.service.ts`, in `userCounts`:

```ts
  const counts: UserCounts = { active: { USER: 0, STAFF: 0, SUPERVISOR: 0, ADMIN: 0 }, closed: 0 };
```

`src/features/dashboard/components/users-card.tsx`:

```tsx
const ROLES: readonly UserRole[] = ["ADMIN", "SUPERVISOR", "STAFF", "USER"];
```

```tsx
      <dl aria-label={t("dash.users.active")} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
```

- [ ] **Step 6: Unit tests pass**

Run: `npx tsc --noEmit && npx vitest run`
Expected: tsc clean; every test passes. `tsc` first reports the test helpers that still type the role as three values; fix them in the next step if it does.

- [ ] **Step 7: Database tests**

`tests/db/auth-helpers.ts`, in `createCredentialUser`:

```ts
  role?: "USER" | "STAFF" | "SUPERVISOR" | "ADMIN";
```

`tests/db/content-helpers.ts`:

```ts
export async function signedIn(role: "USER" | "STAFF" | "SUPERVISOR" | "ADMIN"): Promise<{ cookie: string; userId: string }> {
```

`tests/db/dashboard.db.test.ts`: the two expectations gain the new key:

```ts
    expect(data.users).toEqual({ active: { USER: 0, STAFF: 0, SUPERVISOR: 0, ADMIN: 0 }, closed: 0 });
```

```ts
    expect((await getDashboard({ includeUsers: true, now: NOW })).users).toEqual({ active: { USER: 1, STAFF: 2, SUPERVISOR: 0, ADMIN: 1 }, closed: 2 });
```

`tests/db/users-api.db.test.ts`: add the settings route to the imports, and a block at the end of the file:

```ts
import { GET as settingsRoute } from "@/app/api/v1/admin/settings/route";
```

```ts
describe("the SUPERVISOR role (spec 2 §2)", () => {
  it("is staff for /admin, and is refused where only an ADMIN may go", async () => {
    const { cookie } = await signedIn("SUPERVISOR");
    const me = await meRoute(apiRequest("GET", "/api/v1/admin/me", { cookie }));
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ data: { role: "SUPERVISOR" } });
    expect((await listRoute(apiRequest("GET", PATH, { cookie }))).status).toBe(403);
    expect((await settingsRoute(apiRequest("GET", "/api/v1/admin/settings", { cookie }))).status).toBe(403);
  });

  it("an ADMIN adds a SUPERVISOR, and moves a person to and from the role", async () => {
    const { cookie } = await signedIn("ADMIN");
    const added = await addRoute(apiRequest("POST", PATH, { cookie, body: { email: "head@example.com", role: "SUPERVISOR" } }));
    expect(added.status).toBe(201);
    const { data } = (await added.json()) as { data: { id: string; role: string } };
    expect(data.role).toBe("SUPERVISOR");

    expect((await patch(data.id, cookie, { role: "STAFF" })).status).toBe(200);
    expect((await patch(data.id, cookie, { role: "SUPERVISOR" })).status).toBe(200);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: data.id } })).toMatchObject({ role: "SUPERVISOR" });
  });

  it("lists ADMINs, then SUPERVISORs, then STAFF", async () => {
    const { cookie } = await signedIn("ADMIN");
    await signedIn("STAFF");
    await signedIn("SUPERVISOR");
    await signedIn("USER");
    const body = await (await listRoute(apiRequest("GET", PATH, { cookie }))).json();
    expect(body.data.users.map((user: { role: string }) => user.role)).toEqual(["ADMIN", "SUPERVISOR", "STAFF"]);
  });
});
```

Run: `npm run test:db`
Expected: `prisma migrate deploy` applies `20261214000000_role_supervisor`; every db test passes.

- [ ] **Step 8: E2E line**

In `e2e/dashboard.spec.ts`, right after the line that checks `dash-users-ADMIN`:

```ts
  await expect(users.getByTestId("dash-users-SUPERVISOR").locator("dd")).toHaveText(/^[\d,]+$/);
```

(The full E2E run happens in Task 6.)

- [ ] **Step 9: Commit**

```bash
npx eslint src e2e tests
git add prisma src tests e2e
git commit -m "feat(2A): the SUPERVISOR role: staff in every check, with QUESTION_MANAGER_ROLES for the question desk

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The question tables

**Files:**
- Create: `prisma/migrations/20261214000100_questions/migration.sql`, `tests/db/questions-schema.db.test.ts`
- Modify: `prisma/schema.prisma`, `tests/db/content-helpers.ts`

**Interfaces:**
- Produces: Prisma models `Question`, `QuestionAttachment`, `QuestionEvent`; enums `QuestionStatus`, `QuestionCloseReason`, `QuestionEmailStatus`, `QuestionEventType`; relation `Article.sourceQuestion`.

- [ ] **Step 1: Write the failing database test**

Create `tests/db/questions-schema.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";

beforeEach(resetContent);

afterAll(async () => {
  await prisma.$disconnect();
});

const person = (email: string, role: "USER" | "STAFF" | "SUPERVISOR" = "USER") =>
  prisma.user.create({ data: { email, name: email.split("@")[0], role, emailVerified: true } });

const ask = (data: { userId?: string; assignedToId?: string; assignedById?: string; answeredById?: string; closedById?: string } = {}) =>
  prisma.question.create({
    data: { status: "OPEN", locale: "th", title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้าง", askerName: "สมชาย", askerEmail: "asker@example.com", ...data },
  });

describe("question tables (spec 2 §4)", () => {
  it("numbers questions one after another and starts with no email sent", async () => {
    const first = await ask();
    const second = await ask();
    expect(second.number).toBe(first.number + 1);
    expect(first).toMatchObject({ answerEmailStatus: "NONE", userId: null, answerHtml: null, verifiedAt: null });
  });

  it("deletes a question, its attachments and its events with the asker's account", async () => {
    const asker = await person("asker@example.com");
    const question = await ask({ userId: asker.id });
    await prisma.questionAttachment.create({
      data: { questionId: question.id, fileName: "a.pdf", mimeType: "application/pdf", size: 10, storageKey: "0b0f6f0e-0000-4000-8000-000000000001" },
    });
    await prisma.questionEvent.create({ data: { questionId: question.id, type: "CREATED" } });

    await prisma.user.delete({ where: { id: asker.id } });

    expect(await prisma.question.count()).toBe(0);
    expect(await prisma.questionAttachment.count()).toBe(0);
    expect(await prisma.questionEvent.count()).toBe(0);
  });

  it("keeps a question when a staff account is deleted, with the columns that named it emptied", async () => {
    const staff = await person("staff@example.com", "STAFF");
    const head = await person("head@example.com", "SUPERVISOR");
    const question = await ask({ assignedToId: staff.id, assignedById: head.id, answeredById: staff.id, closedById: head.id });
    await prisma.questionEvent.create({ data: { questionId: question.id, type: "ASSIGNED", actorId: head.id } });

    await prisma.user.deleteMany({ where: { id: { in: [staff.id, head.id] } } });

    expect(await prisma.question.findUniqueOrThrow({ where: { id: question.id } })).toMatchObject({
      assignedToId: null,
      assignedById: null,
      answeredById: null,
      closedById: null,
    });
    expect(await prisma.questionEvent.findFirstOrThrow()).toMatchObject({ type: "ASSIGNED", actorId: null });
  });

  it("refuses two attachments with one storage key", async () => {
    const question = await ask();
    const file = { questionId: question.id, fileName: "a.png", mimeType: "image/png", size: 1, storageKey: "0b0f6f0e-0000-4000-8000-000000000002" };
    await prisma.questionAttachment.create({ data: file });
    await expect(prisma.questionAttachment.create({ data: file })).rejects.toMatchObject({ code: "P2002" });
  });

  it("keeps the FAQ made from a question when the question is deleted", async () => {
    const question = await ask();
    const article = await prisma.article.create({ data: { type: "FAQ", sourceQuestionId: question.id } });
    expect((await prisma.question.findUniqueOrThrow({ where: { id: question.id }, include: { articles: true } })).articles).toHaveLength(1);

    await prisma.question.delete({ where: { id: question.id } });

    expect(await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).toMatchObject({ sourceQuestionId: null });
  });

  it("keeps a question when its category is deleted", async () => {
    const category = await prisma.category.create({ data: { slug: "q-schema" } });
    const question = await prisma.question.create({
      data: { status: "OPEN", locale: "en", title: "Title here", body: "Body of the question", askerName: "A", askerEmail: "a@example.com", categoryId: category.id },
    });
    await prisma.category.delete({ where: { id: category.id } });
    expect(await prisma.question.findUniqueOrThrow({ where: { id: question.id } })).toMatchObject({ categoryId: null });
  });
});
```

- [ ] **Step 2: See it fail**

Run: `npx tsc --noEmit`
Expected: FAIL. `prisma.question` does not exist.

- [ ] **Step 3: The Prisma schema**

In `prisma/schema.prisma`, after `enum Role { ... }` add:

```prisma
enum QuestionStatus {
  PENDING_VERIFY
  OPEN
  ASSIGNED
  IN_REVIEW
  ANSWERED
  CLOSED
}

enum QuestionCloseReason {
  SPAM
  DUPLICATE
  OUT_OF_SCOPE
  OTHER
}

enum QuestionEmailStatus {
  NONE
  PENDING
  SENT
  FAILED
}

enum QuestionEventType {
  CREATED
  VERIFIED
  ASSIGNED
  SUBMITTED
  RETURNED
  ANSWERED
  CLOSED
  UNASSIGNED
  EMAIL_FAILED
  EMAIL_RESENT
  CONVERTED
}
```

In `model Category`, after `articles     Article[]`:

```prisma
  questions    Question[]
```

In `model Article`, replace the comment above `sourceQuestionId`, the relation block and the indexes:

```prisma
  // The question this article was converted from (spec 2 §8). A deleted question leaves the article in place.
  sourceQuestionId String?     @map("source_question_id") @db.Uuid
```

```prisma
  category       Category?            @relation(fields: [categoryId], references: [id], onDelete: SetNull)
  createdBy      User?                @relation("ArticleCreatedBy", fields: [createdById], references: [id], onDelete: SetNull)
  sourceQuestion Question?            @relation(fields: [sourceQuestionId], references: [id], onDelete: SetNull)
  translations   ArticleTranslation[]

  @@index([categoryId])
  @@index([type])
  @@index([createdById])
  @@index([sourceQuestionId])
  @@map("articles")
```

In `model User`, after `translationsUpdated`:

```prisma
  questionsAsked      Question[]           @relation("QuestionAsker")
  questionsAssigned   Question[]           @relation("QuestionAssignedTo")
  questionsHandedOut  Question[]           @relation("QuestionAssignedBy")
  questionsAnswered   Question[]           @relation("QuestionAnsweredBy")
  questionsClosed     Question[]           @relation("QuestionClosedBy")
  questionEvents      QuestionEvent[]
```

Before `model Setting`, add:

```prisma
// ── Questions (spec 2 §4) ───────────────────────────────────────────────────────────────────────────────────
// Private between the asker and the staff. Deleting the asker's account deletes their questions (cascade); deleting a
// staff account keeps the questions and empties the columns that named them (set null).

model Question {
  id                String               @id @default(uuid()) @db.Uuid
  number            Int                  @unique @default(autoincrement()) // the reference people read: #1234
  status            QuestionStatus
  locale            Locale // the Portal language when it was asked: the language of emails to the asker
  title             String               @db.VarChar(200)
  body              String               @db.Text // plain text, never HTML
  categoryId        String?              @map("category_id") @db.Uuid
  askerName         String               @map("asker_name") @db.VarChar(100)
  askerEmail        String               @map("asker_email") @db.VarChar(320) // always lowercase
  userId            String?              @map("user_id") @db.Uuid
  verifiedAt        DateTime?            @map("verified_at") @db.Timestamptz()
  assignedToId      String?              @map("assigned_to_id") @db.Uuid
  assignedById      String?              @map("assigned_by_id") @db.Uuid
  assignedAt        DateTime?            @map("assigned_at") @db.Timestamptz()
  answerHtml        String?              @map("answer_html") @db.Text // sanitized HTML: the draft, then the answer
  answeredById      String?              @map("answered_by_id") @db.Uuid
  answeredAt        DateTime?            @map("answered_at") @db.Timestamptz()
  reviewNote        String?              @map("review_note") @db.VarChar(1000)
  closedReason      QuestionCloseReason? @map("closed_reason")
  closedNote        String?              @map("closed_note") @db.VarChar(1000)
  closedById        String?              @map("closed_by_id") @db.Uuid
  closedAt          DateTime?            @map("closed_at") @db.Timestamptz()
  answerEmailStatus QuestionEmailStatus  @default(NONE) @map("answer_email_status")
  createdAt         DateTime             @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt         DateTime             @updatedAt @map("updated_at") @db.Timestamptz()

  category    Category?            @relation(fields: [categoryId], references: [id], onDelete: SetNull)
  user        User?                @relation("QuestionAsker", fields: [userId], references: [id], onDelete: Cascade)
  assignedTo  User?                @relation("QuestionAssignedTo", fields: [assignedToId], references: [id], onDelete: SetNull)
  assignedBy  User?                @relation("QuestionAssignedBy", fields: [assignedById], references: [id], onDelete: SetNull)
  answeredBy  User?                @relation("QuestionAnsweredBy", fields: [answeredById], references: [id], onDelete: SetNull)
  closedBy    User?                @relation("QuestionClosedBy", fields: [closedById], references: [id], onDelete: SetNull)
  attachments QuestionAttachment[]
  events      QuestionEvent[]
  articles    Article[]

  @@index([status, createdAt])
  @@index([assignedToId, status])
  @@index([userId, createdAt])
  @@index([askerEmail])
  @@index([categoryId])
  @@index([assignedById])
  @@index([answeredById])
  @@index([closedById])
  @@map("questions")
}

model QuestionAttachment {
  id         String   @id @default(uuid()) @db.Uuid
  questionId String   @map("question_id") @db.Uuid
  fileName   String   @map("file_name") @db.VarChar(150)
  mimeType   String   @map("mime_type") @db.VarChar(100) // the type the server detected, never the one the sender claimed
  size       Int
  storageKey String   @unique @map("storage_key") @db.VarChar(100)
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt  DateTime @updatedAt @map("updated_at") @db.Timestamptz()

  question Question @relation(fields: [questionId], references: [id], onDelete: Cascade)

  @@index([questionId])
  @@map("question_attachments")
}

model QuestionEvent {
  id         String            @id @default(uuid()) @db.Uuid
  questionId String            @map("question_id") @db.Uuid
  actorId    String?           @map("actor_id") @db.Uuid // null: the asker or the system
  type       QuestionEventType
  note       String?           @db.VarChar(1000)
  createdAt  DateTime          @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt  DateTime          @updatedAt @map("updated_at") @db.Timestamptz()

  question Question @relation(fields: [questionId], references: [id], onDelete: Cascade)
  actor    User?    @relation(fields: [actorId], references: [id], onDelete: SetNull)

  @@index([questionId, createdAt])
  @@index([actorId])
  @@map("question_events")
}
```

Run: `npx prisma validate && npx prisma generate`
Expected: "The schema ... is valid" and "Generated Prisma Client".

- [ ] **Step 4: The migration**

Create `prisma/migrations/20261214000100_questions/migration.sql` with exactly this (it is Prisma's own diff for the schema above, without the `DROP INDEX "article_chunks_embedding_hnsw"` line: see Decision 3):

```sql
-- Spec 2 §4: questions, their attachments and their history. articles.source_question_id has existed since spec 1;
-- its foreign key arrives here, with the table it points to.

-- CreateEnum
CREATE TYPE "QuestionStatus" AS ENUM ('PENDING_VERIFY', 'OPEN', 'ASSIGNED', 'IN_REVIEW', 'ANSWERED', 'CLOSED');

-- CreateEnum
CREATE TYPE "QuestionCloseReason" AS ENUM ('SPAM', 'DUPLICATE', 'OUT_OF_SCOPE', 'OTHER');

-- CreateEnum
CREATE TYPE "QuestionEmailStatus" AS ENUM ('NONE', 'PENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "QuestionEventType" AS ENUM ('CREATED', 'VERIFIED', 'ASSIGNED', 'SUBMITTED', 'RETURNED', 'ANSWERED', 'CLOSED', 'UNASSIGNED', 'EMAIL_FAILED', 'EMAIL_RESENT', 'CONVERTED');

-- CreateTable
CREATE TABLE "questions" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "status" "QuestionStatus" NOT NULL,
    "locale" "Locale" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "body" TEXT NOT NULL,
    "category_id" UUID,
    "asker_name" VARCHAR(100) NOT NULL,
    "asker_email" VARCHAR(320) NOT NULL,
    "user_id" UUID,
    "verified_at" TIMESTAMPTZ,
    "assigned_to_id" UUID,
    "assigned_by_id" UUID,
    "assigned_at" TIMESTAMPTZ,
    "answer_html" TEXT,
    "answered_by_id" UUID,
    "answered_at" TIMESTAMPTZ,
    "review_note" VARCHAR(1000),
    "closed_reason" "QuestionCloseReason",
    "closed_note" VARCHAR(1000),
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ,
    "answer_email_status" "QuestionEmailStatus" NOT NULL DEFAULT 'NONE',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_attachments" (
    "id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "file_name" VARCHAR(150) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size" INTEGER NOT NULL,
    "storage_key" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "question_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_events" (
    "id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "actor_id" UUID,
    "type" "QuestionEventType" NOT NULL,
    "note" VARCHAR(1000),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "question_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "questions_number_key" ON "questions"("number");

-- CreateIndex
CREATE INDEX "questions_status_created_at_idx" ON "questions"("status", "created_at");

-- CreateIndex
CREATE INDEX "questions_assigned_to_id_status_idx" ON "questions"("assigned_to_id", "status");

-- CreateIndex
CREATE INDEX "questions_user_id_created_at_idx" ON "questions"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "questions_asker_email_idx" ON "questions"("asker_email");

-- CreateIndex
CREATE INDEX "questions_category_id_idx" ON "questions"("category_id");

-- CreateIndex
CREATE INDEX "questions_assigned_by_id_idx" ON "questions"("assigned_by_id");

-- CreateIndex
CREATE INDEX "questions_answered_by_id_idx" ON "questions"("answered_by_id");

-- CreateIndex
CREATE INDEX "questions_closed_by_id_idx" ON "questions"("closed_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "question_attachments_storage_key_key" ON "question_attachments"("storage_key");

-- CreateIndex
CREATE INDEX "question_attachments_question_id_idx" ON "question_attachments"("question_id");

-- CreateIndex
CREATE INDEX "question_events_question_id_created_at_idx" ON "question_events"("question_id", "created_at");

-- CreateIndex
CREATE INDEX "question_events_actor_id_idx" ON "question_events"("actor_id");

-- CreateIndex
CREATE INDEX "articles_source_question_id_idx" ON "articles"("source_question_id");

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_source_question_id_fkey" FOREIGN KEY ("source_question_id") REFERENCES "questions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_answered_by_id_fkey" FOREIGN KEY ("answered_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_attachments" ADD CONSTRAINT "question_attachments_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_events" ADD CONSTRAINT "question_events_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_events" ADD CONSTRAINT "question_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
```

- [ ] **Step 5: The test helper truncates the new tables**

`tests/db/content-helpers.ts`:

```ts
const CONTENT_TABLES =
  '"users", "sessions", "accounts", "verifications", "rate_limits", "question_events", "question_attachments", "questions", "article_chunks", "article_translations", "articles", "category_translations", "categories"';
```

- [ ] **Step 6: Database tests pass, and the schema matches the database**

Run: `npm run test:db`
Expected: `20261214000100_questions` is applied; every db test passes, among them the existing "has the hand-written HNSW index and the three trigram indexes".

Run: `DATABASE_URL=postgresql://ufaq:ufaq@localhost:5432/ufaq_test npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`
Expected: the only statement printed is `DROP INDEX "article_chunks_embedding_hnsw";` (the hand-written index Prisma does not know). Any other statement means the migration and the schema disagree: fix the migration file, never the database by hand.

- [ ] **Step 7: Commit**

```bash
npx tsc --noEmit && npx eslint src tests
git add prisma tests
git commit -m "feat(2A): question tables: questions, attachments, events, and the foreign key from articles

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Question settings and their card

**Files:**
- Create: `src/features/settings/_internal/question-settings.ts`, `question-settings.test.ts`, `question-settings.service.ts`, `src/features/settings/components/question-settings-card.tsx`, `src/app/api/v1/admin/settings/questions/route.ts`, `src/shared/lib/i18n/messages/questions.ts`, `tests/db/question-settings.db.test.ts`
- Modify: `src/features/settings/index.ts`, `src/features/settings/server.ts`, `src/shared/lib/i18n/messages.ts`, `src/app/admin/(admin-only)/settings/page.tsx`, `e2e/settings.spec.ts`

**Interfaces:**
- Produces, from `@/features/settings/server`:
  - `type QuestionMode = "OPEN" | "LOGIN" | "CLOSED"`
  - `interface QuestionSettings { questionMode: QuestionMode; answerReview: boolean }`
  - `QUESTION_SETTINGS_DEFAULT: QuestionSettings` (`{ questionMode: "CLOSED", answerReview: false }`)
  - `questionSettingsInput` (zod), `questionSettingsFromRows(rows): QuestionSettings`
  - `readQuestionSettings(): Promise<QuestionSettings>` (throws when the database cannot be read)
  - `getQuestionSettings(): Promise<QuestionSettings>` (never throws; the default on failure)
  - `saveQuestionSettings(input: QuestionSettings): Promise<QuestionSettings>`
- Produces, from `@/features/settings`: `QuestionSettingsCard`, `type QuestionSettings`, `type QuestionMode`.

- [ ] **Step 1: Write the failing unit test**

Create `src/features/settings/_internal/question-settings.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { QUESTION_SETTINGS_DEFAULT, questionSettingsFromRows, questionSettingsInput } from "./question-settings";

describe("question settings (spec 2 §3)", () => {
  it("is closed, with answers sent at once, until an ADMIN says otherwise", () => {
    expect(QUESTION_SETTINGS_DEFAULT).toEqual({ questionMode: "CLOSED", answerReview: false });
    expect(questionSettingsFromRows([])).toEqual(QUESTION_SETTINGS_DEFAULT);
  });

  it("reads the two keys and ignores the others", () => {
    const rows = [
      { key: "questionMode", value: "LOGIN" },
      { key: "answerReview", value: true },
      { key: "siteName", value: { th: "x", en: "y" } },
    ];
    expect(questionSettingsFromRows(rows)).toEqual({ questionMode: "LOGIN", answerReview: true });
  });

  it("counts a value of the wrong shape as the default, key by key", () => {
    expect(questionSettingsFromRows([{ key: "questionMode", value: "ANYONE" }, { key: "answerReview", value: true }])).toEqual({
      questionMode: "CLOSED",
      answerReview: true,
    });
    expect(questionSettingsFromRows([{ key: "questionMode", value: "OPEN" }, { key: "answerReview", value: "yes" }])).toEqual({
      questionMode: "OPEN",
      answerReview: false,
    });
  });

  it("accepts the whole form and nothing else", () => {
    expect(questionSettingsInput.safeParse({ questionMode: "OPEN", answerReview: true }).success).toBe(true);
    expect(questionSettingsInput.safeParse({ questionMode: "OPEN" }).success).toBe(false);
    expect(questionSettingsInput.safeParse({ questionMode: "open", answerReview: false }).success).toBe(false);
    expect(questionSettingsInput.safeParse({ questionMode: "OPEN", answerReview: false, extra: 1 }).success).toBe(false);
  });
});
```

Run: `npx vitest run src/features/settings/_internal/question-settings.test.ts`
Expected: FAIL, the module does not exist.

- [ ] **Step 2: The pure module**

Create `src/features/settings/_internal/question-settings.ts`:

```ts
import { z } from "zod";

/** Who may send a question (spec 2 §3): anyone, signed-in people only, or no one. */
export const QUESTION_MODES = ["OPEN", "LOGIN", "CLOSED"] as const;
export type QuestionMode = (typeof QUESTION_MODES)[number];

export interface QuestionSettings {
  questionMode: QuestionMode;
  /** true: an answer written by STAFF waits for a supervisor before it is sent */
  answerReview: boolean;
}

/** The `key` values of the `settings` table that belong to the question system. */
export const QUESTION_SETTING_KEYS = ["questionMode", "answerReview"] as const;
export type QuestionSettingKey = (typeof QUESTION_SETTING_KEYS)[number];

/** Closed until an ADMIN has named supervisors and set up email, then opens it (spec 2 §3). */
export const QUESTION_SETTINGS_DEFAULT: QuestionSettings = { questionMode: "CLOSED", answerReview: false };

/** The whole card, sent with PUT. */
export const questionSettingsInput = z.strictObject({
  questionMode: z.enum(QUESTION_MODES),
  answerReview: z.boolean(),
});

const storedMode = z.enum(QUESTION_MODES);
const storedFlag = z.boolean();

/** The question settings from rows of the `settings` table. A missing row, or a value of the wrong shape, is the default. */
export function questionSettingsFromRows(rows: ReadonlyArray<{ key: string; value: unknown }>): QuestionSettings {
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const mode = storedMode.safeParse(byKey.get("questionMode"));
  const review = storedFlag.safeParse(byKey.get("answerReview"));
  return {
    questionMode: mode.success ? mode.data : QUESTION_SETTINGS_DEFAULT.questionMode,
    answerReview: review.success ? review.data : QUESTION_SETTINGS_DEFAULT.answerReview,
  };
}
```

Run: `npx vitest run src/features/settings/_internal/question-settings.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 3: Write the failing database test**

Create `tests/db/question-settings.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as getRoute, PUT as putRoute } from "@/app/api/v1/admin/settings/questions/route";
import { getQuestionSettings, readQuestionSettings, readSettings, saveQuestionSettings, saveSettings } from "@/features/settings/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, resetContent, signedIn } from "./content-helpers";

const PATH = "/api/v1/admin/settings/questions";
const CLOSED = { questionMode: "CLOSED", answerReview: false };
const OPEN_REVIEWED = { questionMode: "OPEN", answerReview: true };

beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
});

afterAll(async () => {
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});

describe("the question settings service", () => {
  it("reads the defaults from an empty table", async () => {
    expect(await readQuestionSettings()).toEqual(CLOSED);
    expect(await getQuestionSettings()).toEqual(CLOSED);
  });

  it("saves the two keys and reads them back; a second save updates the same rows", async () => {
    expect(await saveQuestionSettings({ questionMode: "OPEN", answerReview: true })).toEqual(OPEN_REVIEWED);
    expect(await readQuestionSettings()).toEqual(OPEN_REVIEWED);
    await saveQuestionSettings({ questionMode: "LOGIN", answerReview: false });
    expect(await readQuestionSettings()).toEqual({ questionMode: "LOGIN", answerReview: false });
    expect(await prisma.setting.count()).toBe(2);
  });

  it("leaves the site settings alone, and the site settings leave it alone", async () => {
    await saveQuestionSettings({ questionMode: "OPEN", answerReview: true });
    await saveSettings({ siteName: { th: "ศูนย์ช่วยเหลือ", en: "" }, contactEmail: "", privacyPolicy: { th: "", en: "" } });
    expect(await readQuestionSettings()).toEqual(OPEN_REVIEWED);
    expect((await readSettings()).siteName.th).toBe("ศูนย์ช่วยเหลือ");
    expect(await prisma.setting.count()).toBe(5);
  });
});

describe("/api/v1/admin/settings/questions", () => {
  it("answers 401 without a session and 403 to everyone but an ADMIN", async () => {
    expect((await getRoute(apiRequest("GET", PATH))).status).toBe(401);
    expect((await putRoute(apiRequest("PUT", PATH, { body: OPEN_REVIEWED }))).status).toBe(401);
    for (const role of ["USER", "STAFF", "SUPERVISOR"] as const) {
      const { cookie } = await signedIn(role);
      expect((await getRoute(apiRequest("GET", PATH, { cookie }))).status, role).toBe(403);
      expect((await putRoute(apiRequest("PUT", PATH, { cookie, body: OPEN_REVIEWED }))).status, role).toBe(403);
    }
    expect(await prisma.setting.count()).toBe(0);
  });

  it("lets an ADMIN read and save", async () => {
    const { cookie } = await signedIn("ADMIN");
    expect(await (await getRoute(apiRequest("GET", PATH, { cookie }))).json()).toMatchObject({ success: true, data: CLOSED });
    const saved = await putRoute(apiRequest("PUT", PATH, { cookie, body: OPEN_REVIEWED }));
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ success: true, data: OPEN_REVIEWED });
    expect(await readQuestionSettings()).toEqual(OPEN_REVIEWED);
  });

  it("refuses a wrong body (422) and another origin (403), and stores nothing", async () => {
    const { cookie } = await signedIn("ADMIN");
    expect((await putRoute(apiRequest("PUT", PATH, { cookie, body: { questionMode: "ANYONE", answerReview: true } }))).status).toBe(422);
    expect((await putRoute(apiRequest("PUT", PATH, { cookie, body: OPEN_REVIEWED, origin: "https://evil.example" }))).status).toBe(403);
    expect(await prisma.setting.count()).toBe(0);
  });
});
```

Run: `npx tsc --noEmit`
Expected: FAIL, the route and the service do not exist.

- [ ] **Step 4: The service**

Create `src/features/settings/_internal/question-settings.service.ts`:

```ts
import "server-only";
import { cache } from "react";
import type { Prisma } from "@/generated/prisma";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import {
  QUESTION_SETTING_KEYS,
  QUESTION_SETTINGS_DEFAULT,
  questionSettingsFromRows,
  type QuestionSettingKey,
  type QuestionSettings,
} from "./question-settings";

/** The saved question settings. Throws when the database cannot be read: the settings card must never show defaults instead. */
export async function readQuestionSettings(): Promise<QuestionSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { in: [...QUESTION_SETTING_KEYS] } }, select: { key: true, value: true } });
  return questionSettingsFromRows(rows);
}

/**
 * The question settings for a page or an API. Never throws: when the read fails, questions count as closed and the
 * failure is logged, so a settings problem can close the question form but never open it (spec 2 §3). React `cache`
 * gives one read per request; outside a server render it simply calls through.
 */
export const getQuestionSettings: () => Promise<QuestionSettings> = cache(async () => {
  try {
    return await readQuestionSettings();
  } catch (err) {
    logger.error("question settings could not be read: questions count as closed", {
      component: "settings",
      err: err instanceof Error ? err.name : typeof err,
    });
    return QUESTION_SETTINGS_DEFAULT;
  }
});

/** Save the whole card. Questions already in the system keep moving whatever is chosen here. */
export async function saveQuestionSettings(input: QuestionSettings): Promise<QuestionSettings> {
  const values: Record<QuestionSettingKey, Prisma.InputJsonValue> = {
    questionMode: input.questionMode,
    answerReview: input.answerReview,
  };
  await prisma.$transaction(
    QUESTION_SETTING_KEYS.map((key) => prisma.setting.upsert({ where: { key }, create: { key, value: values[key] }, update: { value: values[key] } })),
  );
  return { questionMode: input.questionMode, answerReview: input.answerReview };
}
```

`src/features/settings/server.ts`, add:

```ts
export {
  QUESTION_MODES,
  QUESTION_SETTINGS_DEFAULT,
  questionSettingsFromRows,
  questionSettingsInput,
  type QuestionMode,
  type QuestionSettings,
} from "./_internal/question-settings";
export { getQuestionSettings, readQuestionSettings, saveQuestionSettings } from "./_internal/question-settings.service";
```

- [ ] **Step 5: The route**

Create `src/app/api/v1/admin/settings/questions/route.ts`:

```ts
import { ADMIN_ROLES, requireRole } from "@/features/auth/server";
import { questionSettingsInput, readQuestionSettings, saveQuestionSettings } from "@/features/settings/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { logger } from "@/shared/lib/infra/logger";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** The question settings, for the card in /admin/settings (spec 2 §3). */
export async function GET(request: Request) {
  try {
    await requireRole(ADMIN_ROLES, request.headers);
    return ok(await readQuestionSettings());
  } catch (error) {
    return handleApiError(error);
  }
}

/** Save the card: who may ask, and whether a supervisor reviews answers before they are sent. */
export async function PUT(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const admin = await requireRole(ADMIN_ROLES, request.headers);
    const input = questionSettingsInput.parse(await readJson(request));
    const saved = await saveQuestionSettings(input);
    logger.info("question settings saved", { component: "settings", actorId: admin.id, questionMode: saved.questionMode, answerReview: saved.answerReview });
    return ok(saved);
  } catch (error) {
    return handleApiError(error);
  }
}
```

Run: `npx tsc --noEmit && npm run test:db`
Expected: tsc clean; every db test passes, `question-settings.db.test.ts` with 6 tests.

- [ ] **Step 6: Messages**

Create `src/shared/lib/i18n/messages/questions.ts`:

```ts
import type { Message } from "../messages";

/** The question system (spec 2). This slice starts with the card in /admin/settings; plans 2B to 2D add to it. */
export const MESSAGES: Record<string, Message> = {
  "qset.title": { th: "ระบบคำถาม", en: "Questions" },
  "qset.hint": {
    th: "มีผลกับคำถามใหม่เท่านั้น คำถามที่อยู่ในระบบแล้วเดินต่อตามปกติ",
    en: "Applies to new questions only. Questions already in the system keep moving.",
  },
  "qset.mode.legend": { th: "การรับคำถาม", en: "Who may ask" },
  "qset.mode.OPEN": { th: "เปิดรับทั่วไป", en: "Open to everyone" },
  "qset.mode.OPEN.hint": {
    th: "ใครก็ถามได้ ผู้ที่ไม่ได้เข้าสู่ระบบต้องยืนยันอีเมลก่อน",
    en: "Anyone may ask. People who are not signed in confirm their email first.",
  },
  "qset.mode.LOGIN": { th: "ต้องเข้าสู่ระบบ", en: "Signed-in people only" },
  "qset.mode.LOGIN.hint": { th: "ต้องเข้าสู่ระบบก่อนจึงถามได้", en: "A person signs in before asking." },
  "qset.mode.CLOSED": { th: "ปิดรับ", en: "Closed" },
  "qset.mode.CLOSED.hint": { th: "ปุ่มถามเจ้าหน้าที่ไม่แสดงบน Portal", en: "The Portal shows no way to ask." },
  "qset.review.legend": { th: "การส่งคำตอบ", en: "Sending answers" },
  "qset.review.off": { th: "ส่งทันที", en: "Send at once" },
  "qset.review.off.hint": { th: "คำตอบถึงผู้ถามทันทีที่เจ้าหน้าที่กดส่ง", en: "The asker gets the answer as soon as staff send it." },
  "qset.review.on": { th: "หัวหน้างานตรวจก่อนส่ง", en: "A supervisor reviews first" },
  "qset.review.on.hint": {
    th: "คำตอบของเจ้าหน้าที่รอหัวหน้างานอนุมัติ คำตอบของหัวหน้างานและผู้ดูแลระบบส่งทันที",
    en: "Answers by staff wait for a supervisor. Answers by supervisors and administrators are sent at once.",
  },
  "qset.save": { th: "บันทึกการตั้งค่าคำถาม", en: "Save question settings" },
  "qset.saving": { th: "กำลังบันทึก…", en: "Saving…" },
  "qset.saved": { th: "บันทึกแล้ว", en: "Saved" },
  "qset.error.forbidden": { th: "คุณไม่มีสิทธิ์บันทึกค่าตั้ง กรุณาเข้าสู่ระบบใหม่", en: "You are not allowed to save settings. Please sign in again." },
  "qset.error.network": { th: "เชื่อมต่อไม่ได้ กรุณาลองใหม่", en: "Could not connect. Please try again." },
  "qset.error.generic": { th: "บันทึกไม่สำเร็จ กรุณาลองใหม่", en: "Could not save. Please try again." },
};
```

`src/shared/lib/i18n/messages.ts`: import the slice and spread it last in `UI_MESSAGES`:

```ts
import { MESSAGES as questions } from "./messages/questions";
```

```ts
  ...questions,
```

- [ ] **Step 7: The card**

Create `src/features/settings/components/question-settings-card.tsx`:

```tsx
"use client";

import { useId, useState, type FormEvent } from "react";
import { BTN_PRIMARY } from "@/shared/components/ui";
import { adminFetch, apiErrorCode } from "@/shared/lib/http/admin-fetch";
import { useT } from "@/shared/lib/i18n/client";
import { QUESTION_MODES, type QuestionMode, type QuestionSettings } from "../_internal/question-settings";

const QUESTION_SETTINGS_API = "/api/v1/admin/settings/questions";

const errorKey = (code: string): string =>
  code === "UNAUTHORIZED" || code === "FORBIDDEN" ? "qset.error.forbidden" : code === "NETWORK" ? "qset.error.network" : "qset.error.generic";

const OPTION = "flex cursor-pointer items-start gap-3 rounded-[12px] border border-line px-4 py-3 has-[:checked]:border-brand has-[:checked]:bg-soft";

/** The "ระบบคำถาม" card of /admin/settings (spec 2 §3): who may ask, and whether a supervisor reviews answers. Saved on its own. */
export function QuestionSettingsCard({ initial }: { initial: QuestionSettings }) {
  const t = useT();
  const modeName = useId();
  const reviewName = useId();
  const [questionMode, setQuestionMode] = useState<QuestionMode>(initial.questionMode);
  const [answerReview, setAnswerReview] = useState(initial.answerReview);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [problem, setProblem] = useState<string | null>(null);

  const touched = () => setState((current) => (current === "saved" ? "idle" : current));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setState("saving");
    setProblem(null);
    try {
      await adminFetch<QuestionSettings>("PUT", QUESTION_SETTINGS_API, { questionMode, answerReview });
      setState("saved");
    } catch (error) {
      setProblem(errorKey(apiErrorCode(error)));
      setState("idle");
    }
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-5 rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]"
      data-testid="question-settings"
    >
      <div>
        <h2 className="text-card font-bold">{t("qset.title")}</h2>
        <p className="text-body text-ink-2">{t("qset.hint")}</p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-body font-semibold">{t("qset.mode.legend")}</legend>
        {QUESTION_MODES.map((mode) => (
          <label key={mode} className={OPTION}>
            <input
              type="radio"
              name={modeName}
              value={mode}
              checked={questionMode === mode}
              onChange={() => {
                setQuestionMode(mode);
                touched();
              }}
              className="mt-1 size-4 shrink-0 accent-[var(--brand-deep)]"
            />
            <span className="flex flex-col">
              <span className="text-body font-semibold text-ink">{t(`qset.mode.${mode}`)}</span>
              <span className="text-note text-ink-2">{t(`qset.mode.${mode}.hint`)}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-body font-semibold">{t("qset.review.legend")}</legend>
        {([false, true] as const).map((review) => {
          const key = review ? "qset.review.on" : "qset.review.off";
          return (
            <label key={key} className={OPTION}>
              <input
                type="radio"
                name={reviewName}
                checked={answerReview === review}
                onChange={() => {
                  setAnswerReview(review);
                  touched();
                }}
                className="mt-1 size-4 shrink-0 accent-[var(--brand-deep)]"
              />
              <span className="flex flex-col">
                <span className="text-body font-semibold text-ink">{t(key)}</span>
                <span className="text-note text-ink-2">{t(`${key}.hint`)}</span>
              </span>
            </label>
          );
        })}
      </fieldset>

      {problem ? (
        <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]" data-testid="question-settings-problem">
          {t(problem)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={state === "saving"} className={BTN_PRIMARY}>
          {state === "saving" ? t("qset.saving") : t("qset.save")}
        </button>
        {state === "saved" ? (
          <span role="status" className="text-body text-ink-2" data-testid="question-settings-saved">
            {t("qset.saved")}
          </span>
        ) : null}
      </div>
    </form>
  );
}
```

`src/features/settings/index.ts`, add:

```ts
export type { QuestionMode, QuestionSettings } from "./_internal/question-settings";
export { QuestionSettingsCard } from "./components/question-settings-card";
```

`src/app/admin/(admin-only)/settings/page.tsx`: read both groups and draw the card under the form.

```tsx
import { requireAdminPage } from "@/features/auth/server";
import { QuestionSettingsCard, SettingsForm } from "@/features/settings";
import { readQuestionSettings, readSettings } from "@/features/settings/server";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { translate } from "@/shared/lib/i18n/translate";

/** An ADMIN sets the site name, the contact email, the privacy policy (spec §9) and the question system (spec 2 §3). */
export default async function AdminSettingsPage() {
  await requireAdminPage("/admin/settings");
  const locale = await getCookieLocale();
  const [settings, questionSettings] = await Promise.all([readSettings(), readQuestionSettings()]);
  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-title font-bold">{translate(locale, "settings.title")}</h1>
        <p className="text-ink-2">{translate(locale, "settings.sub")}</p>
      </div>
      <SettingsForm initial={settings} />
      <QuestionSettingsCard initial={questionSettings} />
    </section>
  );
}
```

Run: `npx tsc --noEmit && npx eslint src && npx vitest run`
Expected: clean; all unit tests pass, among them the message test that checks every key has `th` and `en`, and the type-scale test.

- [ ] **Step 8: E2E test**

Append to `e2e/settings.spec.ts`:

```ts
const QUESTION_SETTINGS_API = "/api/v1/admin/settings/questions";
const QUESTIONS_CLOSED = { questionMode: "CLOSED", answerReview: false };

test("an admin opens the question system and turns answer review on, and the choice is kept", async ({ page }) => {
  await signInAsAdmin(page, "/admin/settings");
  await adminApi(page, "put", QUESTION_SETTINGS_API, QUESTIONS_CLOSED);
  try {
    await page.reload();
    const card = page.getByTestId("question-settings");
    await expect(card.getByRole("heading", { level: 2, name: "ระบบคำถาม" })).toBeVisible();
    await expect(card.getByRole("radio", { name: /^ปิดรับ/ })).toBeChecked();
    await expect(card.getByRole("radio", { name: /^ส่งทันที/ })).toBeChecked();

    await card.getByRole("radio", { name: /^เปิดรับทั่วไป/ }).check();
    await card.getByRole("radio", { name: /^หัวหน้างานตรวจก่อนส่ง/ }).check();
    await card.getByRole("button", { name: "บันทึกการตั้งค่าคำถาม" }).click();
    await expect(page.getByTestId("question-settings-saved")).toHaveText("บันทึกแล้ว");

    await page.reload();
    await expect(card.getByRole("radio", { name: /^เปิดรับทั่วไป/ })).toBeChecked();
    await expect(card.getByRole("radio", { name: /^หัวหน้างานตรวจก่อนส่ง/ })).toBeChecked();
  } finally {
    // Other specs, and later plans, expect a closed question system unless they open it themselves.
    await adminApi(page, "put", QUESTION_SETTINGS_API, QUESTIONS_CLOSED);
  }
});
```

(The full E2E run happens in Task 6.)

- [ ] **Step 9: Commit**

```bash
git add src tests e2e
git commit -m "feat(2A): question settings: who may ask and answer review, with their card in /admin/settings

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The file store

**Files:**
- Create: `src/shared/lib/storage/file-store.ts`, `disk-store.ts`, `disk-store.test.ts`, `index.ts`
- Modify: `src/shared/lib/env.ts`, `src/shared/lib/env.test.ts`, `.env.example`

**Interfaces:**
- Produces, from `@/shared/lib/storage`:
  - `interface FileStore { put(key: string, data: Uint8Array): Promise<void>; open(key: string): Promise<StoredFile | null>; delete(key: string): Promise<void> }`
  - `interface StoredFile { size: number; stream: ReadableStream<Uint8Array> }`
  - `newStorageKey(): string` (a random UUID), `isStorageKey(key: string): boolean`
  - `getFileStore(): FileStore` (one store per process, rooted at `UPLOAD_DIR` or `.local-services/uploads`)
  - `class DiskFileStore implements FileStore` (constructor takes the root directory)

- [ ] **Step 1: Write the failing test**

Create `src/shared/lib/storage/disk-store.test.ts`:

```ts
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DiskFileStore } from "./disk-store";
import { isStorageKey, newStorageKey } from "./file-store";

let root: string;
let store: DiskFileStore;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "ufaq-store-"));
  // A directory that does not exist yet: the store makes it on the first write.
  store = new DiskFileStore(path.join(root, "uploads"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const bytesOf = async (stream: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(stream).arrayBuffer());

describe("storage keys", () => {
  it("makes a new UUID each time", () => {
    const a = newStorageKey();
    expect(isStorageKey(a)).toBe(true);
    expect(newStorageKey()).not.toBe(a);
  });

  it("accepts nothing but a UUID", () => {
    for (const bad of ["", "a.pdf", "../etc/passwd", "0b0f6f0e-0000-4000-8000-000000000001/x", " 0b0f6f0e-0000-4000-8000-000000000001"]) {
      expect(isStorageKey(bad), bad).toBe(false);
    }
  });
});

describe("DiskFileStore", () => {
  it("stores bytes and gives them back with their size", async () => {
    const key = newStorageKey();
    const data = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0, 255]);
    await store.put(key, data);
    const file = await store.open(key);
    expect(file?.size).toBe(7);
    expect(await bytesOf(file!.stream)).toEqual(data);
  });

  it("leaves no temporary file behind", async () => {
    const key = newStorageKey();
    await store.put(key, new Uint8Array([1, 2, 3]));
    expect(await readdir(path.join(root, "uploads"))).toEqual([key]);
  });

  it("answers null for a file that is not there", async () => {
    expect(await store.open(newStorageKey())).toBeNull();
  });

  it("refuses to write a key twice", async () => {
    const key = newStorageKey();
    await store.put(key, new Uint8Array([1]));
    await expect(store.put(key, new Uint8Array([2]))).rejects.toThrow();
    expect(await bytesOf((await store.open(key))!.stream)).toEqual(new Uint8Array([1]));
  });

  it("deletes a file, and deleting again is not an error", async () => {
    const key = newStorageKey();
    await store.put(key, new Uint8Array([1]));
    await store.delete(key);
    expect(await store.open(key)).toBeNull();
    await expect(store.delete(key)).resolves.toBeUndefined();
  });

  it("refuses a key that is not a UUID, on every call", async () => {
    await expect(store.put("../outside", new Uint8Array([1]))).rejects.toThrow("storage key");
    await expect(store.open("../outside")).rejects.toThrow("storage key");
    await expect(store.delete("../outside")).rejects.toThrow("storage key");
    expect(await readdir(root)).toEqual([]);
  });
});
```

Run: `npx vitest run src/shared/lib/storage`
Expected: FAIL, the modules do not exist.

- [ ] **Step 2: The interface and the keys**

Create `src/shared/lib/storage/file-store.ts`:

```ts
import { randomUUID } from "node:crypto";

export interface StoredFile {
  size: number;
  stream: ReadableStream<Uint8Array>;
}

/**
 * Where uploaded files live (spec 2 §9). Callers never see a path: they hold a storage key, which the store made and
 * the database remembers. A second implementation (object storage) can replace the disk without touching a caller.
 */
export interface FileStore {
  /** Writes a new file. Rejects when the key is already taken. */
  put(key: string, data: Uint8Array): Promise<void>;
  /** The file, or null when there is none under this key. */
  open(key: string): Promise<StoredFile | null>;
  /** Removes the file. Not an error when it is already gone. */
  delete(key: string): Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A key for a new file. Never built from anything a sender gave: not a name, not an extension. */
export function newStorageKey(): string {
  return randomUUID();
}

export function isStorageKey(key: string): boolean {
  return UUID.test(key);
}
```

- [ ] **Step 3: The disk store**

Create `src/shared/lib/storage/disk-store.ts`:

```ts
import { createReadStream } from "node:fs";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { isStorageKey, type FileStore, type StoredFile } from "./file-store";

const isMissing = (error: unknown): boolean => (error as NodeJS.ErrnoException | null)?.code === "ENOENT";

/** Files in one flat directory, each named by its storage key. */
export class DiskFileStore implements FileStore {
  constructor(private readonly root: string) {}

  /** The only place a key becomes a path: a key that is not a UUID never reaches the file system. */
  private pathOf(key: string): string {
    if (!isStorageKey(key)) throw new Error("invalid storage key");
    return path.join(this.root, key);
  }

  async put(key: string, data: Uint8Array): Promise<void> {
    const target = this.pathOf(key);
    await mkdir(this.root, { recursive: true });
    const part = `${target}.part`;
    try {
      // "wx" refuses an existing file; the rename makes the finished file appear at once, never half written.
      await writeFile(part, data, { flag: "wx" });
      if (await stat(target).then(() => true, () => false)) throw new Error("storage key is already taken");
      await rename(part, target);
    } catch (error) {
      await rm(part, { force: true });
      throw error;
    }
  }

  async open(key: string): Promise<StoredFile | null> {
    const target = this.pathOf(key);
    try {
      const { size } = await stat(target);
      return { size, stream: Readable.toWeb(createReadStream(target)) as ReadableStream<Uint8Array> };
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathOf(key), { force: true });
  }
}
```

Create `src/shared/lib/storage/index.ts`:

```ts
import "server-only";
import path from "node:path";
import { DiskFileStore } from "./disk-store";
import type { FileStore } from "./file-store";

export { DiskFileStore } from "./disk-store";
export { isStorageKey, newStorageKey, type FileStore, type StoredFile } from "./file-store";

/** Development default; .gitignore covers it. Production sets UPLOAD_DIR to a directory that survives a deploy. */
export const DEFAULT_UPLOAD_DIR = ".local-services/uploads";

let store: FileStore | undefined;

/** The file store of this process, rooted at UPLOAD_DIR. */
export function getFileStore(): FileStore {
  store ??= new DiskFileStore(path.resolve(process.env.UPLOAD_DIR || DEFAULT_UPLOAD_DIR));
  return store;
}
```

Run: `npx vitest run src/shared/lib/storage`
Expected: PASS, 8 tests.

- [ ] **Step 4: The environment variable**

Add a test at the end of `describe("validateEnv", ...)` in `src/shared/lib/env.test.ts` (`good` is the valid environment that file already builds):

```ts
  it("accepts UPLOAD_DIR and its absence, and rejects an empty one", () => {
    expect(() => validateEnv({ ...good, UPLOAD_DIR: "/var/lib/ufaq/uploads" } as unknown as NodeJS.ProcessEnv)).not.toThrow();
    expect(() => validateEnv(good)).not.toThrow();
    expect(() => validateEnv({ ...good, UPLOAD_DIR: "" } as unknown as NodeJS.ProcessEnv)).toThrow(/UPLOAD_DIR/);
  });
```

Run: `npx vitest run src/shared/lib/env.test.ts`
Expected: FAIL on the empty value.

`src/shared/lib/env.ts`, in `schema`:

```ts
  /** where uploaded files are kept; absent: .local-services/uploads (development) */
  UPLOAD_DIR: z.string().min(1).optional(),
```

Run: `npx vitest run src/shared/lib/env.test.ts`
Expected: PASS.

Append to `.env.example`:

```
# Where question attachments are stored. Optional in development (default: .local-services/uploads).
# In production, point it at a directory that survives a deploy and is backed up.
# UPLOAD_DIR=/var/lib/ufaq/uploads
```

- [ ] **Step 5: Commit**

```bash
npx tsc --noEmit && npx eslint src
git add src .env.example
git commit -m "feat(2A): a file store behind an interface, on disk, keyed by UUIDs the server makes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The question state table

**Files:**
- Create: `src/features/questions/_internal/transitions.ts`, `transitions.test.ts`, `src/features/questions/index.ts`

**Interfaces:**
- Consumes: `Role`, `QUESTION_MANAGER_ROLES`, `STAFF_ROLES` from `@/features/auth/roles` (Task 1).
- Produces, from `@/features/questions`:
  - `type QuestionStatus = "PENDING_VERIFY" | "OPEN" | "ASSIGNED" | "IN_REVIEW" | "ANSWERED" | "CLOSED"`
  - `type QuestionAction = "verify" | "assign" | "saveDraft" | "submit" | "approve" | "return" | "close" | "unassign"`
  - `interface QuestionActor { id: string; role: Role }`
  - `type TransitionResult = { ok: true; next: QuestionStatus } | { ok: false; reason: "forbidden" | "wrong_status" }`
  - `transition(question: { status: QuestionStatus; assignedToId: string | null }, action: QuestionAction, actor: QuestionActor | null, settings: { answerReview: boolean }): TransitionResult`
  - `assignable(user: { role: Role; isActive: boolean }): boolean`
  - Later plans map `forbidden` to HTTP 403 and `wrong_status` to HTTP 409.

- [ ] **Step 1: Write the failing test**

Create `src/features/questions/_internal/transitions.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { Role } from "@/features/auth/roles";
import { assignable, transition, type QuestionAction, type QuestionStatus } from "./transitions";

const STATUSES: QuestionStatus[] = ["PENDING_VERIFY", "OPEN", "ASSIGNED", "IN_REVIEW", "ANSWERED", "CLOSED"];
const actor = (role: Role, id = role.toLowerCase()) => ({ id, role });
const NO_REVIEW = { answerReview: false };
const REVIEW = { answerReview: true };
const at = (status: QuestionStatus, assignedToId: string | null = null) => ({ status, assignedToId });

/** Every status the action is allowed from, with the status it leads to; every other status must answer wrong_status. */
function expectTable(action: QuestionAction, who: ReturnType<typeof actor> | null, allowed: Partial<Record<QuestionStatus, QuestionStatus>>, assignedToId: string | null = null) {
  for (const status of STATUSES) {
    const result = transition(at(status, assignedToId), action, who, NO_REVIEW);
    if (status in allowed) expect(result, `${action} from ${status}`).toEqual({ ok: true, next: allowed[status] });
    else expect(result, `${action} from ${status}`).toEqual({ ok: false, reason: "wrong_status" });
  }
}

describe("verify", () => {
  it("opens a question that waits for its email, whoever holds the link", () => {
    expectTable("verify", null, { PENDING_VERIFY: "OPEN" });
    expectTable("verify", actor("USER"), { PENDING_VERIFY: "OPEN" });
  });
});

describe("assign", () => {
  it("is for supervisors and admins, from waiting, being answered or in review", () => {
    for (const role of ["SUPERVISOR", "ADMIN"] as const) {
      expectTable("assign", actor(role), { OPEN: "ASSIGNED", ASSIGNED: "ASSIGNED", IN_REVIEW: "ASSIGNED" });
    }
  });

  it("is refused to staff, users and no one", () => {
    for (const who of [actor("STAFF"), actor("USER"), null]) {
      expect(transition(at("OPEN"), "assign", who, NO_REVIEW)).toEqual({ ok: false, reason: "forbidden" });
    }
  });
});

describe("saveDraft and submit", () => {
  it("belong to the person the question is assigned to", () => {
    for (const role of ["STAFF", "SUPERVISOR", "ADMIN"] as const) {
      const me = actor(role, "me");
      expectTable("saveDraft", me, { ASSIGNED: "ASSIGNED" }, "me");
      expectTable("submit", me, { ASSIGNED: "ANSWERED" }, "me");
    }
  });

  it("are refused to anyone else, a supervisor included", () => {
    for (const who of [actor("STAFF", "other"), actor("SUPERVISOR", "other"), actor("ADMIN", "other"), null]) {
      expect(transition(at("ASSIGNED", "me"), "saveDraft", who, NO_REVIEW)).toEqual({ ok: false, reason: "forbidden" });
      expect(transition(at("ASSIGNED", "me"), "submit", who, NO_REVIEW)).toEqual({ ok: false, reason: "forbidden" });
    }
  });

  it("are refused to an assignee who is no longer staff", () => {
    expect(transition(at("ASSIGNED", "me"), "submit", actor("USER", "me"), NO_REVIEW)).toEqual({ ok: false, reason: "forbidden" });
  });

  it("send a STAFF answer to review when review is on, and everyone else's answer straight out", () => {
    expect(transition(at("ASSIGNED", "me"), "submit", actor("STAFF", "me"), REVIEW)).toEqual({ ok: true, next: "IN_REVIEW" });
    expect(transition(at("ASSIGNED", "me"), "submit", actor("SUPERVISOR", "me"), REVIEW)).toEqual({ ok: true, next: "ANSWERED" });
    expect(transition(at("ASSIGNED", "me"), "submit", actor("ADMIN", "me"), REVIEW)).toEqual({ ok: true, next: "ANSWERED" });
    expect(transition(at("ASSIGNED", "me"), "saveDraft", actor("STAFF", "me"), REVIEW)).toEqual({ ok: true, next: "ASSIGNED" });
  });
});

describe("approve and return", () => {
  it("are for supervisors and admins, on a question in review", () => {
    for (const role of ["SUPERVISOR", "ADMIN"] as const) {
      expectTable("approve", actor(role), { IN_REVIEW: "ANSWERED" }, "writer");
      expectTable("return", actor(role), { IN_REVIEW: "ASSIGNED" }, "writer");
    }
  });

  it("are refused to the writer and to users", () => {
    for (const who of [actor("STAFF", "writer"), actor("USER"), null]) {
      expect(transition(at("IN_REVIEW", "writer"), "approve", who, REVIEW)).toEqual({ ok: false, reason: "forbidden" });
      expect(transition(at("IN_REVIEW", "writer"), "return", who, REVIEW)).toEqual({ ok: false, reason: "forbidden" });
    }
  });
});

describe("close", () => {
  it("is for supervisors and admins, from every status before an answer", () => {
    for (const role of ["SUPERVISOR", "ADMIN"] as const) {
      expectTable("close", actor(role), { PENDING_VERIFY: "CLOSED", OPEN: "CLOSED", ASSIGNED: "CLOSED", IN_REVIEW: "CLOSED" });
    }
  });

  it("is refused to staff, even on their own question", () => {
    expect(transition(at("ASSIGNED", "me"), "close", actor("STAFF", "me"), NO_REVIEW)).toEqual({ ok: false, reason: "forbidden" });
  });
});

describe("unassign", () => {
  it("is the system's: it sends a question whose writer left back to the queue", () => {
    expectTable("unassign", null, { ASSIGNED: "OPEN" }, "gone");
  });

  it("is refused to every person", () => {
    for (const role of ["USER", "STAFF", "SUPERVISOR", "ADMIN"] as const) {
      expect(transition(at("ASSIGNED", "gone"), "unassign", actor(role), NO_REVIEW)).toEqual({ ok: false, reason: "forbidden" });
    }
  });
});

describe("an answered or closed question", () => {
  it("accepts no action at all", () => {
    const actions: QuestionAction[] = ["verify", "assign", "saveDraft", "submit", "approve", "return", "close", "unassign"];
    for (const status of ["ANSWERED", "CLOSED"] as const) {
      for (const action of actions) {
        const who = action === "unassign" || action === "verify" ? null : actor("ADMIN", "me");
        expect(transition(at(status, "me"), action, who, REVIEW), `${action} from ${status}`).toEqual({ ok: false, reason: "wrong_status" });
      }
    }
  });
});

describe("assignable", () => {
  it("is every active member of staff", () => {
    for (const role of ["STAFF", "SUPERVISOR", "ADMIN"] as const) expect(assignable({ role, isActive: true }), role).toBe(true);
  });

  it("is never a user, and never a closed account", () => {
    expect(assignable({ role: "USER", isActive: true })).toBe(false);
    expect(assignable({ role: "STAFF", isActive: false })).toBe(false);
  });
});
```

Run: `npx vitest run src/features/questions`
Expected: FAIL, the module does not exist.

- [ ] **Step 2: The state table**

Create `src/features/questions/_internal/transitions.ts`:

```ts
import { QUESTION_MANAGER_ROLES, STAFF_ROLES, type Role } from "@/features/auth/roles";

export type QuestionStatus = "PENDING_VERIFY" | "OPEN" | "ASSIGNED" | "IN_REVIEW" | "ANSWERED" | "CLOSED";

/**
 * Everything that moves a question (spec 2 §5). "saveDraft" keeps the status; it is here because it shares the rule
 * "only the assignee, only while ASSIGNED". "unassign" is the system's: the assignee's account was closed, deleted
 * or lowered to USER.
 */
export type QuestionAction = "verify" | "assign" | "saveDraft" | "submit" | "approve" | "return" | "close" | "unassign";

export interface QuestionActor {
  id: string;
  role: Role;
}

/** forbidden: this person may never do this here (HTTP 403). wrong_status: someone got there first (HTTP 409). */
export type TransitionResult = { ok: true; next: QuestionStatus } | { ok: false; reason: "forbidden" | "wrong_status" };

type Who = "anyone" | "manager" | "assignee" | "system";

const RULES: Record<QuestionAction, { who: Who; from: Partial<Record<QuestionStatus, QuestionStatus>> }> = {
  verify: { who: "anyone", from: { PENDING_VERIFY: "OPEN" } },
  assign: { who: "manager", from: { OPEN: "ASSIGNED", ASSIGNED: "ASSIGNED", IN_REVIEW: "ASSIGNED" } },
  saveDraft: { who: "assignee", from: { ASSIGNED: "ASSIGNED" } },
  submit: { who: "assignee", from: { ASSIGNED: "ANSWERED" } },
  approve: { who: "manager", from: { IN_REVIEW: "ANSWERED" } },
  return: { who: "manager", from: { IN_REVIEW: "ASSIGNED" } },
  close: { who: "manager", from: { PENDING_VERIFY: "CLOSED", OPEN: "CLOSED", ASSIGNED: "CLOSED", IN_REVIEW: "CLOSED" } },
  unassign: { who: "system", from: { ASSIGNED: "OPEN" } },
};

function allowed(who: Who, actor: QuestionActor | null, assignedToId: string | null): boolean {
  switch (who) {
    case "anyone":
      return true;
    case "system":
      return actor === null;
    case "manager":
      return actor !== null && QUESTION_MANAGER_ROLES.includes(actor.role);
    case "assignee":
      return actor !== null && actor.id === assignedToId && STAFF_ROLES.includes(actor.role);
  }
}

/**
 * The one place that knows the state rules of spec 2 §5. Services call it, then write with
 * `WHERE id = ? AND status = ?` so that a rule checked here cannot be overtaken by another request.
 * `actor` null: the holder of the question's link, or the system.
 */
export function transition(
  question: { status: QuestionStatus; assignedToId: string | null },
  action: QuestionAction,
  actor: QuestionActor | null,
  settings: { answerReview: boolean },
): TransitionResult {
  const rule = RULES[action];
  if (!allowed(rule.who, actor, question.assignedToId)) return { ok: false, reason: "forbidden" };
  const next = rule.from[question.status];
  if (next === undefined) return { ok: false, reason: "wrong_status" };
  // Review is for answers written by STAFF: a supervisor's or an admin's own answer is sent at once (spec 2 §5).
  if (action === "submit" && settings.answerReview && actor?.role === "STAFF") return { ok: true, next: "IN_REVIEW" };
  return { ok: true, next };
}

/** Who a question can be handed to: every active member of staff, supervisors and admins included. */
export function assignable(user: { role: Role; isActive: boolean }): boolean {
  return user.isActive && STAFF_ROLES.includes(user.role);
}
```

Create `src/features/questions/index.ts`:

```ts
/** The client-safe face of the questions feature (spec 2). Plans 2B to 2D add components here. */
export {
  assignable,
  transition,
  type QuestionAction,
  type QuestionActor,
  type QuestionStatus,
  type TransitionResult,
} from "./_internal/transitions";
```

Run: `npx vitest run src/features/questions`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
npx tsc --noEmit && npx eslint src
git add src
git commit -m "feat(2A): the question state table: who may move a question, from where, to where

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Documents and the full run

**Files:**
- Modify: `README.md`, `docs/superpowers/specs/2026-12-14-u-faq-2-questions-design.md`

- [ ] **Step 1: Correct the spec (Decision 4)**

In `docs/superpowers/specs/2026-12-14-u-faq-2-questions-design.md`:

- §4, table `Question`: delete the row `convertedArticleId`.
- §4, after the index line of `Question`, add this paragraph:

```markdown
บทความที่แปลงจากคำถามชี้กลับมาที่คำถามด้วย `Article.sourceQuestionId` ซึ่งเป็นคอลัมน์ที่มีมาตั้งแต่ฉบับที่ 1 ฉบับนี้เพิ่ม foreign key ให้ (ลบคำถามแล้วเป็น null) ตาราง `Question` จึงไม่มีคอลัมน์ชี้ไปบทความ
```

- §8 "แปลงเป็น FAQ", third bullet becomes:

```markdown
- บทความถูกสร้างเป็นฉบับร่างเสมอ โดย `sourceQuestionId` ของบทความชี้มาที่คำถาม เมื่อคำถามมีบทความที่ชี้มา หน้าคำถามแสดงลิงก์ไปบทความแทนปุ่ม
```

- [ ] **Step 2: README**

In `README.md`, section "Users and settings":

- In the `/admin/users` bullet, after "add a staff member by email and role", the roles are named: change the sentence start to `add a person by email as staff, supervisor or admin before their first Microsoft 365 sign-in, change a role,`.
- Add a bullet at the end of the list:

```markdown
- Roles: `USER` < `STAFF` < `SUPERVISOR` < `ADMIN`. A supervisor has every right of staff and, in the question system
  (spec 2), sees every question, hands questions to staff, reviews answers and closes questions. Only an admin manages
  users and settings.
- `/admin/settings`, card "ระบบคำถาม": who may ask (`OPEN` everyone, `LOGIN` signed-in people, `CLOSED` no one; the
  default is `CLOSED`) and whether a supervisor reviews answers written by staff before they are sent. Two more rows of
  the `settings` table (`questionMode`, `answerReview`), saved on their own.
```

In section "Changing the schema", add at the end:

```markdown
`prisma migrate diff` always prints `DROP INDEX "article_chunks_embedding_hnsw"`: the index is hand-written and Prisma
does not know it. Never copy that line into a migration.
```

In section "First run", right after the `cp .env.example .env` code block, add one line:

```markdown
`UPLOAD_DIR` (optional) is where question attachments are stored; the default is `.local-services/uploads`.
```

- [ ] **Step 3: Every check, once more, on the whole branch**

```bash
npx tsc --noEmit
npx eslint src e2e tests
npx vitest run
npm run test:db
```

Expected: all clean; unit tests at 394 plus the new ones; db tests all pass.

Then, with the db tests finished:

```bash
rm -rf .next-e2e; caffeinate -dims npx playwright test > /private/tmp/ufaq-2a-e2e.log 2>&1; echo exit=$?; tail -5 /private/tmp/ufaq-2a-e2e.log
```

Expected: `exit=0`, 24 passed (23 before, plus the question settings test).

- [ ] **Step 4: Look at the card**

During the E2E run, or with a temporary spec that is deleted before committing, take a screenshot of `/admin/settings` at 1440px and at 390px, in the light and the dark theme. Check: the card "ระบบคำถาม" sits under the policy card with the same border and spacing; each option's hint reads under its label; nothing overflows at 390px; the selected option is visibly marked in both themes.

- [ ] **Step 5: Commit**

```bash
git add README.md docs
git commit -m "docs(2A): README for the supervisor role, question settings and UPLOAD_DIR; spec 2 uses Article.sourceQuestionId

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 6: Hand over**

Report to the owner: what was built, the test counts, and these notes for the merge:

- After merging into `main`, run in the main checkout: `npx prisma migrate deploy` (applies the two new migrations to the development database) and `npx prisma generate`. The dev server on 3010 then needs a restart by the owner to load the new Prisma client; do not restart it yourself.
- The question system stays `CLOSED` and no page uses the new tables yet. The only visible changes are the "หัวหน้างาน" role in `/admin/users` and the card in `/admin/settings`.
- Next: plan 2B (asking a question).
