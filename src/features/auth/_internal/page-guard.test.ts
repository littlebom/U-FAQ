import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }),
  forbidden: vi.fn(() => {
    throw new Error("FORBIDDEN");
  }),
}));
vi.mock("./session", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect, forbidden: mocks.forbidden }));
vi.mock("@/shared/lib/i18n/server", () => ({ getCookieLocale: vi.fn(async () => "en") }));

import { requireStaffPage } from "./page-guard";

const user = (role: "USER" | "STAFF" | "ADMIN") => ({ id: "u1", name: "N", email: "n@example.com", role, locale: "th" as const });

beforeEach(() => mocks.getCurrentUser.mockReset());

describe("requireStaffPage", () => {
  it("returns the user for STAFF and ADMIN", async () => {
    mocks.getCurrentUser.mockResolvedValue(user("STAFF"));
    await expect(requireStaffPage("/admin")).resolves.toMatchObject({ role: "STAFF" });
    mocks.getCurrentUser.mockResolvedValue(user("ADMIN"));
    await expect(requireStaffPage("/admin")).resolves.toMatchObject({ role: "ADMIN" });
  });

  it("sends an anonymous visitor to the login page of the cookie language, with the page to return to", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    await expect(requireStaffPage("/admin/articles/new")).rejects.toThrow(
      "REDIRECT /en/login?callbackURL=%2Fadmin%2Farticles%2Fnew",
    );
  });

  it("answers forbidden to a signed-in USER", async () => {
    mocks.getCurrentUser.mockResolvedValue(user("USER"));
    await expect(requireStaffPage("/admin")).rejects.toThrow("FORBIDDEN");
  });
});
