import "server-only";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { prisma } from "@/shared/lib/infra/prisma";

const input = z.object({
  email: z.email({ message: "a valid email is required" }).transform((value) => value.trim().toLowerCase()),
  password: z.string().min(12, "the password must be at least 12 characters").max(128),
  name: z.string().trim().min(1).max(100).optional(),
});

/**
 * Create the first or the backup ADMIN, or turn an existing account into an active ADMIN with this password (spec §5).
 * The row is emailVerified = true: an unverified row would block Microsoft linking and could be wiped by an email-link
 * sign-in (plan decision 2). The credential account has the same shape better-auth's sign-up writes.
 */
export async function createAdmin(raw: { email: string; password: string; name?: string }): Promise<{ id: string; created: boolean }> {
  const { email, password, name } = input.parse(raw);
  const hash = await hashPassword(password);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { email }, select: { id: true } });
    const user = existing
      ? await tx.user.update({
          where: { id: existing.id },
          data: { role: "ADMIN", isActive: true, emailVerified: true, ...(name ? { name } : {}) },
          select: { id: true },
        })
      : await tx.user.create({
          data: { email, name: name ?? email.split("@")[0], role: "ADMIN", isActive: true, emailVerified: true },
          select: { id: true },
        });

    const account = await tx.account.findFirst({ where: { userId: user.id, providerId: "credential" }, select: { id: true } });
    if (account) {
      await tx.account.update({ where: { id: account.id }, data: { password: hash } });
    } else {
      await tx.account.create({ data: { userId: user.id, providerId: "credential", accountId: user.id, password: hash } });
    }
    return { id: user.id, created: !existing };
  });
}
