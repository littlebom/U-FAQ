import { describe, expect, it } from "vitest";
import { localeCookie, switchLocalePath, switchLocaleSearch } from "./switch-locale";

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
