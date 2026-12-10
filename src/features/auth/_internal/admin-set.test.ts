import { describe, expect, it, vi } from "vitest";
import { runAdminSetChange } from "./admin-set";

const prismaError = (state: string, code = "P2010") =>
  Object.assign(new Error(`Raw query failed. Code: \`${state}\`. Message: \`x\``), {
    name: "PrismaClientKnownRequestError",
    code,
    meta: { driverAdapterError: { cause: { originalCode: state } } },
  });

describe("runAdminSetChange", () => {
  it("answers what the change answers", async () => {
    expect(await runAdminSetChange(async () => "done")).toBe("done");
  });

  it("turns the trigger's refusal into 409 LAST_ADMIN", async () => {
    const run = vi.fn(async () => {
      throw prismaError("UF001");
    });
    await expect(runAdminSetChange(run)).rejects.toMatchObject({ code: "LAST_ADMIN", statusCode: 409 });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("runs the change once more after a deadlock", async () => {
    const run = vi.fn<() => Promise<string>>().mockRejectedValueOnce(prismaError("40P01", "P2034")).mockResolvedValueOnce("second try");
    expect(await runAdminSetChange(run)).toBe("second try");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("gives up after a second deadlock and lets the error through", async () => {
    const deadlock = prismaError("40P01", "P2034");
    const run = vi.fn<() => Promise<string>>().mockRejectedValue(deadlock);
    await expect(runAdminSetChange(run)).rejects.toBe(deadlock);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("does not repeat a change that failed for another reason", async () => {
    const run = vi.fn<() => Promise<string>>().mockRejectedValue(new Error("boom"));
    await expect(runAdminSetChange(run)).rejects.toThrow("boom");
    expect(run).toHaveBeenCalledTimes(1);
  });
});
