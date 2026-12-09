import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// nextCookies() writes cookies through next/headers, which only works inside a Next request scope.
vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));
// Capture the link instead of queueing an email.
vi.mock("@/features/auth/_internal/magic-link-mail", () => ({
  MAGIC_LINK_MINUTES: 15,
  deliverMagicLink: vi.fn(async () => undefined),
}));
// The request path only enqueues: capture the job instead of adding it to Redis. The processor stays real.
vi.mock("@/features/auth/_internal/magic-link-queue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/_internal/magic-link-queue")>()),
  enqueueMagicLink: vi.fn(async () => undefined),
}));

import { auth } from "@/features/auth/server";
import { deliverMagicLink } from "@/features/auth/_internal/magic-link-mail";
import { enqueueMagicLink, processMagicLinkJob } from "@/features/auth/_internal/magic-link-queue";
import { QueueUnavailableError } from "@/shared/lib/infra/queue/define-queue";
import { prisma } from "@/shared/lib/infra/prisma";
import { AUTH_TABLES, authRequest, cookiesOf, createCredentialUser } from "./auth-helpers";

const deliver = vi.mocked(deliverMagicLink);
const enqueue = vi.mocked(enqueueMagicLink);

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE ${AUTH_TABLES} CASCADE`);
  deliver.mockClear();
  enqueue.mockReset();
  enqueue.mockResolvedValue(undefined);
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function requestLink(email: string, callbackURL = "/en/account") {
  return auth.handler(authRequest("/sign-in/magic-link", { body: { email, callbackURL, errorCallbackURL: "/en/login" } }));
}

async function seedUsers() {
  await prisma.user.create({ data: { email: "user@example.com", name: "User", emailVerified: true } });
  await prisma.user.create({ data: { email: "staff@example.com", name: "Staff", role: "STAFF", emailVerified: true } });
  await prisma.user.create({ data: { email: "admin@example.com", name: "Admin", role: "ADMIN", emailVerified: true } });
  await prisma.user.create({ data: { email: "off@example.com", name: "Off", isActive: false, emailVerified: true } });
}

const ALL_KINDS = ["unknown@example.com", "user@example.com", "staff@example.com", "admin@example.com", "off@example.com"];

describe("email sign-in link: the request", () => {
  it("answers every address the same and queues exactly one job for each, without a lookup", async () => {
    await seedUsers();
    for (const email of ALL_KINDS) {
      enqueue.mockClear();
      const res = await requestLink(email);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: true });
      expect(enqueue).toHaveBeenCalledTimes(1);
      expect(enqueue.mock.calls[0][0]).toMatchObject({ email });
    }
    expect(deliver).not.toHaveBeenCalled();
  });

  it("answers a USER and a STAFF address with the same 503 while the queue is down", async () => {
    await seedUsers();
    enqueue.mockRejectedValue(new QueueUnavailableError("auth-magic-link"));
    const user = await requestLink("user@example.com");
    const staff = await requestLink("staff@example.com");
    expect(user.status).toBe(503);
    expect(staff.status).toBe(503);
    const userBody = await user.json();
    expect(userBody).toMatchObject({ code: "EMAIL_UNAVAILABLE" });
    expect(await staff.json()).toEqual(userBody);
  });
});

describe("email sign-in link: the worker", () => {
  const url = "http://localhost:3000/api/auth/magic-link/verify?token=abc&callbackURL=%2Fen%2Faccount";

  it("delivers to an unknown address and to an active USER", async () => {
    await seedUsers();
    await processMagicLinkJob({ email: "Unknown@Example.com", url });
    await processMagicLinkJob({ email: "user@example.com", url });
    expect(deliver.mock.calls.map(([job]) => job.email)).toEqual(["Unknown@Example.com", "user@example.com"]);
  });

  it("skips STAFF, ADMIN and inactive accounts", async () => {
    await seedUsers();
    for (const email of ["staff@example.com", "Admin@Example.com", "off@example.com"]) {
      await processMagicLinkJob({ email, url });
    }
    expect(deliver).not.toHaveBeenCalled();
  });
});

describe("email sign-in link: the link", () => {
  it("signs in a new verified USER", async () => {
    const res = await requestLink("New.Person@Example.com");
    expect(res.status).toBe(200);

    const { url } = enqueue.mock.calls[0][0];
    const verified = await auth.handler(authRequest(url));
    expect(verified.status).toBe(302);
    expect(verified.headers.get("location")).toMatch(/\/en\/account$/);
    expect(cookiesOf(verified)).toContain("better-auth.session_token=");

    const user = await prisma.user.findUniqueOrThrow({ where: { email: "new.person@example.com" } });
    expect(user).toMatchObject({ role: "USER", isActive: true, emailVerified: true });
  });

  it("stores only a hash of the token", async () => {
    await requestLink("hashed@example.com");
    const token = new URL(enqueue.mock.calls[0][0].url).searchParams.get("token")!;
    const rows = await prisma.verification.findMany({ select: { identifier: true } });
    expect(rows).toHaveLength(1);
    expect(rows[0].identifier).toMatch(/^magic-link:/);
    expect(rows[0].identifier).not.toContain(token);
  });

  it("works once: the second click is refused", async () => {
    await requestLink("once@example.com");
    const { url } = enqueue.mock.calls[0][0];
    await auth.handler(authRequest(url));
    const again = await auth.handler(authRequest(url));
    expect(again.status).toBe(302);
    expect(again.headers.get("location")).toMatch(/error=INVALID_TOKEN/i);
  });
});

describe("password sign-in", () => {
  it("signs in a credential account and refuses it once it is inactive", async () => {
    const user = await createCredentialUser({ email: "admin@example.com", password: "a-long-password-1", role: "ADMIN" });
    const ok = await auth.handler(authRequest("/sign-in/email", { body: { email: "admin@example.com", password: "a-long-password-1" } }));
    expect(ok.status).toBe(200);
    expect(cookiesOf(ok)).toContain("better-auth.session_token=");

    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    await prisma.session.deleteMany({});
    const refused = await auth.handler(
      authRequest("/sign-in/email", { body: { email: "admin@example.com", password: "a-long-password-1" } }),
    );
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "ACCOUNT_DISABLED" });
    expect(await prisma.session.count()).toBe(0);
  });

  it("refuses a wrong password", async () => {
    await createCredentialUser({ email: "user@example.com", password: "a-long-password-1" });
    const res = await auth.handler(authRequest("/sign-in/email", { body: { email: "user@example.com", password: "wrong-password-0" } }));
    expect(res.status).toBe(401);
  });
});

describe("delete account", () => {
  async function signIn(email: string, password: string): Promise<string> {
    const res = await auth.handler(authRequest("/sign-in/email", { body: { email, password } }));
    expect(res.status).toBe(200);
    return cookiesOf(res);
  }

  it("deletes the account; the person's articles stay, with no author", async () => {
    const user = await createCredentialUser({ email: "writer@example.com", password: "a-long-password-1", role: "STAFF" });
    const article = await prisma.article.create({ data: { type: "FAQ", createdById: user.id } });
    const cookie = await signIn("writer@example.com", "a-long-password-1");

    const res = await auth.handler(authRequest("/delete-user", { body: {}, cookie }));
    expect(res.status).toBe(200);
    expect(await prisma.user.count({ where: { id: user.id } })).toBe(0);
    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).createdById).toBeNull();
  });

  it("refuses to delete the last active ADMIN", async () => {
    const admin = await createCredentialUser({ email: "only@example.com", password: "a-long-password-1", role: "ADMIN" });
    const cookie = await signIn("only@example.com", "a-long-password-1");

    const res = await auth.handler(authRequest("/delete-user", { body: {}, cookie }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "LAST_ADMIN" });
    expect(await prisma.user.count({ where: { id: admin.id } })).toBe(1);
  });
});
