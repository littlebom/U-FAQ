import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { errors, handleApiError } from "./errors";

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
