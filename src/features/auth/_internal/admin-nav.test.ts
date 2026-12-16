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
      ["content", ["/admin/articles", "/admin/questions", "/admin/chat", "/admin/categories"]],
      ["admin", ["/admin/users", "/admin/settings"]],
    ]);
  });

  it("has a message for every entry and every group label", () => {
    const keys = [...ADMIN_NAV.map((item) => item.key), ...ADMIN_NAV_GROUPS.flatMap((group) => (group.labelKey ? [group.labelKey] : []))];
    expect(keys.filter((key) => !(key in UI_MESSAGES))).toEqual([]);
  });

  it("puts the AI draft count on the articles entry and the desk count on the questions entry", () => {
    expect(ADMIN_NAV.filter((item) => item.badge).map((item) => [item.href, item.badge])).toEqual([
      ["/admin/articles", "aiDrafts"],
      ["/admin/questions", "questions"],
    ]);
  });

  it("has the questions entry with its icon and count badge", () => {
    expect(ADMIN_NAV.find((item) => item.href === "/admin/questions")).toEqual({
      href: "/admin/questions",
      key: "admin.nav.questions",
      icon: "questions",
      badge: "questions",
    });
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

  it("shows the manager-only entries to a SUPERVISOR and an ADMIN, not to STAFF or a USER", () => {
    const managed: AdminNavItem[] = [...items, { href: "/admin/chat", key: "admin.nav.chat", icon: "chat", managerOnly: true }];
    expect(navFor("ADMIN", managed).map((item) => item.href)).toEqual(["/admin", "/admin/users", "/admin/chat"]);
    expect(navFor("SUPERVISOR", managed).map((item) => item.href)).toEqual(["/admin", "/admin/chat"]);
    expect(navFor("STAFF", managed).map((item) => item.href)).toEqual(["/admin"]);
    expect(navFor("USER", managed).map((item) => item.href)).toEqual(["/admin"]);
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

  it("shows the questions entry to STAFF", () => {
    expect(navGroupsFor("STAFF").flatMap((group) => group.items).map((item) => item.href)).toContain("/admin/questions");
  });

  it("gives a SUPERVISOR the groups of STAFF, with the chatbot between questions and categories", () => {
    const hrefs = (role: "STAFF" | "SUPERVISOR" | "ADMIN") => navGroupsFor(role).map((group) => [group.id, group.items.map((item) => item.href)]);
    expect(hrefs("STAFF")).toEqual([
      ["overview", ["/admin"]],
      ["content", ["/admin/articles", "/admin/questions", "/admin/categories"]],
    ]);
    expect(hrefs("SUPERVISOR")).toEqual([
      ["overview", ["/admin"]],
      ["content", ["/admin/articles", "/admin/questions", "/admin/chat", "/admin/categories"]],
    ]);
    expect(hrefs("ADMIN")[1]).toEqual(["content", ["/admin/articles", "/admin/questions", "/admin/chat", "/admin/categories"]]);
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
