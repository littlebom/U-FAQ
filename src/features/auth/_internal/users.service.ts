import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { AppError, errors } from "@/shared/lib/utils/errors";
import { lastAdminError, lockAdminSet, runAdminSetChange } from "./admin-set";
import { deleteEmailLinks } from "./email-links";
import { leavesActiveAdmins, wouldRemoveLastAdmin } from "./policies";
import type { AdminUser, AdminUserList, SignInMethod } from "./user-types";
import { USER_LIST_LIMIT, type AddStaffInput, type UpdateUserInput, type UserListQuery } from "./users.validation";

const NOT_FOUND = "ไม่พบผู้ใช้";
const EXISTS = "อีเมลนี้เป็นเจ้าหน้าที่อยู่แล้ว";

const SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  isActive: true,
  createdAt: true,
  accounts: { select: { providerId: true } },
} satisfies Prisma.UserSelect;

type Row = Prisma.UserGetPayload<{ select: typeof SELECT }>;

function toAdminUser(row: Row): AdminUser {
  const providers = new Set(row.accounts.map((account) => account.providerId));
  const signInMethods: SignInMethod[] = [];
  if (providers.has("microsoft")) signInMethods.push("microsoft");
  if (providers.has("credential")) signInMethods.push("password");
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    isActive: row.isActive,
    signInMethods,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Staff by default (closed accounts included), ADMINs first, then by email. `q` matches part of the email or name. */
export async function listUsers(query: UserListQuery): Promise<AdminUserList> {
  const where: Prisma.UserWhereInput = {};
  if (query.role === "staff") where.role = { not: "USER" };
  else if (query.role === "user") where.role = "USER";
  if (query.q) {
    where.OR = [{ email: { contains: query.q, mode: "insensitive" } }, { name: { contains: query.q, mode: "insensitive" } }];
  }
  const [rows, total] = await Promise.all([
    // The Role enum is declared USER, STAFF, SUPERVISOR, ADMIN, so descending puts ADMINs first.
    prisma.user.findMany({ where, select: SELECT, orderBy: [{ role: "desc" }, { email: "asc" }], take: USER_LIST_LIMIT }),
    prisma.user.count({ where }),
  ]);
  return { users: rows.map(toAdminUser), total };
}

const isUniqueViolation = (error: unknown): boolean =>
  error !== null && typeof error === "object" && (error as { code?: unknown }).code === "P2002";

/**
 * Spec §5 step 1. An unknown address gets a row in advance: verified, because better-auth links a Microsoft account
 * only to a verified row (plan 1B decision 2), and without an account until the first Microsoft sign-in. An address
 * that is a USER is promoted and signed out: its sessions were made with email links, which staff may not use.
 * In both cases the pending email links of the address are deleted: a link requested before this moment would
 * otherwise still sign the new staff member in.
 */
export async function addStaff(actorId: string, input: AddStaffInput): Promise<{ user: AdminUser; created: boolean }> {
  let result: { user: AdminUser; created: boolean };
  try {
    result = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { email: input.email }, select: { id: true, role: true } });
      if (!existing) {
        const row = await tx.user.create({
          data: { email: input.email, name: input.name ?? input.email.split("@")[0], role: input.role, emailVerified: true },
          select: SELECT,
        });
        await deleteEmailLinks(tx, input.email);
        return { user: toAdminUser(row), created: true };
      }
      if (existing.role !== "USER") throw new AppError("USER_EXISTS", EXISTS, 409);
      await tx.session.deleteMany({ where: { userId: existing.id } });
      await deleteEmailLinks(tx, input.email);
      const row = await tx.user.update({
        where: { id: existing.id },
        data: { role: input.role, emailVerified: true, ...(input.name ? { name: input.name } : {}) },
        select: SELECT,
      });
      return { user: toAdminUser(row), created: false };
    });
  } catch (error) {
    // Two ADMINs added the same new address at the same moment.
    if (isUniqueViolation(error)) throw new AppError("USER_EXISTS", EXISTS, 409);
    throw error;
  }
  logger.info("staff added", { component: "users", actorId, targetId: result.user.id, role: result.user.role, created: result.created });
  return result;
}

/**
 * Change a role, or close or reopen an account (spec §5 step 3). The last active ADMIN is never closed or demoted.
 * Closing signs the person out and voids their pending email links (spec §4); account rows and content are kept.
 * A USER who becomes staff is signed out and loses their pending email links too (spec §5: email links are for USER).
 */
export async function updateUser(actorId: string, id: string, input: UpdateUserInput): Promise<AdminUser> {
  if (!z.uuid().safeParse(id).success) throw errors.notFound(NOT_FOUND);

  const user = await runAdminSetChange(() =>
    prisma.$transaction(async (tx) => {
      await lockAdminSet(tx);
      const target = await tx.user.findUnique({ where: { id }, select: { id: true, email: true, role: true, isActive: true } });
      if (!target) throw errors.notFound(NOT_FOUND);

      const next = { role: input.role ?? target.role, isActive: input.isActive ?? target.isActive };
      if (leavesActiveAdmins(target, next)) {
        const activeAdminCount = await tx.user.count({ where: { role: "ADMIN", isActive: true } });
        if (wouldRemoveLastAdmin({ ...target, activeAdminCount })) throw lastAdminError();
      }

      const row = await tx.user.update({ where: { id }, data: next, select: SELECT });
      const closed = target.isActive && !next.isActive;
      const becameStaff = target.role === "USER" && next.role !== "USER";
      if (closed || becameStaff) {
        await tx.session.deleteMany({ where: { userId: id } });
        await deleteEmailLinks(tx, target.email);
      }
      return toAdminUser(row);
    }),
  );

  logger.info("user changed", { component: "users", actorId, targetId: user.id, role: user.role, isActive: user.isActive });
  return user;
}

/**
 * For better-auth's `deleteUser.beforeDelete` (auth.ts). An active ADMIN who deletes their own account is first
 * closed here, under the same lock as every other change to the set of ADMINs, or refused with LAST_ADMIN when no
 * other active ADMIN would remain. better-auth then deletes a row that is no longer an active ADMIN, so its delete
 * cannot race another ADMIN's and never meets the database trigger. Any other account passes untouched.
 */
export async function closeAdminBeforeDelete(id: string): Promise<void> {
  await runAdminSetChange(() =>
    prisma.$transaction(async (tx) => {
      await lockAdminSet(tx);
      const target = await tx.user.findUnique({ where: { id }, select: { role: true, isActive: true } });
      if (!target || !(target.role === "ADMIN" && target.isActive)) return;
      const activeAdminCount = await tx.user.count({ where: { role: "ADMIN", isActive: true } });
      if (wouldRemoveLastAdmin({ ...target, activeAdminCount })) throw lastAdminError();
      await tx.user.update({ where: { id }, data: { isActive: false } });
    }),
  );
}
