import { asLocale, type Locale } from "@/shared/lib/i18n/config";

export type Role = "USER" | "STAFF" | "SUPERVISOR" | "ADMIN";

/**
 * Who may receive an email sign-in link: unknown addresses (they become USER on first sign-in) and active USERs.
 * Staff, supervisors and admins sign in with Microsoft 365 or a password (spec §5). The caller answers the same either way.
 */
export function magicLinkAllowed(user: { role: Role; isActive: boolean } | null): boolean {
  return user === null || (user.role === "USER" && user.isActive);
}

/** The language of a magic-link email, from the first path segment of the link's callbackURL (Thai if none). */
export function localeFromCallbackURL(magicLinkUrl: string): Locale {
  try {
    const callback = new URL(magicLinkUrl).searchParams.get("callbackURL");
    if (!callback) return asLocale(undefined);
    const path = new URL(callback, "http://placeholder.invalid").pathname;
    return asLocale(path.split("/")[1]);
  } catch {
    return asLocale(undefined);
  }
}

/**
 * Over better-auth's Microsoft profile mapping: Entra id_tokens often lack `email`, so fall back to
 * `preferred_username`, and treat the address as verified because the tenant is fixed to Chula's (decision 3).
 */
export function mapMicrosoftProfile(profile: { email?: string | null; preferred_username?: string | null }): {
  email?: string;
  emailVerified?: boolean;
} {
  const email = (profile.email || profile.preferred_username || "").trim().toLowerCase();
  return email ? { email, emailVerified: true } : {};
}

/** The rule shared by account deletion (auth.ts) and by closing or demoting in /admin/users (users.service.ts). */
export function wouldRemoveLastAdmin(target: { role: Role; isActive: boolean; activeAdminCount: number }): boolean {
  return target.role === "ADMIN" && target.isActive && target.activeAdminCount <= 1;
}

/** Whether a change takes an account out of the set of active ADMINs. */
export function leavesActiveAdmins(before: { role: Role; isActive: boolean }, after: { role: Role; isActive: boolean }): boolean {
  return before.role === "ADMIN" && before.isActive && !(after.role === "ADMIN" && after.isActive);
}
