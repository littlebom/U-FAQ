import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { addStaff, auth, listUsers, updateUser } from "@/features/auth/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { sqlStateOf } from "@/shared/lib/utils/errors";
import { authRequest, cookiesOf, createCredentialUser } from "./auth-helpers";
import { resetContent } from "./content-helpers";

const ACTOR = "00000000-0000-4000-8000-000000000001";

beforeEach(resetContent);

afterAll(async () => {
  await prisma.$disconnect();
});

type RoleName = "USER" | "STAFF" | "SUPERVISOR" | "ADMIN";

function makeUser(email: string, role: RoleName, isActive = true) {
  return prisma.user.create({ data: { email, name: email.split("@")[0], role, isActive, emailVerified: true } });
}

function makeSession(userId: string, token: string) {
  return prisma.session.create({ data: { userId, token, expiresAt: new Date(Date.now() + 3_600_000) } });
}

function makeEmailLink(identifier: string, email: string) {
  return prisma.verification.create({
    data: {
      identifier: `magic-link:${identifier}`,
      value: JSON.stringify({ type: "magic-link", email }),
      expiresAt: new Date(Date.now() + 900_000),
    },
  });
}

const activeAdmins = () => prisma.user.count({ where: { role: "ADMIN", isActive: true } });
const emailLinks = async () => (await prisma.verification.findMany({ orderBy: { identifier: "asc" } })).map((row) => row.identifier);

describe("addStaff", () => {
  it("creates a verified row with no account, a lowercase email and a name from the address", async () => {
    // A link requested for this address before it was staff must not sign the new staff member in by email.
    await makeEmailLink("hash-new", "Somchai.S@chula.ac.th");
    await makeEmailLink("hash-other", "other@example.com");

    const { user, created } = await addStaff(ACTOR, { email: "somchai.s@chula.ac.th", role: "STAFF" });

    expect(created).toBe(true);
    expect(user).toMatchObject({ email: "somchai.s@chula.ac.th", name: "somchai.s", role: "STAFF", isActive: true, signInMethods: [] });
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: { accounts: true } });
    expect(row).toMatchObject({ emailVerified: true, role: "STAFF" });
    expect(row.accounts).toEqual([]);
    expect(await emailLinks()).toEqual(["magic-link:hash-other"]);
  });

  it("keeps the name an ADMIN typed", async () => {
    const { user } = await addStaff(ACTOR, { email: "malee@chula.ac.th", name: "Malee K.", role: "ADMIN" });
    expect(user).toMatchObject({ name: "Malee K.", role: "ADMIN" });
  });

  it("promotes an existing USER and deletes the sessions it made with email links, and its pending links", async () => {
    const existing = await makeUser("reader@example.com", "USER");
    await makeSession(existing.id, "reader-session");
    await makeEmailLink("hash-reader", "reader@example.com");

    const { user, created } = await addStaff(ACTOR, { email: "reader@example.com", role: "STAFF" });

    expect(created).toBe(false);
    expect(user).toMatchObject({ id: existing.id, role: "STAFF", name: "reader" });
    expect(await prisma.session.count({ where: { userId: existing.id } })).toBe(0);
    expect(await emailLinks()).toEqual([]);
  });

  it("refuses an address that is already staff", async () => {
    await makeUser("staff@example.com", "STAFF");
    await expect(addStaff(ACTOR, { email: "staff@example.com", role: "ADMIN" })).rejects.toMatchObject({
      code: "USER_EXISTS",
      statusCode: 409,
    });
    expect((await prisma.user.findUniqueOrThrow({ where: { email: "staff@example.com" } })).role).toBe("STAFF");
  });
});

describe("listUsers", () => {
  beforeEach(async () => {
    await makeUser("zoe@example.com", "STAFF");
    await makeUser("root@example.com", "ADMIN");
    await makeUser("closed@example.com", "STAFF", false);
    await makeUser("reader@example.com", "USER");
  });

  it("lists staff by default, closed accounts included, ADMINs first and then by email", async () => {
    const list = await listUsers({ role: "staff" });
    expect(list.total).toBe(3);
    expect(list.users.map((user) => user.email)).toEqual(["root@example.com", "closed@example.com", "zoe@example.com"]);
    expect(list.users[1].isActive).toBe(false);
  });

  it("lists public users, or everyone", async () => {
    expect((await listUsers({ role: "user" })).users.map((user) => user.email)).toEqual(["reader@example.com"]);
    expect((await listUsers({ role: "all" })).total).toBe(4);
  });

  it("searches part of the email or the name, in any letter case", async () => {
    expect((await listUsers({ role: "all", q: "ZOE" })).users.map((user) => user.email)).toEqual(["zoe@example.com"]);
    expect((await listUsers({ role: "staff", q: "reader" })).total).toBe(0);
  });

  it("says how each person signs in", async () => {
    const root = await prisma.user.findUniqueOrThrow({ where: { email: "root@example.com" } });
    await prisma.account.create({ data: { userId: root.id, providerId: "credential", accountId: root.id, password: "hash" } });
    await prisma.account.create({ data: { userId: root.id, providerId: "microsoft", accountId: "oid-1" } });

    const list = await listUsers({ role: "staff" });
    expect(list.users[0].signInMethods).toEqual(["microsoft", "password"]);
    expect(list.users[1].signInMethods).toEqual([]);
  });
});

describe("updateUser", () => {
  it("closes an account, deletes its sessions and its pending email links, and leaves other people's alone", async () => {
    await makeUser("root@example.com", "ADMIN");
    const target = await makeUser("reader@example.com", "USER");
    const other = await makeUser("other@example.com", "USER");
    await makeSession(target.id, "target-session");
    await makeSession(other.id, "other-session");
    await makeEmailLink("hash-1", "Reader@Example.com");
    await makeEmailLink("hash-2", "other@example.com");
    await prisma.verification.create({ data: { identifier: "something-else", value: "not json", expiresAt: new Date(Date.now() + 900_000) } });

    const user = await updateUser(ACTOR, target.id, { isActive: false });

    expect(user).toMatchObject({ id: target.id, isActive: false, role: "USER" });
    expect(await prisma.session.count({ where: { userId: target.id } })).toBe(0);
    expect(await prisma.session.count({ where: { userId: other.id } })).toBe(1);
    expect((await prisma.verification.findMany({ orderBy: { identifier: "asc" } })).map((row) => row.identifier)).toEqual([
      "magic-link:hash-2",
      "something-else",
    ]);
  });

  it("reopens an account", async () => {
    const target = await makeUser("closed@example.com", "STAFF", false);
    expect(await updateUser(ACTOR, target.id, { isActive: true })).toMatchObject({ isActive: true, role: "STAFF" });
  });

  it("changes a role; a USER who becomes staff loses the sessions and links made by email, a demoted one keeps them", async () => {
    await makeUser("root@example.com", "ADMIN");
    const reader = await makeUser("reader@example.com", "USER");
    const staff = await makeUser("staff@example.com", "STAFF");
    await makeSession(reader.id, "reader-session");
    await makeSession(staff.id, "staff-session");
    await makeEmailLink("hash-reader", "reader@example.com");
    await makeEmailLink("hash-staff", "staff@example.com");

    expect(await updateUser(ACTOR, reader.id, { role: "STAFF" })).toMatchObject({ role: "STAFF" });
    expect(await updateUser(ACTOR, staff.id, { role: "USER" })).toMatchObject({ role: "USER" });

    expect(await prisma.session.count({ where: { userId: reader.id } })).toBe(0);
    expect(await prisma.session.count({ where: { userId: staff.id } })).toBe(1);
    expect(await emailLinks()).toEqual(["magic-link:hash-staff"]);
  });

  it("refuses to demote or close the last active ADMIN", async () => {
    const only = await makeUser("only@example.com", "ADMIN");
    await makeUser("closed-admin@example.com", "ADMIN", false);

    await expect(updateUser(ACTOR, only.id, { role: "STAFF" })).rejects.toMatchObject({ code: "LAST_ADMIN", statusCode: 409 });
    await expect(updateUser(ACTOR, only.id, { isActive: false })).rejects.toMatchObject({ code: "LAST_ADMIN", statusCode: 409 });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: only.id } })).toMatchObject({ role: "ADMIN", isActive: true });
  });

  it("lets one of two ADMINs go", async () => {
    const first = await makeUser("first@example.com", "ADMIN");
    await makeUser("second@example.com", "ADMIN");
    expect(await updateUser(ACTOR, first.id, { role: "STAFF" })).toMatchObject({ role: "STAFF" });
    expect(await activeAdmins()).toBe(1);
  });

  it("lets only one of two changes at the same moment take an ADMIN away", async () => {
    const first = await makeUser("first@example.com", "ADMIN");
    const second = await makeUser("second@example.com", "ADMIN");

    const results = await Promise.allSettled([
      updateUser(ACTOR, first.id, { role: "STAFF" }),
      updateUser(ACTOR, second.id, { isActive: false }),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const refused = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(refused?.reason).toMatchObject({ code: "LAST_ADMIN", statusCode: 409 });
    expect(await activeAdmins()).toBe(1);
  });

  it("answers not found for an unknown id and for an id that is not a UUID", async () => {
    await expect(updateUser(ACTOR, "00000000-0000-4000-8000-00000000dead", { isActive: false })).rejects.toMatchObject({ statusCode: 404 });
    await expect(updateUser(ACTOR, "not-a-uuid", { isActive: false })).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("the database's own guard (the trigger)", () => {
  it("refuses an update or a delete outside the service that would leave no active ADMIN", async () => {
    const only = await makeUser("only@example.com", "ADMIN");

    const refused: unknown = await prisma.user.update({ where: { id: only.id }, data: { role: "STAFF" } }).catch((error: unknown) => error);
    // The app recognises the trigger by its SQLSTATE (handleApiError and runAdminSetChange rely on this).
    expect(sqlStateOf(refused)).toBe("UF001");
    await expect(prisma.user.update({ where: { id: only.id }, data: { isActive: false } })).rejects.toThrow();
    await expect(prisma.user.delete({ where: { id: only.id } })).rejects.toThrow();
    expect(await prisma.user.findUniqueOrThrow({ where: { id: only.id } })).toMatchObject({ role: "ADMIN", isActive: true });
  });

  it("lets a change through while another active ADMIN remains, and any change to other accounts", async () => {
    const first = await makeUser("first@example.com", "ADMIN");
    await makeUser("second@example.com", "ADMIN");
    const staff = await makeUser("staff@example.com", "STAFF");

    await prisma.user.delete({ where: { id: first.id } });
    await prisma.user.update({ where: { id: staff.id }, data: { isActive: false } });
    await prisma.user.delete({ where: { id: staff.id } });
    expect(await activeAdmins()).toBe(1);
  });

  it("lets only one of two deletes at the same moment remove an ADMIN", async () => {
    const first = await makeUser("first@example.com", "ADMIN");
    const second = await makeUser("second@example.com", "ADMIN");

    const results = await Promise.allSettled([
      prisma.user.delete({ where: { id: first.id } }),
      prisma.user.delete({ where: { id: second.id } }),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await activeAdmins()).toBe(1);
  });
});

describe("deleting your own account (better-auth's /delete-user)", () => {
  const PASSWORD = "a-long-password-1";

  async function adminCookie(email: string): Promise<string> {
    await createCredentialUser({ email, password: PASSWORD, role: "ADMIN" });
    return cookiesOf(await auth.handler(authRequest("/sign-in/email", { body: { email, password: PASSWORD } })));
  }

  it("lets only one of two ADMINs who delete their accounts at the same moment go; the other is told why", async () => {
    const [first, second] = [await adminCookie("first@example.com"), await adminCookie("second@example.com")];

    const answers = await Promise.all([
      auth.handler(authRequest("/delete-user", { body: {}, cookie: first })),
      auth.handler(authRequest("/delete-user", { body: {}, cookie: second })),
    ]);

    expect(answers.map((res) => res.status).sort()).toEqual([200, 409]);
    const refused = answers.find((res) => res.status === 409)!;
    expect(await refused.json()).toMatchObject({ code: "LAST_ADMIN" });
    expect(await prisma.user.count()).toBe(1);
    expect(await activeAdmins()).toBe(1);
  });

  it("answers 409, not 500, when the admin lock deadlocks twice in a row, and deletes nothing", async () => {
    const [cookie] = [await adminCookie("first@example.com"), await adminCookie("second@example.com")];
    const deadlock = () => Object.assign(new Error("deadlock detected"), { name: "PrismaClientKnownRequestError", code: "P2034" });
    const transaction = vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(deadlock()).mockRejectedValueOnce(deadlock());
    try {
      const res = await auth.handler(authRequest("/delete-user", { body: {}, cookie }));
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ code: "CONFLICT" });
      expect(transaction).toHaveBeenCalledTimes(2);
    } finally {
      transaction.mockRestore();
    }
    expect(await prisma.user.count()).toBe(2);
    expect(await activeAdmins()).toBe(2);
  });
});
