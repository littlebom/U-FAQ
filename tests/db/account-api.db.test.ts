import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { auth } from "@/features/auth/server";
import { GET as getMe } from "@/app/api/v1/admin/me/route";
import { PATCH as patchAccount } from "@/app/api/v1/account/route";
import { prisma } from "@/shared/lib/infra/prisma";
import { AUTH_TABLES, BASE, authRequest, cookiesOf, createCredentialUser } from "./auth-helpers";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE ${AUTH_TABLES} CASCADE`);
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function signedIn(role: "USER" | "STAFF" | "SUPERVISOR" | "ADMIN"): Promise<string> {
  const email = `${role.toLowerCase()}@example.com`;
  await createCredentialUser({ email, password: "a-long-password-1", role });
  const res = await auth.handler(authRequest("/sign-in/email", { body: { email, password: "a-long-password-1" } }));
  return cookiesOf(res);
}

const meRequest = (cookie?: string) => new Request(`${BASE}/api/v1/admin/me`, { headers: cookie ? { cookie } : {} });

function accountRequest(body: unknown, cookie: string, origin = BASE) {
  return new Request(`${BASE}/api/v1/account`, {
    method: "PATCH",
    headers: { cookie, origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("GET /api/v1/admin/me", () => {
  it("answers 401 without a session", async () => {
    expect((await getMe(meRequest())).status).toBe(401);
  });

  it("answers 403 to a USER", async () => {
    expect((await getMe(meRequest(await signedIn("USER")))).status).toBe(403);
  });

  it("returns the staff member", async () => {
    const res = await getMe(meRequest(await signedIn("STAFF")));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, data: { email: "staff@example.com", role: "STAFF" } });
  });
});

describe("PATCH /api/v1/account", () => {
  it("answers 400 to a body that is not JSON", async () => {
    const cookie = await signedIn("USER");
    const res = await patchAccount(
      new Request(`${BASE}/api/v1/account`, {
        method: "PATCH",
        headers: { cookie, origin: BASE, "content-type": "application/json" },
        body: "{nope",
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ success: false, error: { code: "BAD_REQUEST" } });
  });

  it("changes the name and language and sets the locale cookie", async () => {
    const res = await patchAccount(accountRequest({ name: "  Malee  ", locale: "en" }, await signedIn("USER")));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { name: "Malee", locale: "en" } });
    expect(res.headers.get("set-cookie")).toMatch(/NEXT_LOCALE=en/);
    // APP_URL of the db tests is http: the cookie must not be Secure, or a browser on http would drop it.
    expect(res.headers.get("set-cookie")).not.toMatch(/secure/i);
    expect(await prisma.user.findUniqueOrThrow({ where: { email: "user@example.com" } })).toMatchObject({ name: "Malee", locale: "en" });
  });

  it("refuses another origin (403), a bad language (422) and an empty body (422)", async () => {
    const cookie = await signedIn("USER");
    expect((await patchAccount(accountRequest({ name: "X" }, cookie, "https://evil.example"))).status).toBe(403);
    expect((await patchAccount(accountRequest({ locale: "fr" }, cookie))).status).toBe(422);
    expect((await patchAccount(accountRequest({}, cookie))).status).toBe(422);
  });

  it("cannot change the role", async () => {
    await patchAccount(accountRequest({ name: "Y", role: "ADMIN" }, await signedIn("USER")));
    expect((await prisma.user.findUniqueOrThrow({ where: { email: "user@example.com" } })).role).toBe("USER");
  });
});

describe("better-auth /update-user", () => {
  it("is disabled (404): PATCH /api/v1/account is the only way to change a profile", async () => {
    const cookie = await signedIn("USER");
    const res = await auth.handler(authRequest("/update-user", { body: { name: "x".repeat(500) }, cookie }));
    expect(res.status).toBe(404);
    expect((await prisma.user.findUniqueOrThrow({ where: { email: "user@example.com" } })).name).toBe("user");
  });
});
