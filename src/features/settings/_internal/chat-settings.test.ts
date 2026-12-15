import { describe, expect, it } from "vitest";
import { CHAT_SETTINGS_DEFAULT, chatSettingsFromRows, chatSettingsInput } from "./chat-settings";

describe("chat settings (spec 3 §3)", () => {
  it("is off with 2,000 questions a day until an ADMIN says otherwise", () => {
    expect(CHAT_SETTINGS_DEFAULT).toEqual({ chatEnabled: false, chatDailyLimit: 2000 });
    expect(chatSettingsFromRows([])).toEqual(CHAT_SETTINGS_DEFAULT);
  });

  it("reads the two rows", () => {
    expect(chatSettingsFromRows([{ key: "chatEnabled", value: true }, { key: "chatDailyLimit", value: 500 }, { key: "questionMode", value: "OPEN" }])).toEqual({
      chatEnabled: true,
      chatDailyLimit: 500,
    });
  });

  it("uses the default for a value of the wrong shape, key by key", () => {
    expect(chatSettingsFromRows([{ key: "chatEnabled", value: "yes" }, { key: "chatDailyLimit", value: 500 }])).toEqual({ chatEnabled: false, chatDailyLimit: 500 });
    for (const value of [0, -1, 1.5, 100_001, "500", null]) {
      expect(chatSettingsFromRows([{ key: "chatEnabled", value: true }, { key: "chatDailyLimit", value }]), String(value)).toEqual({ chatEnabled: true, chatDailyLimit: 2000 });
    }
  });

  it("accepts the whole card only: both keys, a whole number from 1 to 100,000, nothing else", () => {
    expect(chatSettingsInput.parse({ chatEnabled: true, chatDailyLimit: 1 })).toEqual({ chatEnabled: true, chatDailyLimit: 1 });
    expect(chatSettingsInput.safeParse({ chatEnabled: true, chatDailyLimit: 100_000 }).success).toBe(true);
    for (const body of [
      { chatEnabled: true },
      { chatDailyLimit: 5 },
      { chatEnabled: true, chatDailyLimit: 0 },
      { chatEnabled: true, chatDailyLimit: 100_001 },
      { chatEnabled: true, chatDailyLimit: 2.5 },
      { chatEnabled: "true", chatDailyLimit: 5 },
      { chatEnabled: true, chatDailyLimit: 5, extra: 1 },
    ]) {
      expect(chatSettingsInput.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });
});
