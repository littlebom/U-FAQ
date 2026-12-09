import type { Prisma } from "@/generated/prisma";
import { AppError, isWriteConflict, sqlStateOf } from "@/shared/lib/utils/errors";

/** Spec §5: the answer to a change that would leave no active ADMIN. */
export function lastAdminError(): AppError {
  return new AppError("LAST_ADMIN", "ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อยหนึ่งคน", 409);
}

/**
 * One change to the set of active ADMINs at a time. Every path of the app takes this lock before it touches a user
 * row; the database trigger `ufaq_keep_one_admin` takes the same lock (migration 20261210000000_last_admin_guard).
 * `$executeRaw`, not `$queryRaw`: the function returns `void`, a column type `$queryRaw` refuses to read.
 */
export async function lockAdminSet(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(7203105)`;
}

/**
 * Runs one transaction that may take an ADMIN away. A change made outside the app (psql, a script) locks its row
 * first and the advisory lock second, the other way round from the app, so the two can deadlock: PostgreSQL then
 * aborts one side, and when it is ours the change runs once more. The trigger's own refusal becomes 409 LAST_ADMIN.
 */
export async function runAdminSetChange<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      if (sqlStateOf(error) === "UF001") throw lastAdminError();
      if (attempt === 1 && isWriteConflict(error)) continue;
      throw error;
    }
  }
}
