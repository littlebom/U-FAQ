import { describe, expect, it } from "vitest";
import { makeT, translate, withOverrides } from "./translate";

describe("translate", () => {
  it("returns the message of the requested locale", () => {
    expect(translate("th", "lang.en")).toBe("English");
    expect(translate("en", "lang.th")).toBe("ไทย");
  });

  it("fills {name} placeholders", () => {
    expect(makeT("en")("email.test.body", { siteName: "U-FAQ" })).toContain("U-FAQ");
  });

  it("puts a value in as it is, also one holding $ replacement patterns", () => {
    const value = "cost $$5, $& and $' and $` end";
    expect(translate("th", "achat.open.of", { query: value })).toBe(`เปิดบทสนทนาของคำถาม: ${value}`);
  });

  it("returns the key itself when the key is unknown", () => {
    expect(translate("en", "no.such.key")).toBe("no.such.key");
  });
});

describe("withOverrides", () => {
  it("answers the override for a key that has one, and the dictionary for every other key", () => {
    const t = withOverrides(makeT("th"), { "site.name": "ศูนย์ช่วยเหลือนิสิต" });
    expect(t("site.name")).toBe("ศูนย์ช่วยเหลือนิสิต");
    expect(t("lang.en")).toBe("English");
  });

  it("does not fill placeholders in an override: the text was typed by an admin, not written as a template", () => {
    const t = withOverrides(makeT("en"), { "site.name": "Help {name}" });
    expect(t("site.name", { name: "x" })).toBe("Help {name}");
  });

  it("answers the translator itself when there is nothing to override", () => {
    const t = makeT("en");
    expect(withOverrides(t)).toBe(t);
    expect(withOverrides(t, {})).toBe(t);
  });

  it("ignores a key that is only inherited (constructor, toString)", () => {
    const t = withOverrides(makeT("en"), { "site.name": "X" });
    expect(t("constructor")).toBe("constructor");
  });
});
