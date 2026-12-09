/** The admin pages in the header navigation. A plan that adds a page under /admin adds its entry here. */
export const ADMIN_NAV: ReadonlyArray<{ href: string; key: string }> = [
  { href: "/admin", key: "admin.nav.home" },
  { href: "/admin/articles", key: "admin.nav.articles" },
  { href: "/admin/categories", key: "admin.nav.categories" },
];

/** Whether `href` is the section the visitor is in: `/admin` only on the home page, a section on itself and below. */
export function isCurrentNav(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}
