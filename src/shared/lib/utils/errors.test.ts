import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { errors, handleApiError, isWriteConflict, sqlStateOf } from "./errors";

vi.mock("@/shared/lib/infra/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));

describe("handleApiError", () => {
  it("answers a zod error as 422 with one detail per field", async () => {
    const parsed = z.object({ title: z.string().min(1) }).safeParse({ title: "" });
    const res = handleApiError(parsed.error);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details[0].field).toBe("title");
  });

  it("answers an AppError with its own status and code", async () => {
    const res = handleApiError(errors.notFound("ไม่พบบทความ"));
    expect(res.status).toBe(404);
    expect((await res.json()).error).toEqual({ code: "NOT_FOUND", message: "ไม่พบบทความ" });
  });

  it("answers Prisma P2025 (the row is gone) as 404 NOT_FOUND", async () => {
    const gone = Object.assign(new Error("No record was found for an update."), { name: "PrismaClientKnownRequestError", code: "P2025" });
    const res = handleApiError(gone);
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("NOT_FOUND");
  });

  it("answers an unknown error as 500 without leaking its message", async () => {
    const res = handleApiError(new Error("connection string with password"));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("password");
  });
});

/** The shape Prisma 7 with adapter-pg gives a PostgreSQL error it has no code of its own for (P2010). */
const rawFailure = (state: string, message: string) =>
  Object.assign(new Error(`Raw query failed. Code: \`${state}\`. Message: \`${message}\``), {
    name: "PrismaClientKnownRequestError",
    code: "P2010",
    meta: { driverAdapterError: { cause: { originalCode: state, originalMessage: message } } },
  });

describe("sqlStateOf", () => {
  it("reads the SQLSTATE the driver adapter kept", () => {
    expect(sqlStateOf(rawFailure("UF001", "LAST_ADMIN: the last active admin cannot be closed"))).toBe("UF001");
  });

  it("falls back to the code in the message", () => {
    const error = Object.assign(new Error("Raw query failed. Code: `40P01`. Message: `deadlock detected`"), { name: "PrismaClientUnknownRequestError" });
    expect(sqlStateOf(error)).toBe("40P01");
  });

  it("answers null for anything that is not a Prisma error", () => {
    expect(sqlStateOf(new Error("Code: `UF001`"))).toBeNull();
    expect(sqlStateOf(null)).toBeNull();
    expect(sqlStateOf("UF001")).toBeNull();
  });
});

describe("isWriteConflict", () => {
  it("knows Prisma's own code and PostgreSQL's deadlock and serialization states", () => {
    const p2034 = Object.assign(new Error("Transaction failed due to a write conflict or a deadlock."), {
      name: "PrismaClientKnownRequestError",
      code: "P2034",
    });
    expect(isWriteConflict(p2034)).toBe(true);
    expect(isWriteConflict(rawFailure("40P01", "deadlock detected"))).toBe(true);
    expect(isWriteConflict(rawFailure("40001", "could not serialize access"))).toBe(true);
    expect(isWriteConflict(rawFailure("UF001", "LAST_ADMIN"))).toBe(false);
    expect(isWriteConflict(new Error("deadlock detected"))).toBe(false);
  });
});

describe("handleApiError and the database's own refusals", () => {
  it("answers the last-admin trigger (UF001) as 409 LAST_ADMIN", async () => {
    const res = handleApiError(rawFailure("UF001", "LAST_ADMIN: the last active admin cannot be closed, demoted or deleted"));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("LAST_ADMIN");
  });

  it("answers a deadlock as 409 CONFLICT, not as a server fault", async () => {
    const res = handleApiError(rawFailure("40P01", "deadlock detected"));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("CONFLICT");
  });
});
