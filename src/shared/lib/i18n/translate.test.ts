import { describe, expect, it } from "vitest";
import { makeT, translate } from "./translate";

describe("translate", () => {
  it("returns the message of the requested locale", () => {
    expect(translate("th", "lang.en")).toBe("English");
    expect(translate("en", "lang.th")).toBe("ไทย");
  });

  it("fills {name} placeholders", () => {
    expect(makeT("en")("email.test.body", { siteName: "U-FAQ" })).toContain("U-FAQ");
  });

  it("returns the key itself when the key is unknown", () => {
    expect(translate("en", "no.such.key")).toBe("no.such.key");
  });
});
