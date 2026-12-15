import type { NextResponse } from "next/server";
import { logger } from "@/shared/lib/infra/logger";
import { fail } from "./api-response";

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public statusCode: number = 400,
    /** machine-readable payload the client acts on (sent as `error.details`) */
    public details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const errors = {
  unauthorized: (message = "กรุณาเข้าสู่ระบบ") => new AppError("UNAUTHORIZED", message, 401),
  forbidden: (message = "ไม่มีสิทธิ์ดำเนินการ") => new AppError("FORBIDDEN", message, 403),
  notFound: (message = "ไม่พบข้อมูล") => new AppError("NOT_FOUND", message, 404),
  conflict: (message = "ข้อมูลซ้ำ") => new AppError("CONFLICT", message, 409),
  badRequest: (message = "คำขอไม่ถูกต้อง") => new AppError("BAD_REQUEST", message, 400),
  validation: (message = "ข้อมูลไม่ถูกต้อง") => new AppError("VALIDATION_ERROR", message, 422),
  internal: (message = "เกิดข้อผิดพลาดภายในระบบ") => new AppError("INTERNAL_ERROR", message, 500),
};

type ZodLike = { issues: Array<{ path: PropertyKey[]; message: string }> };

function isZodError(error: unknown): error is ZodLike {
  return error !== null && typeof error === "object" && Array.isArray((error as { issues?: unknown }).issues);
}

/** Prisma P2023 and Postgres 22P02 both mean "this id is not a uuid": no such row, not a server fault. */
function isMalformedId(error: unknown): boolean {
  if (error === null || typeof error !== "object") return false;
  const e = error as { name?: unknown; code?: unknown; message?: unknown };
  if (e.name === "PrismaClientKnownRequestError" && e.code === "P2023") return true;
  return String(e.name).startsWith("PrismaClient") && String(e.message).includes("22P02");
}

/** Prisma P2025: the row an update or delete needed is gone (deleted meanwhile) — "no such row", like a 404. */
export function isRecordNotFound(error: unknown): boolean {
  if (error === null || typeof error !== "object") return false;
  const e = error as { name?: unknown; code?: unknown };
  return e.name === "PrismaClientKnownRequestError" && e.code === "P2025";
}

type DatabaseErrorLike = {
  name?: unknown;
  code?: unknown;
  message?: unknown;
  meta?: { driverAdapterError?: { cause?: { originalCode?: unknown } } };
};

/**
 * The PostgreSQL SQLSTATE of a database error from Prisma, or null. adapter-pg keeps it as `originalCode`; for a state
 * Prisma has no code of its own for, the message carries it too ("Raw query failed. Code: `UF001`").
 */
export function sqlStateOf(error: unknown): string | null {
  if (error === null || typeof error !== "object") return null;
  const e = error as DatabaseErrorLike;
  if (!String(e.name).startsWith("PrismaClient")) return null;
  const original = e.meta?.driverAdapterError?.cause?.originalCode;
  if (typeof original === "string") return original;
  return /Code: `([0-9A-Z]{5})`/.exec(String(e.message))?.[1] ?? null;
}

/** A deadlock or a serialization failure: PostgreSQL rolled this transaction back so that another could finish. */
export function isWriteConflict(error: unknown): boolean {
  if (error === null || typeof error !== "object") return false;
  const e = error as DatabaseErrorLike;
  if (e.name === "PrismaClientKnownRequestError" && e.code === "P2034") return true;
  const state = sqlStateOf(error);
  return state === "40P01" || state === "40001";
}

/** SQLSTATE raised by the trigger `ufaq_keep_one_admin` (migration 20261210000000_last_admin_guard). */
const LAST_ADMIN_STATE = "UF001";

export function handleApiError(error: unknown): NextResponse {
  if (isZodError(error)) {
    return fail(
      "VALIDATION_ERROR",
      "ข้อมูลไม่ถูกต้อง",
      422,
      error.issues.map((issue) => ({ field: issue.path.map(String).join("."), message: issue.message })),
    );
  }

  if (error instanceof AppError) {
    return fail(error.code, error.message, error.statusCode, error.details);
  }

  if (isMalformedId(error) || isRecordNotFound(error)) {
    return fail("NOT_FOUND", "ไม่พบข้อมูล", 404);
  }

  // The database's own refusals. Shared code knows the SQLSTATE, not the feature that owns the rule.
  if (sqlStateOf(error) === LAST_ADMIN_STATE) {
    return fail("LAST_ADMIN", "ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อยหนึ่งคน", 409);
  }
  if (isWriteConflict(error)) {
    return fail("CONFLICT", "มีการแก้ไขข้อมูลเดียวกันพร้อมกัน กรุณาลองใหม่", 409);
  }

  logger.error("Unhandled API error", {
    err: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  return fail("INTERNAL_ERROR", "เกิดข้อผิดพลาดภายในระบบ", 500);
}
