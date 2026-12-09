import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/infra/prisma";

const IDENTIFIER = "timezone-db-test";

afterAll(async () => {
  await prisma.verification.deleteMany({ where: { identifier: IDENTIFIER } });
  await prisma.$disconnect();
});

describe("the time zone of database sessions", () => {
  it("is UTC, whatever the server's own setting", async () => {
    const [row] = await prisma.$queryRaw<{ zone: string }[]>`SELECT current_setting('TimeZone') AS zone`;
    expect(row.zone).toBe("UTC");
  });

  it("stores a time written by Prisma as the same moment the database's clock shows", async () => {
    const now = new Date();
    const written = await prisma.verification.create({ data: { identifier: IDENTIFIER, value: "x", expiresAt: now } });

    const [row] = await prisma.$queryRaw<{ seconds: number }[]>`
      SELECT abs(extract(epoch FROM (now() - expires_at)))::float8 AS seconds FROM verifications WHERE id = ${written.id}::uuid`;
    // 25 200 seconds (7 hours) in an Asia/Bangkok session without the fix.
    expect(row.seconds).toBeLessThan(60);

    const read = await prisma.verification.findUniqueOrThrow({ where: { id: written.id } });
    expect(read.expiresAt.getTime()).toBe(now.getTime());
  });

  it("reads the database's clock as the same moment the process shows", async () => {
    const [row] = await prisma.$queryRaw<{ at: Date }[]>`SELECT now() AS at`;
    expect(Math.abs(row.at.getTime() - Date.now())).toBeLessThan(60_000);
  });
});
