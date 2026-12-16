import "server-only";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { ADMIN_ROLES, authorize, QUESTION_MANAGER_ROLES, STAFF_ROLES, type CurrentUser } from "./authorize";
import type { Role } from "./policies";
import { getCurrentUser } from "./session";

/**
 * Anonymous: to the login page, then back to `returnTo`. Signed in without one of `roles`: HTTP 403 and the nearest
 * forbidden.tsx.
 *
 * `next/navigation` is imported here, not at the top: `@/features/auth/server` is also loaded outside Next
 * (scripts/admin-create.ts, plain Node with `--conditions=react-server`), where a static import of `next/navigation`
 * resolves to its client build and fails.
 */
async function requirePage(roles: readonly Role[], returnTo: string): Promise<CurrentUser> {
  const result = authorize(await getCurrentUser(), roles);
  if (result.ok) return result.user;
  const { forbidden, redirect } = await import("next/navigation");
  if (result.reason === "unauthenticated") {
    return redirect(`/${await getCookieLocale()}/login?callbackURL=${encodeURIComponent(returnTo)}`);
  }
  // `return` because control-flow analysis does not see a destructured import as `never`; both calls throw.
  return forbidden();
}

/**
 * The first statement of every /admin page. In Next 16 a layout and its page render in parallel and a layout does not
 * re-run on navigation between pages, so the check in the layout never protects a page's data: each page checks itself.
 */
export async function requireStaffPage(returnTo: string): Promise<CurrentUser> {
  return requirePage(STAFF_ROLES, returnTo);
}

/** The first statement of every page under src/app/admin/(admin-only): users and settings (spec §5). */
export async function requireAdminPage(returnTo: string): Promise<CurrentUser> {
  return requirePage(ADMIN_ROLES, returnTo);
}

/** The first statement of a page for supervisors and admins only: the chatbot's conversations (spec 3 §2). */
export async function requireManagerPage(returnTo: string): Promise<CurrentUser> {
  return requirePage(QUESTION_MANAGER_ROLES, returnTo);
}
