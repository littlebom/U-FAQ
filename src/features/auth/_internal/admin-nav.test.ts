import { describe, expect, it } from "vitest";
import { UI_MESSAGES } from "@/shared/lib/i18n/messages";
import { ADMIN_NAV, ADMIN_NAV_GROUPS, badgeText, isCurrentNav, navFor, navGroupsFor, type AdminNavItem } from "./admin-nav";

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
    expect(ADMIN_NAV[0]).toEqual({ href: "/admin", key: "admin.nav.home", icon: "overview" });
    expect(new Set(ADMIN_NAV.map((item) => item.href)).size).toBe(ADMIN_NAV.length);
    expect(ADMIN_NAV.every((item) => item.href === "/admin" || item.href.startsWith("/admin/"))).toBe(true);
  });

  it("lists the pages in the order of the approved design: overview, content, administration", () => {
    expect(ADMIN_NAV_GROUPS.map((group) => [group.id, group.items.map((item) => item.href)])).toEqual([
      ["overview", ["/admin"]],
      ["content", ["/admin/articles", "/admin/categories"]],
      ["admin", ["/admin/users", "/admin/settings"]],
    ]);
  });

  it("has a message for every entry and every group label", () => {
    const keys = [...ADMIN_NAV.map((item) => item.key), ...ADMIN_NAV_GROUPS.flatMap((group) => (group.labelKey ? [group.labelKey] : []))];
    expect(keys.filter((key) => !(key in UI_MESSAGES))).toEqual([]);
  });

  it("puts the AI draft count on the articles entry only", () => {
    expect(ADMIN_NAV.filter((item) => item.badge).map((item) => item.href)).toEqual(["/admin/articles"]);
  });
});

describe("navFor", () => {
  const items: AdminNavItem[] = [
    { href: "/admin", key: "admin.nav.home", icon: "overview" },
    { href: "/admin/users", key: "admin.nav.users", icon: "users", adminOnly: true },
  ];

  it("shows every entry to an ADMIN", () => {
    expect(navFor("ADMIN", items)).toEqual(items);
  });

  it("hides the admin-only entries from STAFF", () => {
    expect(navFor("STAFF", items)).toEqual([{ href: "/admin", key: "admin.nav.home", icon: "overview" }]);
  });

  it("uses ADMIN_NAV by default", () => {
    expect(navFor("ADMIN")).toEqual([...ADMIN_NAV]);
  });
});

describe("navGroupsFor", () => {
  it("gives an ADMIN every group", () => {
    expect(navGroupsFor("ADMIN").map((group) => group.id)).toEqual(["overview", "content", "admin"]);
  });

  it("drops the administration group, label and all, for STAFF", () => {
    const groups = navGroupsFor("STAFF");
    expect(groups.map((group) => group.id)).toEqual(["overview", "content"]);
    expect(groups.flatMap((group) => group.items).some((item) => item.adminOnly)).toBe(false);
  });

  it("gives a SUPERVISOR the same groups as STAFF", () => {
    expect(navGroupsFor("SUPERVISOR")).toEqual(navGroupsFor("STAFF"));
  });
});

describe("badgeText", () => {
  it("draws nothing for zero, the number up to 99 and 99+ above", () => {
    expect(badgeText(0)).toBeNull();
    expect(badgeText(-1)).toBeNull();
    expect(badgeText(Number.NaN)).toBeNull();
    expect(badgeText(5)).toBe("5");
    expect(badgeText(99)).toBe("99");
    expect(badgeText(100)).toBe("99+");
  });
});
