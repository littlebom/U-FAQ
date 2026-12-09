import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/infra/prisma";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "users", "sessions", "accounts", "verifications", "rate_limits", "articles", "article_translations" CASCADE',
  );
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createUser(email: string) {
  return prisma.user.create({ data: { email, name: "Somchai" } });
}

describe("auth tables", () => {
  it("gives a new user the USER role, active, Thai, unverified, and a UUID id", async () => {
    const user = await createUser("somchai@example.com");
    expect(user).toMatchObject({ role: "USER", isActive: true, locale: "th", emailVerified: false });
    expect(user.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("refuses a second user with the same email", async () => {
    await createUser("dup@example.com");
    await expect(createUser("dup@example.com")).rejects.toMatchObject({ code: "P2002" });
  });

  it("deletes a user's sessions and accounts with the user", async () => {
    const user = await createUser("gone@example.com");
    await prisma.session.create({
      data: { userId: user.id, token: "t-1", expiresAt: new Date(Date.now() + 60_000) },
    });
    await prisma.account.create({ data: { userId: user.id, providerId: "credential", accountId: user.id } });

    await prisma.user.delete({ where: { id: user.id } });

    expect(await prisma.session.count()).toBe(0);
    expect(await prisma.account.count()).toBe(0);
  });

  it("keeps articles and translations when their author is deleted, with the author set to null", async () => {
    const user = await createUser("author@example.com");
    const article = await prisma.article.create({ data: { type: "FAQ", createdById: user.id } });
    await prisma.articleTranslation.create({
      data: { articleId: article.id, locale: "th", title: "t", slug: `s-${article.id}`, content: "<p>t</p>", updatedById: user.id },
    });

    await prisma.user.delete({ where: { id: user.id } });

    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).createdById).toBeNull();
    const translation = await prisma.articleTranslation.findFirstOrThrow({ where: { articleId: article.id } });
    expect(translation.updatedById).toBeNull();
  });

  it("refuses an article whose author does not exist", async () => {
    await expect(
      prisma.article.create({ data: { type: "FAQ", createdById: "00000000-0000-4000-8000-000000000000" } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("has a unique rate-limit key", async () => {
    await prisma.rateLimit.create({ data: { key: "1.2.3.4/sign-in", count: 1, lastRequest: BigInt(Date.now()) } });
    await expect(
      prisma.rateLimit.create({ data: { key: "1.2.3.4/sign-in", count: 1, lastRequest: BigInt(Date.now()) } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });
});
