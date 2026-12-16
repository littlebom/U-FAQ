import { describe, expect, it } from "vitest";
import { UI_MESSAGES } from "./messages";

describe("UI_MESSAGES", () => {
  it("has a non-empty Thai and English text for every key", () => {
    const incomplete = Object.entries(UI_MESSAGES)
      .filter(([, message]) => !message.th?.trim() || !message.en?.trim())
      .map(([key]) => key);
    expect(incomplete).toEqual([]);
  });

  it("asks for the personal-data check on a form seeded from what a person wrote", () => {
    // fromQuestion and fromChat both put an asker's words into the title; the notice is the only safeguard (plan 3C).
    for (const key of ["art.seed.notice", "art.seed.chat"]) {
      expect(UI_MESSAGES[key].th, key).toContain("ข้อมูลส่วนบุคคล");
      expect(UI_MESSAGES[key].en, key).toContain("personal data");
      // Both first saves are drafts (the convert route, and the create route with ?fromChat=): the notice says so.
      expect(UI_MESSAGES[key].th, key).toContain("ฉบับร่าง");
      expect(UI_MESSAGES[key].en, key).toContain("draft");
    }
  });
});
