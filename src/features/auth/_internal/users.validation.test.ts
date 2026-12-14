import { describe, expect, it } from "vitest";
import { addStaffInput, updateUserInput } from "./users.validation";

describe("user inputs and the SUPERVISOR role", () => {
  it("adds a person as STAFF, SUPERVISOR or ADMIN, never as USER", () => {
    for (const role of ["STAFF", "SUPERVISOR", "ADMIN"]) {
      expect(addStaffInput.safeParse({ email: "a@example.com", role }).success, role).toBe(true);
    }
    expect(addStaffInput.safeParse({ email: "a@example.com", role: "USER" }).success).toBe(false);
  });

  it("changes a role to any of the four", () => {
    for (const role of ["USER", "STAFF", "SUPERVISOR", "ADMIN"]) {
      expect(updateUserInput.safeParse({ role }).success, role).toBe(true);
    }
    expect(updateUserInput.safeParse({ role: "OWNER" }).success).toBe(false);
  });
});
