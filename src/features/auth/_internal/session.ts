import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { asLocale } from "@/shared/lib/i18n/config";
import { errors } from "@/shared/lib/utils/errors";
import { auth } from "./auth";
import { authorize, type CurrentUser } from "./authorize";
import type { Role } from "./policies";

async function loadCurrentUser(requestHeaders?: Headers): Promise<CurrentUser | null> {
  const result = await auth.api.getSession({ headers: requestHeaders ?? (await headers()) });
  if (!result || !result.user.isActive) return null;
  const { id, name, email, role, locale } = result.user;
  return { id, name, email, role: role as Role, locale: asLocale(locale) };
}

/**
 * The signed-in, active user, or null. Route handlers pass `request.headers`; pages and layouts pass nothing and the
 * Next request headers are used. React `cache` makes the layout and the page of one request share a single session
 * lookup; outside a server render (route handlers, tests) it simply calls through.
 */
export const getCurrentUser: (requestHeaders?: Headers) => Promise<CurrentUser | null> = cache(loadCurrentUser);

/** Every API under /api/v1/admin calls this (spec §5). Throws AppError 401 / 403, which handleApiError answers. */
export async function requireRole(roles: readonly Role[], requestHeaders?: Headers): Promise<CurrentUser> {
  const result = authorize(await getCurrentUser(requestHeaders), roles);
  if (result.ok) return result.user;
  throw result.reason === "unauthenticated" ? errors.unauthorized() : errors.forbidden();
}
