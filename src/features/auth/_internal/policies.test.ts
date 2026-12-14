import { describe, expect, it } from "vitest";
import { leavesActiveAdmins, localeFromCallbackURL, magicLinkAllowed, mapMicrosoftProfile, wouldRemoveLastAdmin } from "./policies";

describe("magicLinkAllowed", () => {
  it("allows an unknown address (it becomes a new USER) and an active USER", () => {
    expect(magicLinkAllowed(null)).toBe(true);
    expect(magicLinkAllowed({ role: "USER", isActive: true })).toBe(true);
  });

  it("refuses staff, admins and inactive accounts", () => {
    expect(magicLinkAllowed({ role: "STAFF", isActive: true })).toBe(false);
    expect(magicLinkAllowed({ role: "ADMIN", isActive: true })).toBe(false);
    expect(magicLinkAllowed({ role: "SUPERVISOR", isActive: true })).toBe(false);
    expect(magicLinkAllowed({ role: "USER", isActive: false })).toBe(false);
  });
});

describe("localeFromCallbackURL", () => {
  const link = (callbackURL: string) =>
    `http://localhost:3000/api/auth/magic-link/verify?token=abc&callbackURL=${encodeURIComponent(callbackURL)}`;

  it("takes the locale from the first segment of the callback path", () => {
    expect(localeFromCallbackURL(link("/en/account"))).toBe("en");
    expect(localeFromCallbackURL(link("/th"))).toBe("th");
  });

  it("reads an absolute callback too, and falls back to Thai for an unknown segment or no callback", () => {
    expect(localeFromCallbackURL(link("http://localhost:3000/en/account"))).toBe("en");
    expect(localeFromCallbackURL(link("/admin"))).toBe("th");
    expect(localeFromCallbackURL("http://localhost:3000/api/auth/magic-link/verify?token=abc")).toBe("th");
    expect(localeFromCallbackURL("not a url")).toBe("th");
  });
});

describe("mapMicrosoftProfile", () => {
  it("uses the email claim, lowercased, and marks it verified (the tenant is fixed)", () => {
    expect(mapMicrosoftProfile({ email: "Somchai.S@Chula.ac.th" })).toEqual({ email: "somchai.s@chula.ac.th", emailVerified: true });
  });

  it("falls back to preferred_username when there is no email claim", () => {
    expect(mapMicrosoftProfile({ preferred_username: "Staff@Chula.ac.th" })).toEqual({ email: "staff@chula.ac.th", emailVerified: true });
  });

  it("returns nothing when neither claim is present (better-auth then reports the missing email)", () => {
    expect(mapMicrosoftProfile({})).toEqual({});
  });
});

describe("wouldRemoveLastAdmin", () => {
  it("is true only for the one remaining active ADMIN", () => {
    expect(wouldRemoveLastAdmin({ role: "ADMIN", isActive: true, activeAdminCount: 1 })).toBe(true);
    expect(wouldRemoveLastAdmin({ role: "ADMIN", isActive: true, activeAdminCount: 2 })).toBe(false);
    expect(wouldRemoveLastAdmin({ role: "ADMIN", isActive: false, activeAdminCount: 1 })).toBe(false);
    expect(wouldRemoveLastAdmin({ role: "STAFF", isActive: true, activeAdminCount: 1 })).toBe(false);
  });
});

describe("leavesActiveAdmins", () => {
  const admin = { role: "ADMIN", isActive: true } as const;

  it("is true when an active ADMIN is demoted or closed", () => {
    expect(leavesActiveAdmins(admin, { role: "STAFF", isActive: true })).toBe(true);
    expect(leavesActiveAdmins(admin, { role: "USER", isActive: true })).toBe(true);
    expect(leavesActiveAdmins(admin, { role: "ADMIN", isActive: false })).toBe(true);
  });

  it("is false when the account stays an active ADMIN, or was not one", () => {
    expect(leavesActiveAdmins(admin, admin)).toBe(false);
    expect(leavesActiveAdmins({ role: "ADMIN", isActive: false }, { role: "STAFF", isActive: false })).toBe(false);
    expect(leavesActiveAdmins({ role: "STAFF", isActive: true }, { role: "USER", isActive: false })).toBe(false);
    expect(leavesActiveAdmins({ role: "STAFF", isActive: true }, admin)).toBe(false);
  });
});
