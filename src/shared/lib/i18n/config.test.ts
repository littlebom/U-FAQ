import { describe, expect, it } from "vitest";
import { isLocale, negotiateLocale } from "./config";

describe("negotiateLocale", () => {
  it("prefers a valid cookie over the header", () => {
    expect(negotiateLocale("en", "th-TH,th;q=0.9")).toBe("en");
  });

  it("ignores a cookie that is not a supported locale", () => {
    expect(negotiateLocale("fr", "en-US,en;q=0.9")).toBe("en");
  });

  it("picks the supported language with the highest q", () => {
    expect(negotiateLocale(null, "fr;q=0.9,en;q=0.8,th;q=0.7")).toBe("en");
    expect(negotiateLocale(null, "en;q=0.5,th")).toBe("th");
  });

  it("falls back to Thai when nothing matches", () => {
    expect(negotiateLocale(undefined, "fr-FR,de;q=0.8")).toBe("th");
    expect(negotiateLocale(undefined, null)).toBe("th");
  });
});

describe("isLocale", () => {
  it("accepts th and en only", () => {
    expect(isLocale("th")).toBe(true);
    expect(isLocale("en")).toBe(true);
    expect(isLocale("admin")).toBe(false);
  });
});
