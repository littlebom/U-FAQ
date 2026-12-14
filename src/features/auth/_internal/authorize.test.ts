import { describe, expect, it } from "vitest";
import { ADMIN_ROLES, authorize, QUESTION_MANAGER_ROLES, STAFF_ROLES, type CurrentUser } from "./authorize";

const user = (role: CurrentUser["role"]): CurrentUser => ({ id: "u1", name: "N", email: "n@example.com", role, locale: "th" });

describe("authorize", () => {
  it("refuses no user as unauthenticated", () => {
    expect(authorize(null, STAFF_ROLES)).toEqual({ ok: false, reason: "unauthenticated" });
  });

  it("refuses a role outside the list as forbidden", () => {
    expect(authorize(user("USER"), STAFF_ROLES)).toEqual({ ok: false, reason: "forbidden" });
    expect(authorize(user("STAFF"), ["ADMIN"])).toEqual({ ok: false, reason: "forbidden" });
  });

  it("allows a role in the list, and any user when the list is empty", () => {
    expect(authorize(user("STAFF"), STAFF_ROLES)).toEqual({ ok: true, user: user("STAFF") });
    expect(authorize(user("ADMIN"), ["ADMIN"])).toMatchObject({ ok: true });
    expect(authorize(user("USER"), [])).toMatchObject({ ok: true });
  });

  it("ADMIN_ROLES lets only an ADMIN through", () => {
    expect(authorize(user("ADMIN"), ADMIN_ROLES)).toMatchObject({ ok: true });
    expect(authorize(user("STAFF"), ADMIN_ROLES)).toEqual({ ok: false, reason: "forbidden" });
    expect(authorize(user("USER"), ADMIN_ROLES)).toEqual({ ok: false, reason: "forbidden" });
  });
});

describe("SUPERVISOR (spec 2 §2)", () => {
  it("is staff, but not an administrator", () => {
    expect(authorize(user("SUPERVISOR"), STAFF_ROLES)).toEqual({ ok: true, user: user("SUPERVISOR") });
    expect(authorize(user("SUPERVISOR"), ADMIN_ROLES)).toEqual({ ok: false, reason: "forbidden" });
  });

  it("QUESTION_MANAGER_ROLES lets a SUPERVISOR and an ADMIN through, and no one else", () => {
    expect(authorize(user("SUPERVISOR"), QUESTION_MANAGER_ROLES)).toMatchObject({ ok: true });
    expect(authorize(user("ADMIN"), QUESTION_MANAGER_ROLES)).toMatchObject({ ok: true });
    expect(authorize(user("STAFF"), QUESTION_MANAGER_ROLES)).toEqual({ ok: false, reason: "forbidden" });
    expect(authorize(user("USER"), QUESTION_MANAGER_ROLES)).toEqual({ ok: false, reason: "forbidden" });
  });
});
