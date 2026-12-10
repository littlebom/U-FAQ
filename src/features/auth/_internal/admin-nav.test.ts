import { describe, expect, it } from "vitest";
import { ADMIN_NAV, isCurrentNav, navFor, type AdminNavItem } from "./admin-nav";

describe("isCurrentNav", () => {
  it("marks /admin only on the admin home", () => {
    expect(isCurrentNav("/admin", "/admin")).toBe(true);
    expect(isCurrentNav("/admin/articles", "/admin")).toBe(false);
  });

  it("marks a section on its own page and on the pages below it", () => {
    expect(isCurrentNav("/admin/articles", "/admin/articles")).toBe(true);
    expect(isCurrentNav("/admin/articles/new", "/admin/articles")).toBe(true);
    expect(isCurrentNav("/admin/categories", "/admin/articles")).toBe(false);
  });
});

describe("ADMIN_NAV", () => {
  it("starts with the admin home and has unique paths under /admin", () => {
    expect(ADMIN_NAV[0]).toEqual({ href: "/admin", key: "admin.nav.home" });
    expect(new Set(ADMIN_NAV.map((item) => item.href)).size).toBe(ADMIN_NAV.length);
    expect(ADMIN_NAV.every((item) => item.href === "/admin" || item.href.startsWith("/admin/"))).toBe(true);
  });
});

describe("navFor", () => {
  const items: AdminNavItem[] = [
    { href: "/admin", key: "admin.nav.home" },
    { href: "/admin/users", key: "admin.nav.users", adminOnly: true },
  ];

  it("shows every entry to an ADMIN", () => {
    expect(navFor("ADMIN", items)).toEqual(items);
  });

  it("hides the admin-only entries from STAFF", () => {
    expect(navFor("STAFF", items)).toEqual([{ href: "/admin", key: "admin.nav.home" }]);
  });

  it("uses ADMIN_NAV by default", () => {
    expect(navFor("ADMIN")).toEqual([...ADMIN_NAV]);
  });
});
