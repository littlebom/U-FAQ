import { beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.hoisted(() => vi.fn());
vi.mock("./auth", () => ({ auth: { api: { getSession } } }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers({ cookie: "from-next" })) }));

import { getCurrentUser, requireRole } from "./session";

const sessionFor = (user: Record<string, unknown>) => ({
  session: { id: "s1" },
  user: { id: "u1", name: "N", email: "n@example.com", role: "STAFF", isActive: true, locale: "en", ...user },
});

beforeEach(() => getSession.mockReset());

describe("getCurrentUser", () => {
  it("maps the session user and uses the given headers", async () => {
    getSession.mockResolvedValue(sessionFor({}));
    const headers = new Headers({ cookie: "given" });
    expect(await getCurrentUser(headers)).toEqual({ id: "u1", name: "N", email: "n@example.com", role: "STAFF", locale: "en" });
    expect(getSession).toHaveBeenCalledWith({ headers });
  });

  it("falls back to the Next request headers", async () => {
    getSession.mockResolvedValue(null);
    await getCurrentUser();
    expect(getSession.mock.calls[0][0].headers.get("cookie")).toBe("from-next");
  });

  it("treats an inactive account as signed out", async () => {
    getSession.mockResolvedValue(sessionFor({ isActive: false }));
    expect(await getCurrentUser(new Headers())).toBeNull();
  });
});

describe("requireRole", () => {
  it("throws 401 without a session and 403 for a wrong role", async () => {
    getSession.mockResolvedValue(null);
    await expect(requireRole(["STAFF"], new Headers())).rejects.toMatchObject({ statusCode: 401, code: "UNAUTHORIZED" });
    getSession.mockResolvedValue(sessionFor({ role: "USER" }));
    await expect(requireRole(["STAFF"], new Headers())).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
  });

  it("returns the user when the role matches", async () => {
    getSession.mockResolvedValue(sessionFor({ role: "ADMIN" }));
    await expect(requireRole(["STAFF", "ADMIN"], new Headers())).resolves.toMatchObject({ role: "ADMIN" });
  });
});
