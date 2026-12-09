import "server-only";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { authorize, STAFF_ROLES, type CurrentUser } from "./authorize";
import { getCurrentUser } from "./session";

/**
 * The first statement of every /admin page. In Next 16 a layout and its page render in parallel and a layout does not
 * re-run on navigation between pages, so the check in the layout never protects a page's data: each page checks itself.
 * Anonymous: to the login page, then back to `returnTo`. Signed in but not staff: HTTP 403 and src/app/admin/forbidden.tsx.
 *
 * `next/navigation` is imported here, not at the top: `@/features/auth/server` is also loaded by the worker (plain Node
 * with `--conditions=react-server`), where a static import of `next/navigation` resolves to its client build and fails.
 */
export async function requireStaffPage(returnTo: string): Promise<CurrentUser> {
  const result = authorize(await getCurrentUser(), STAFF_ROLES);
  if (result.ok) return result.user;
  const { forbidden, redirect } = await import("next/navigation");
  if (result.reason === "unauthenticated") {
    return redirect(`/${await getCookieLocale()}/login?callbackURL=${encodeURIComponent(returnTo)}`);
  }
  // `return` because control-flow analysis does not see a destructured import as `never`; both calls throw.
  return forbidden();
}
