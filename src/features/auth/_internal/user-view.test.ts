import { describe, expect, it } from "vitest";
import { UI_MESSAGES } from "@/shared/lib/i18n/messages";
import { userErrorKey, userListPath } from "./user-view";

describe("userErrorKey", () => {
  it("maps the API's codes to messages that exist", () => {
    const codes = ["LAST_ADMIN", "USER_EXISTS", "VALIDATION_ERROR", "NOT_FOUND", "UNAUTHORIZED", "FORBIDDEN", "NETWORK", "SOMETHING_ELSE"];
    for (const code of codes) expect(UI_MESSAGES[userErrorKey(code)], code).toBeDefined();
    expect(userErrorKey("LAST_ADMIN")).toBe("users.error.lastAdmin");
    expect(userErrorKey("USER_EXISTS")).toBe("users.error.exists");
    expect(userErrorKey("SOMETHING_ELSE")).toBe("users.error.generic");
  });
});

describe("userListPath", () => {
  it("carries the role filter, and the search text only when there is one", () => {
    expect(userListPath("staff", "")).toBe("/api/v1/admin/users?role=staff");
    expect(userListPath("all", "  ")).toBe("/api/v1/admin/users?role=all");
    expect(userListPath("user", " somchai@chula ")).toBe("/api/v1/admin/users?role=user&q=somchai%40chula");
  });
});
