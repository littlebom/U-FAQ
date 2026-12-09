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
function isRecordNotFound(error: unknown): boolean {
  if (error === null || typeof error !== "object") return false;
  const e = error as { name?: unknown; code?: unknown };
  return e.name === "PrismaClientKnownRequestError" && e.code === "P2025";
}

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

  logger.error("Unhandled API error", {
    err: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  return fail("INTERNAL_ERROR", "เกิดข้อผิดพลาดภายในระบบ", 500);
}
