import { describe, expect, it } from "vitest";
import { initialLoginTab, LOGIN_TABS, loginErrorKey, safeCallbackPath, tabForKey, withoutErrorParam } from "./login-helpers";

describe("safeCallbackPath", () => {
  it("keeps an internal path", () => {
    expect(safeCallbackPath("/admin", "th")).toBe("/admin");
    expect(safeCallbackPath("/en/account?tab=x", "th")).toBe("/en/account?tab=x");
  });

  it("refuses external, protocol-relative and missing targets, falling back to the account page", () => {
    expect(safeCallbackPath("https://evil.example/x", "en")).toBe("/en/account");
    expect(safeCallbackPath("//evil.example", "en")).toBe("/en/account");
    expect(safeCallbackPath("/\\evil.example", "en")).toBe("/en/account");
    expect(safeCallbackPath(undefined, "th")).toBe("/th/account");
    expect(safeCallbackPath("/\t/evil.example", "en")).toBe("/en/account");
    expect(safeCallbackPath("/%5Cevil.example", "en")).toBe("/en/account");
    expect(safeCallbackPath("/%2F%2Fevil.example", "en")).toBe("/en/account");
    expect(safeCallbackPath("/a\\b", "en")).toBe("/en/account");
    expect(safeCallbackPath("/%E0%A4%A", "en")).toBe("/en/account");
  });
});

describe("loginErrorKey", () => {
  it("maps better-auth's error codes to messages, case-insensitively", () => {
    expect(loginErrorKey("INVALID_TOKEN")).toBe("auth.error.linkInvalid");
    expect(loginErrorKey("expired_token")).toBe("auth.error.linkInvalid");
    expect(loginErrorKey("ACCOUNT_DISABLED")).toBe("auth.error.disabled");
    expect(loginErrorKey("failed_to_create_session")).toBe("auth.error.disabled");
    expect(loginErrorKey("unable_to_create_session")).toBe("auth.error.disabled");
    expect(loginErrorKey("account_not_linked")).toBe("auth.error.notLinked");
    expect(loginErrorKey("email_not_found")).toBe("auth.error.noEmail");
    expect(loginErrorKey("EMAIL_UNAVAILABLE")).toBe("auth.error.unavailable");
    expect(loginErrorKey("something_new")).toBe("auth.error.generic");
  });
});

describe("withoutErrorParam", () => {
  it("drops error and keeps the rest", () => {
    expect(withoutErrorParam("?error=invalid_token&callbackURL=%2Fth%2Faccount")).toBe("?callbackURL=%2Fth%2Faccount");
    expect(withoutErrorParam("?error=invalid_token")).toBe("");
  });

  it("returns a query without error unchanged", () => {
    expect(withoutErrorParam("?callbackURL=%2Fadmin")).toBe("?callbackURL=%2Fadmin");
    expect(withoutErrorParam("")).toBe("");
  });
});

describe("tabForKey (the sign-in card's tabs, WAI-ARIA tabs pattern)", () => {
  it("puts the password tab first and the email link second", () => {
    expect(LOGIN_TABS).toEqual(["password", "emailLink"]);
  });

  it("moves right and left, wrapping at either end", () => {
    expect(tabForKey("password", "ArrowRight")).toBe("emailLink");
    expect(tabForKey("emailLink", "ArrowRight")).toBe("password");
    expect(tabForKey("emailLink", "ArrowLeft")).toBe("password");
    expect(tabForKey("password", "ArrowLeft")).toBe("emailLink");
  });

  it("goes to the first tab on Home and the last on End", () => {
    expect(tabForKey("emailLink", "Home")).toBe("password");
    expect(tabForKey("password", "End")).toBe("emailLink");
  });

  it("ignores every other key", () => {
    expect(tabForKey("password", "Enter")).toBeNull();
    expect(tabForKey("password", "ArrowDown")).toBeNull();
    expect(tabForKey("emailLink", "a")).toBeNull();
  });
});

describe("initialLoginTab (the tab the sign-in card opens on)", () => {
  it("opens on the password tab with no error", () => {
    expect(initialLoginTab(null)).toBe("password");
  });

  it("opens on the email-link tab after a failed or expired link, in either case, so a new link is one click away", () => {
    expect(initialLoginTab("invalid_token")).toBe("emailLink");
    expect(initialLoginTab("INVALID_TOKEN")).toBe("emailLink");
    expect(initialLoginTab("expired_token")).toBe("emailLink");
  });

  it("opens on the password tab after too many attempts", () => {
    expect(initialLoginTab("too_many")).toBe("password");
  });

  it("opens on the password tab after a Microsoft or account error", () => {
    expect(initialLoginTab("account_not_linked")).toBe("password");
    expect(initialLoginTab("email_not_found")).toBe("password");
    expect(initialLoginTab("account_disabled")).toBe("password");
  });

  it("opens on the password tab after an unknown error", () => {
    expect(initialLoginTab("something_new")).toBe("password");
  });
});
