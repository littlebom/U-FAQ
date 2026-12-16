import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { verifyPassword } from "better-auth/crypto";
import { auth, createAdmin } from "@/features/auth/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { AUTH_TABLES, authRequest } from "./auth-helpers";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE ${AUTH_TABLES} CASCADE`);
});

afterAll(async () => {
  await prisma.$disconnect();
});

const credential = (userId: string) => prisma.account.findMany({ where: { userId, providerId: "credential" } });

describe("createAdmin", () => {
  it("creates a verified, active ADMIN with a password that signs in", async () => {
    const { id, created } = await createAdmin({ email: "Root@Example.com", password: "a-very-long-password" });
    expect(created).toBe(true);
    expect(await prisma.user.findUniqueOrThrow({ where: { id } })).toMatchObject({
      email: "root@example.com",
      name: "root",
      role: "ADMIN",
      isActive: true,
      emailVerified: true,
    });

    const res = await auth.handler(
      authRequest("/sign-in/email", { body: { email: "root@example.com", password: "a-very-long-password" } }),
    );
    expect(res.status).toBe(200);
  });

  it("promotes an existing account and replaces its password, keeping one credential", async () => {
    const existing = await prisma.user.create({ data: { email: "malee@example.com", name: "Malee", isActive: false } });
    await createAdmin({ email: "malee@example.com", password: "first-long-password" });
    const { id, created } = await createAdmin({ email: "malee@example.com", password: "second-long-password", name: "Malee K." });

    expect(created).toBe(false);
    expect(id).toBe(existing.id);
    expect(await prisma.user.findUniqueOrThrow({ where: { id } })).toMatchObject({
      name: "Malee K.",
      role: "ADMIN",
      isActive: true,
      emailVerified: true,
    });
    const accounts = await credential(id);
    expect(accounts).toHaveLength(1);
    expect(await verifyPassword({ hash: accounts[0].password!, password: "second-long-password" })).toBe(true);
  });

  it("signs a former USER out and voids their email links when it makes them an ADMIN", async () => {
    const reader = await prisma.user.create({ data: { email: "reader@example.com", name: "Reader", emailVerified: true } });
    await prisma.session.create({ data: { userId: reader.id, token: "reader-session", expiresAt: new Date(Date.now() + 3_600_000) } });
    await prisma.verification.create({
      data: {
        identifier: "magic-link:hash-1",
        value: JSON.stringify({ type: "magic-link", email: "reader@example.com" }),
        expiresAt: new Date(Date.now() + 900_000),
      },
    });

    await createAdmin({ email: "reader@example.com", password: "a-very-long-password" });

    expect(await prisma.session.count({ where: { userId: reader.id } })).toBe(0);
    expect(await prisma.verification.count()).toBe(0);
  });

  it("refuses a password shorter than 8 characters and a bad email", async () => {
    await expect(createAdmin({ email: "a@example.com", password: "7-chars" })).rejects.toThrow(/at least 8/);
    await expect(createAdmin({ email: "not-an-email", password: "a-very-long-password" })).rejects.toThrow(/email/i);
    expect(await prisma.user.count()).toBe(0);
  });
});
