import { describe, expect, it } from "vitest";
import { loginErrorKey, safeCallbackPath, withoutErrorParam } from "./login-helpers";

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
