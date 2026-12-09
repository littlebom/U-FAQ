import { describe, expect, it } from "vitest";
import { UI_MESSAGES } from "./messages";

describe("UI_MESSAGES", () => {
  it("has a non-empty Thai and English text for every key", () => {
    const incomplete = Object.entries(UI_MESSAGES)
      .filter(([, message]) => !message.th?.trim() || !message.en?.trim())
      .map(([key]) => key);
    expect(incomplete).toEqual([]);
  });
});
