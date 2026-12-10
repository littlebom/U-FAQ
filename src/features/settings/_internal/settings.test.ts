import { describe, expect, it } from "vitest";
import { policyFor, siteNameOf, type SiteSettings } from "./settings";
import { fromRows, settingsInput } from "./validation";

const EMPTY: SiteSettings = { siteName: { th: "", en: "" }, contactEmail: null, privacyPolicy: { th: "", en: "" } };

describe("fromRows", () => {
  it("answers the defaults for no rows", () => {
    expect(fromRows([])).toEqual(EMPTY);
  });

  it("reads the three keys", () => {
    const rows = [
      { key: "siteName", value: { th: "ศูนย์ช่วยเหลือ", en: "Help Center" } },
      { key: "contactEmail", value: "help@chula.ac.th" },
      { key: "privacyPolicy", value: { th: "<p>นโยบาย</p>", en: "" } },
      { key: "somethingElse", value: 1 },
    ];
    expect(fromRows(rows)).toEqual({
      siteName: { th: "ศูนย์ช่วยเหลือ", en: "Help Center" },
      contactEmail: "help@chula.ac.th",
      privacyPolicy: { th: "<p>นโยบาย</p>", en: "" },
    });
  });

  it("counts a value of the wrong shape as empty, key by key", () => {
    const rows = [
      { key: "siteName", value: "just a string" },
      { key: "contactEmail", value: "" },
      { key: "privacyPolicy", value: { th: "<p>นโยบาย</p>" } },
    ];
    expect(fromRows(rows)).toEqual(EMPTY);
    expect(fromRows([{ key: "contactEmail", value: "not an email" }]).contactEmail).toBeNull();
    expect(fromRows([{ key: "contactEmail", value: null }]).contactEmail).toBeNull();
  });
});

describe("siteNameOf", () => {
  it("uses the name an ADMIN set for the language", () => {
    const settings = { ...EMPTY, siteName: { th: "ศูนย์ช่วยเหลือนิสิต", en: "Student Help" } };
    expect(siteNameOf(settings, "th")).toBe("ศูนย์ช่วยเหลือนิสิต");
    expect(siteNameOf(settings, "en")).toBe("Student Help");
  });

  it("falls back to the built-in name of that language when the setting is empty or blank", () => {
    expect(siteNameOf(EMPTY, "th")).toBe("ศูนย์ช่วยเหลือ U-FAQ");
    expect(siteNameOf({ ...EMPTY, siteName: { th: "ศูนย์ช่วยเหลือนิสิต", en: "  " } }, "en")).toBe("U-FAQ Help Center");
  });
});

describe("policyFor", () => {
  it("answers the text of the language", () => {
    const settings = { ...EMPTY, privacyPolicy: { th: "<p>ไทย</p>", en: "<p>English</p>" } };
    expect(policyFor(settings, "th")).toEqual({ html: "<p>ไทย</p>", contentLocale: "th" });
    expect(policyFor(settings, "en")).toEqual({ html: "<p>English</p>", contentLocale: "en" });
  });

  it("answers the Thai text for English when there is no English, and nothing when there is no policy", () => {
    expect(policyFor({ ...EMPTY, privacyPolicy: { th: "<p>ไทย</p>", en: "" } }, "en")).toEqual({ html: "<p>ไทย</p>", contentLocale: "th" });
    expect(policyFor(EMPTY, "th")).toBeNull();
    expect(policyFor(EMPTY, "en")).toBeNull();
  });
});

describe("settingsInput", () => {
  const valid = { siteName: { th: " ศูนย์ ", en: "" }, contactEmail: " help@chula.ac.th ", privacyPolicy: { th: "<p>ก</p>", en: "" } };

  it("trims the names and the email, and accepts an empty email", () => {
    expect(settingsInput.parse(valid)).toEqual({
      siteName: { th: "ศูนย์", en: "" },
      contactEmail: "help@chula.ac.th",
      privacyPolicy: { th: "<p>ก</p>", en: "" },
    });
    expect(settingsInput.parse({ ...valid, contactEmail: "" }).contactEmail).toBe("");
  });

  it("refuses a bad email, a name over 100 characters, a missing key and an unknown key", () => {
    expect(settingsInput.safeParse({ ...valid, contactEmail: "nope" }).success).toBe(false);
    expect(settingsInput.safeParse({ ...valid, siteName: { th: "ก".repeat(101), en: "" } }).success).toBe(false);
    expect(settingsInput.safeParse({ siteName: valid.siteName, contactEmail: "" }).success).toBe(false);
    expect(settingsInput.safeParse({ ...valid, theme: "dark" }).success).toBe(false);
  });
});
