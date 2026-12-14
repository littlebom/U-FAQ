import type { Locale } from "@/shared/lib/i18n/config";
import type { Role } from "./policies";

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  locale: Locale;
}

/** Everyone who works in /admin: content is theirs to manage (spec 1 §5, spec 2 §2). */
export const STAFF_ROLES: readonly Role[] = ["STAFF", "SUPERVISOR", "ADMIN"];

/** Who sees every question, hands questions out, reviews answers and closes questions (spec 2 §2). */
export const QUESTION_MANAGER_ROLES: readonly Role[] = ["SUPERVISOR", "ADMIN"];

/** Who manages users and settings (spec §5). */
export const ADMIN_ROLES: readonly Role[] = ["ADMIN"];

export type Authorization = { ok: true; user: CurrentUser } | { ok: false; reason: "unauthenticated" | "forbidden" };

/** The one access rule (spec §5): `roles` lists who may pass; an empty list means any signed-in user. */
export function authorize(user: CurrentUser | null, roles: readonly Role[]): Authorization {
  if (!user) return { ok: false, reason: "unauthenticated" };
  if (roles.length > 0 && !roles.includes(user.role)) return { ok: false, reason: "forbidden" };
  return { ok: true, user };
}
