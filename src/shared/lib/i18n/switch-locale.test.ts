import { describe, expect, it } from "vitest";
import { localeCookie, localeCookieOptions, switchLocalePath, switchLocaleSearch } from "./switch-locale";

describe("switchLocalePath", () => {
  it("swaps the locale segment and keeps the rest of the path", () => {
    expect(switchLocalePath("/th/login", "en")).toBe("/en/login");
    expect(switchLocalePath("/en/a/some-article", "th")).toBe("/th/a/some-article");
    expect(switchLocalePath("/th", "en")).toBe("/en");
  });

  it("leaves a path without a locale segment as it is (the cookie carries the language there)", () => {
    expect(switchLocalePath("/admin", "en")).toBe("/admin");
    expect(switchLocalePath("/", "en")).toBe("/");
  });
});

describe("localeCookie", () => {
  it("builds a one-year, site-wide, Lax cookie", () => {
    expect(localeCookie("en")).toBe("NEXT_LOCALE=en; Path=/; Max-Age=31536000; SameSite=Lax");
  });

  it("adds Secure on an https page", () => {
    expect(localeCookie("th", true)).toBe("NEXT_LOCALE=th; Path=/; Max-Age=31536000; SameSite=Lax; Secure");
    expect(localeCookie("th", false)).toBe("NEXT_LOCALE=th; Path=/; Max-Age=31536000; SameSite=Lax");
  });
});

describe("localeCookieOptions", () => {
  it("is Secure exactly when the app's own address is https", () => {
    expect(localeCookieOptions("https://faq.chula.ac.th")).toEqual({ path: "/", maxAge: 31536000, sameSite: "lax", secure: true });
    expect(localeCookieOptions("http://localhost:3010")).toEqual({ path: "/", maxAge: 31536000, sameSite: "lax", secure: false });
    expect(localeCookieOptions("").secure).toBe(false);
  });
});

describe("switchLocaleSearch", () => {
  it("swaps the locale of a callbackURL path and keeps the other parameters", () => {
    expect(switchLocaleSearch("?callbackURL=%2Fth%2Faccount", "en")).toBe("?callbackURL=%2Fen%2Faccount");
    expect(switchLocaleSearch("?error=invalid_token&callbackURL=%2Fth%2Faccount", "en")).toBe(
      "?error=invalid_token&callbackURL=%2Fen%2Faccount",
    );
  });

  it("leaves a callbackURL without a locale, and a query without one, as they are", () => {
    expect(switchLocaleSearch("?callbackURL=%2Fadmin", "en")).toBe("?callbackURL=%2Fadmin");
    expect(switchLocaleSearch("?q=1", "en")).toBe("?q=1");
    expect(switchLocaleSearch("", "en")).toBe("");
  });
});
