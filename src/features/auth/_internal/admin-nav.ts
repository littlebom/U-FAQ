import type { Role } from "./policies";

export interface AdminNavItem {
  href: string;
  key: string;
  /** true: only an ADMIN sees the entry (the page itself checks with requireAdminPage) */
  adminOnly?: boolean;
}

/** The admin pages in the header navigation. A plan that adds a page under /admin adds its entry here. */
export const ADMIN_NAV: ReadonlyArray<AdminNavItem> = [
  { href: "/admin", key: "admin.nav.home" },
  { href: "/admin/articles", key: "admin.nav.articles" },
  { href: "/admin/categories", key: "admin.nav.categories" },
  { href: "/admin/users", key: "admin.nav.users", adminOnly: true },
  { href: "/admin/settings", key: "admin.nav.settings", adminOnly: true },
];

/** The entries this role sees. */
export function navFor(role: Role, items: ReadonlyArray<AdminNavItem> = ADMIN_NAV): AdminNavItem[] {
  return items.filter((item) => !item.adminOnly || role === "ADMIN");
}

/** Whether `href` is the section the visitor is in: `/admin` only on the home page, a section on itself and below. */
export function isCurrentNav(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}
