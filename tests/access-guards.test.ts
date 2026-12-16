import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");

/** Pages in this route group are for ADMIN only (users, settings). */
const ADMIN_ONLY_PAGES = "src/app/admin/(admin-only)/";
/** Handlers under these folders are for ADMIN only. */
const ADMIN_ONLY_ROUTES = ["src/app/api/v1/admin/users/", "src/app/api/v1/admin/settings/"];
/** Pages and handlers under these folders are for SUPERVISOR and ADMIN only (the chatbot's conversations, plan 3C). */
const MANAGER_ONLY = ["src/app/admin/chat/", "src/app/api/v1/admin/chat/"];

const STAFF_PAGE = "await requireStaffPage(";
const ADMIN_PAGE = "await requireAdminPage(";
const STAFF_ROLE = "requireRole(STAFF_ROLES, request.headers)";
const ADMIN_ROLE = "requireRole(ADMIN_ROLES, request.headers)";
const MANAGER_PAGE = "await requireManagerPage(";
const MANAGER_ROLE = "requireRole(QUESTION_MANAGER_ROLES, request.headers)";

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
  if (MANAGER_ONLY.some((prefix) => file.startsWith(prefix))) {
    return text.includes(MANAGER_PAGE) ? [] : [`${file}: a manager-only page must call requireManagerPage itself`];
  }
  return text.includes(STAFF_PAGE) || text.includes(ADMIN_PAGE) ? [] : [`${file}: the page must call requireStaffPage itself`];
}

/** What is wrong with the access checks of one admin route file (an empty list: nothing). */
export function routeProblems(file: string, text: string): string[] {
  const problems: string[] = [];
  const adminOnly = ADMIN_ONLY_ROUTES.some((prefix) => file.startsWith(prefix));
  const managerOnly = MANAGER_ONLY.some((prefix) => file.startsWith(prefix));
  // The split below finds only `export async function`: a handler written as a constant would be skipped unseen.
  const constant = /export const (GET|POST|PATCH|PUT|DELETE)\b/.exec(text);
  if (constant) problems.push(`${file} ${constant[1]}: write the handler as "export async function ${constant[1]}"`);

  const handlers = text.split(/export async function (?=GET|POST|PATCH|PUT|DELETE)/).slice(1);
  if (handlers.length === 0 && !constant) problems.push(`${file}: no handler found`);
  for (const handler of handlers) {
    const method = /^[A-Z]+/.exec(handler)![0];
    const admin = handler.indexOf(ADMIN_ROLE);
    const staff = handler.indexOf(STAFF_ROLE);
    const manager = handler.indexOf(MANAGER_ROLE);
    const role = adminOnly ? admin : managerOnly ? manager : admin >= 0 ? admin : staff;
    const origin = handler.indexOf("assertSameOrigin(request,");
    if (role < 0) problems.push(`${file} ${method}: no ${adminOnly ? ADMIN_ROLE : managerOnly ? MANAGER_ROLE : STAFF_ROLE}`);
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

  it("refuses a chatbot page or handler that lets STAFF in (plan 3C)", () => {
    expect(routeProblems("src/app/api/v1/admin/chat/unanswered/route.ts", handler(STAFF_ROLE))).toEqual([
      `src/app/api/v1/admin/chat/unanswered/route.ts POST: no ${MANAGER_ROLE}`,
    ]);
    expect(routeProblems("src/app/api/v1/admin/chat/unanswered/route.ts", handler(MANAGER_ROLE))).toEqual([]);
    const page = (guard: string) => `export default async function Page() {\n  await ${guard}"/admin/chat");\n}\n`;
    expect(pageProblems("src/app/admin/chat/page.tsx", page("requireStaffPage("))).toHaveLength(1);
    expect(pageProblems("src/app/admin/chat/[id]/page.tsx", page("requireManagerPage("))).toEqual([]);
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
