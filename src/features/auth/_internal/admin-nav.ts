import type { Role } from "./policies";

/** The icon of an entry; the menu component maps each name to a drawing. */
export type AdminNavIcon = "overview" | "articles" | "questions" | "chat" | "categories" | "users" | "settings";

export interface AdminNavItem {
  href: string;
  key: string;
  icon: AdminNavIcon;
  /** true: only an ADMIN sees the entry (the page itself checks with requireAdminPage) */
  adminOnly?: boolean;
  /** true: only a SUPERVISOR or an ADMIN sees the entry (the page itself checks with requireManagerPage) */
  managerOnly?: boolean;
  /**
   * which count shows at the end of the row; "aiDrafts": AI translation drafts no person has saved yet; "questions":
   * the questions waiting for this person (countDeskWork)
   */
  badge?: "aiDrafts" | "questions";
}

export interface AdminNavGroup {
  id: "overview" | "content" | "admin";
  /** the message key of the group's label; null: the group has none (the first one) */
  labelKey: string | null;
  items: ReadonlyArray<AdminNavItem>;
}

/** The admin pages in the side menu, by group. A plan that adds a page under /admin adds its entry here. */
export const ADMIN_NAV_GROUPS: ReadonlyArray<AdminNavGroup> = [
  { id: "overview", labelKey: null, items: [{ href: "/admin", key: "admin.nav.home", icon: "overview" }] },
  {
    id: "content",
    labelKey: "admin.nav.group.content",
    items: [
      { href: "/admin/articles", key: "admin.nav.articles", icon: "articles", badge: "aiDrafts" },
      { href: "/admin/questions", key: "admin.nav.questions", icon: "questions", badge: "questions" },
      { href: "/admin/chat", key: "admin.nav.chat", icon: "chat", managerOnly: true },
      { href: "/admin/categories", key: "admin.nav.categories", icon: "categories" },
    ],
  },
  {
    id: "admin",
    labelKey: "admin.nav.group.admin",
    items: [
      { href: "/admin/users", key: "admin.nav.users", icon: "users", adminOnly: true },
      { href: "/admin/settings", key: "admin.nav.settings", icon: "settings", adminOnly: true },
    ],
  },
];

/** Every entry, in menu order. */
export const ADMIN_NAV: ReadonlyArray<AdminNavItem> = ADMIN_NAV_GROUPS.flatMap((group) => group.items);

/** The entries this role sees. */
export function navFor(role: Role, items: ReadonlyArray<AdminNavItem> = ADMIN_NAV): AdminNavItem[] {
  return items.filter((item) => (!item.adminOnly || role === "ADMIN") && (!item.managerOnly || role === "ADMIN" || role === "SUPERVISOR"));
}

/** The groups this role sees; a group left without an entry is dropped with its label. */
export function navGroupsFor(role: Role, groups: ReadonlyArray<AdminNavGroup> = ADMIN_NAV_GROUPS): AdminNavGroup[] {
  return groups.map((group) => ({ ...group, items: navFor(role, group.items) })).filter((group) => group.items.length > 0);
}

/** Whether `href` is the section the visitor is in: `/admin` only on the home page, a section on itself and below. */
export function isCurrentNav(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The text of a count badge: nothing for zero (no badge is drawn), "99+" above 99. */
export function badgeText(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count > 99 ? "99+" : String(Math.floor(count));
}
