import { describe, expect, it } from "vitest";
import { UI_MESSAGES } from "@/shared/lib/i18n/messages";
import { settingsErrorKey } from "./settings-view";

describe("settingsErrorKey", () => {
  it("maps the API's codes to messages that exist", () => {
    for (const code of ["VALIDATION_ERROR", "POLICY_TH_REQUIRED", "UNAUTHORIZED", "FORBIDDEN", "NETWORK", "SOMETHING_ELSE"]) {
      expect(UI_MESSAGES[settingsErrorKey(code)], code).toBeDefined();
    }
    expect(settingsErrorKey("POLICY_TH_REQUIRED")).toBe("settings.error.policyThRequired");
    expect(settingsErrorKey("SOMETHING_ELSE")).toBe("settings.error.generic");
  });
});
