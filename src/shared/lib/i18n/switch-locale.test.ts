import { describe, expect, it } from "vitest";
import { localeCookie, switchLocalePath } from "./switch-locale";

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
