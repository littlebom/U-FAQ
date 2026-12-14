import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as meRoute } from "@/app/api/v1/admin/me/route";
import { GET as settingsRoute } from "@/app/api/v1/admin/settings/route";
import { GET as listRoute, POST as addRoute } from "@/app/api/v1/admin/users/route";
import { PATCH as patchRoute } from "@/app/api/v1/admin/users/[id]/route";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";

const PATH = "/api/v1/admin/users";

beforeEach(resetContent);

afterAll(async () => {
  await prisma.$disconnect();
});

const patch = (id: string, cookie: string | undefined, body: unknown) =>
  patchRoute(apiRequest("PATCH", `${PATH}/${id}`, { cookie, body }), ctx({ id }));

describe("access to /api/v1/admin/users", () => {
  it("answers 401 without a session, on every handler", async () => {
    expect((await listRoute(apiRequest("GET", PATH))).status).toBe(401);
    expect((await addRoute(apiRequest("POST", PATH, { body: { email: "a@example.com", role: "STAFF" } }))).status).toBe(401);
    expect((await patch(randomUUID(), undefined, { isActive: false })).status).toBe(401);
  });

  it("answers 403 to STAFF and to a USER, on every handler", async () => {
    for (const role of ["STAFF", "USER"] as const) {
      const { cookie } = await signedIn(role);
      expect((await listRoute(apiRequest("GET", PATH, { cookie }))).status).toBe(403);
      expect((await addRoute(apiRequest("POST", PATH, { cookie, body: { email: "a@example.com", role: "STAFF" } }))).status).toBe(403);
      expect((await patch(randomUUID(), cookie, { isActive: false })).status).toBe(403);
    }
    expect(await prisma.user.count({ where: { email: "a@example.com" } })).toBe(0);
  });

  it("refuses a change from another origin", async () => {
    const { cookie, userId } = await signedIn("ADMIN");
    const add = await addRoute(
      apiRequest("POST", PATH, { cookie, body: { email: "a@example.com", role: "STAFF" }, origin: "https://evil.example" }),
    );
    const change = await patchRoute(
      apiRequest("PATCH", `${PATH}/${userId}`, { cookie, body: { role: "STAFF" }, origin: null }),
      ctx({ id: userId }),
    );
    expect(add.status).toBe(403);
    expect(change.status).toBe(403);
    expect(await prisma.user.count()).toBe(1);
  });
});

describe("GET /api/v1/admin/users", () => {
  it("lists staff for an ADMIN, and filters with role and q", async () => {
    const { cookie } = await signedIn("ADMIN");
    await signedIn("STAFF");
    await signedIn("USER");

    const staff = await (await listRoute(apiRequest("GET", PATH, { cookie }))).json();
    expect(staff).toMatchObject({ success: true, data: { total: 2 } });
    expect(staff.data.users.map((user: { email: string }) => user.email)).toEqual(["admin@example.com", "staff@example.com"]);
    expect(staff.data.users[0]).toMatchObject({ role: "ADMIN", isActive: true, signInMethods: ["password"] });

    const found = await (await listRoute(apiRequest("GET", `${PATH}?role=all&q=USER%40`, { cookie }))).json();
    expect(found.data.users.map((user: { email: string }) => user.email)).toEqual(["user@example.com"]);
  });

  it("answers 422 to an unknown role filter", async () => {
    const { cookie } = await signedIn("ADMIN");
    expect((await listRoute(apiRequest("GET", `${PATH}?role=everyone`, { cookie }))).status).toBe(422);
  });
});

describe("POST /api/v1/admin/users", () => {
  it("creates a staff row in advance (201) and reads the email in any letter case", async () => {
    const { cookie } = await signedIn("ADMIN");
    const res = await addRoute(apiRequest("POST", PATH, { cookie, body: { email: " Somchai.S@Chula.ac.th ", role: "STAFF" } }));

    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ data: { email: "somchai.s@chula.ac.th", role: "STAFF", signInMethods: [] } });
    expect(await prisma.user.findUniqueOrThrow({ where: { email: "somchai.s@chula.ac.th" } })).toMatchObject({ emailVerified: true });
  });

  it("promotes a USER (200) and refuses an address that is already staff (409)", async () => {
    const { cookie } = await signedIn("ADMIN");
    await signedIn("USER");

    const promoted = await addRoute(apiRequest("POST", PATH, { cookie, body: { email: "user@example.com", role: "ADMIN" } }));
    expect(promoted.status).toBe(200);
    expect(await promoted.json()).toMatchObject({ data: { role: "ADMIN" } });

    const again = await addRoute(apiRequest("POST", PATH, { cookie, body: { email: "user@example.com", role: "STAFF" } }));
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ success: false, error: { code: "USER_EXISTS" } });
  });

  it("answers 422 to a bad email, the USER role and an unknown field, and 400 to a body that is not JSON", async () => {
    const { cookie } = await signedIn("ADMIN");
    const post = (body: unknown) => addRoute(apiRequest("POST", PATH, { cookie, body }));

    expect((await post({ email: "not-an-email", role: "STAFF" })).status).toBe(422);
    expect((await post({ email: "a@example.com", role: "USER" })).status).toBe(422);
    expect((await post({ email: "a@example.com", role: "STAFF", isActive: false })).status).toBe(422);
    expect((await addRoute(apiRequest("POST", PATH, { cookie, rawBody: "{nope" }))).status).toBe(400);
    expect(await prisma.user.count()).toBe(1);
  });
});

describe("PATCH /api/v1/admin/users/[id]", () => {
  it("changes a role", async () => {
    const { cookie } = await signedIn("ADMIN");
    const staff = await signedIn("STAFF");

    const res = await patch(staff.userId, cookie, { role: "ADMIN" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { id: staff.userId, role: "ADMIN", isActive: true } });
  });

  it("closes an account: the person is signed out at once and cannot sign in again", async () => {
    const { cookie } = await signedIn("ADMIN");
    const staff = await signedIn("STAFF");
    expect((await meRoute(apiRequest("GET", "/api/v1/admin/me", { cookie: staff.cookie }))).status).toBe(200);

    const res = await patch(staff.userId, cookie, { isActive: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { isActive: false } });
    expect((await meRoute(apiRequest("GET", "/api/v1/admin/me", { cookie: staff.cookie }))).status).toBe(401);
    expect(await prisma.session.count({ where: { userId: staff.userId } })).toBe(0);
  });

  it("refuses an ADMIN who would take away the last ADMIN: themselves", async () => {
    const { cookie, userId } = await signedIn("ADMIN");

    for (const body of [{ role: "STAFF" }, { isActive: false }]) {
      const res = await patch(userId, cookie, body);
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ success: false, error: { code: "LAST_ADMIN" } });
    }
    expect(await prisma.user.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({ role: "ADMIN", isActive: true });
  });

  it("lets an ADMIN lower their own role when another ADMIN remains", async () => {
    const { cookie, userId } = await signedIn("ADMIN");
    await prisma.user.create({ data: { email: "second@example.com", name: "Second", role: "ADMIN", emailVerified: true } });

    expect((await patch(userId, cookie, { role: "STAFF" })).status).toBe(200);
    expect((await listRoute(apiRequest("GET", PATH, { cookie }))).status).toBe(403);
  });

  it("answers 404 to an unknown id and to an id that is not a UUID, and 422 to an empty or unknown body", async () => {
    const { cookie, userId } = await signedIn("ADMIN");

    expect((await patch(randomUUID(), cookie, { isActive: false })).status).toBe(404);
    expect((await patch("not-a-uuid", cookie, { isActive: false })).status).toBe(404);
    expect((await patch(userId, cookie, {})).status).toBe(422);
    expect((await patch(userId, cookie, { email: "new@example.com" })).status).toBe(422);
  });
});

describe("the SUPERVISOR role (spec 2 §2)", () => {
  it("is staff for /admin, and is refused where only an ADMIN may go", async () => {
    const { cookie } = await signedIn("SUPERVISOR");
    const me = await meRoute(apiRequest("GET", "/api/v1/admin/me", { cookie }));
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ data: { role: "SUPERVISOR" } });
    expect((await listRoute(apiRequest("GET", PATH, { cookie }))).status).toBe(403);
    expect((await settingsRoute(apiRequest("GET", "/api/v1/admin/settings", { cookie }))).status).toBe(403);
  });

  it("an ADMIN adds a SUPERVISOR, and moves a person to and from the role", async () => {
    const { cookie } = await signedIn("ADMIN");
    const added = await addRoute(apiRequest("POST", PATH, { cookie, body: { email: "head@example.com", role: "SUPERVISOR" } }));
    expect(added.status).toBe(201);
    const { data } = (await added.json()) as { data: { id: string; role: string } };
    expect(data.role).toBe("SUPERVISOR");

    expect((await patch(data.id, cookie, { role: "STAFF" })).status).toBe(200);
    expect((await patch(data.id, cookie, { role: "SUPERVISOR" })).status).toBe(200);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: data.id } })).toMatchObject({ role: "SUPERVISOR" });
  });

  it("refuses to lower the last active ADMIN to SUPERVISOR", async () => {
    const { cookie, userId } = await signedIn("ADMIN");

    const res = await patch(userId, cookie, { role: "SUPERVISOR" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ success: false, error: { code: "LAST_ADMIN" } });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({ role: "ADMIN", isActive: true });
  });

  it("lists ADMINs, then SUPERVISORs, then STAFF", async () => {
    const { cookie } = await signedIn("ADMIN");
    await signedIn("STAFF");
    await signedIn("SUPERVISOR");
    await signedIn("USER");
    const body = await (await listRoute(apiRequest("GET", PATH, { cookie }))).json();
    expect(body.data.users.map((user: { role: string }) => user.role)).toEqual(["ADMIN", "SUPERVISOR", "STAFF"]);
  });
});
