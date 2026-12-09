import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");

/** Every file called `name` under `dir`, as paths relative to the repository root. */
function find(dir: string, name: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return find(full, name);
    return entry.name === name ? [relative(ROOT, full)] : [];
  });
}

const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

describe("access checks (spec §5)", () => {
  const pages = find(join(ROOT, "src/app/admin"), "page.tsx");
  const routes = find(join(ROOT, "src/app/api/v1/admin"), "route.ts");

  it("finds the admin pages and routes", () => {
    expect(pages).toContain("src/app/admin/page.tsx");
    expect(routes).toContain("src/app/api/v1/admin/me/route.ts");
  });

  it("every /admin page calls requireStaffPage itself (the layout does not protect page data)", () => {
    expect(pages.filter((file) => !read(file).includes("await requireStaffPage("))).toEqual([]);
  });

  it("every /api/v1/admin handler calls requireRole, and a handler that changes data checks the Origin first", () => {
    const problems: string[] = [];
    for (const file of routes) {
      const handlers = read(file).split(/export async function (?=GET|POST|PATCH|PUT|DELETE)/).slice(1);
      if (handlers.length === 0) problems.push(`${file}: no handler found`);
      for (const handler of handlers) {
        const method = /^[A-Z]+/.exec(handler)![0];
        const role = handler.indexOf("requireRole(STAFF_ROLES, request.headers)");
        const origin = handler.indexOf("assertSameOrigin(request,");
        if (role < 0) problems.push(`${file} ${method}: no requireRole(STAFF_ROLES, request.headers)`);
        if (method !== "GET" && (origin < 0 || origin > role)) problems.push(`${file} ${method}: no assertSameOrigin before requireRole`);
      }
    }
    expect(problems).toEqual([]);
  });
});
