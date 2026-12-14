import { describe, expect, it } from "vitest";
import { QUESTION_SETTINGS_DEFAULT, questionSettingsFromRows, questionSettingsInput } from "./question-settings";

describe("question settings (spec 2 §3)", () => {
  it("is closed, with answers sent at once, until an ADMIN says otherwise", () => {
    expect(QUESTION_SETTINGS_DEFAULT).toEqual({ questionMode: "CLOSED", answerReview: false });
    expect(questionSettingsFromRows([])).toEqual(QUESTION_SETTINGS_DEFAULT);
  });

  it("reads the two keys and ignores the others", () => {
    const rows = [
      { key: "questionMode", value: "LOGIN" },
      { key: "answerReview", value: true },
      { key: "siteName", value: { th: "x", en: "y" } },
    ];
    expect(questionSettingsFromRows(rows)).toEqual({ questionMode: "LOGIN", answerReview: true });
  });

  it("counts a value of the wrong shape as the default, key by key", () => {
    expect(questionSettingsFromRows([{ key: "questionMode", value: "ANYONE" }, { key: "answerReview", value: true }])).toEqual({
      questionMode: "CLOSED",
      answerReview: true,
    });
    expect(questionSettingsFromRows([{ key: "questionMode", value: "OPEN" }, { key: "answerReview", value: "yes" }])).toEqual({
      questionMode: "OPEN",
      answerReview: false,
    });
  });

  it("accepts the whole form and nothing else", () => {
    expect(questionSettingsInput.safeParse({ questionMode: "OPEN", answerReview: true }).success).toBe(true);
    expect(questionSettingsInput.safeParse({ questionMode: "OPEN" }).success).toBe(false);
    expect(questionSettingsInput.safeParse({ questionMode: "open", answerReview: false }).success).toBe(false);
    expect(questionSettingsInput.safeParse({ questionMode: "OPEN", answerReview: false, extra: 1 }).success).toBe(false);
  });
});
