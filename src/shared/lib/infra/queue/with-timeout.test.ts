import { afterEach, describe, expect, it, vi } from "vitest";
import { QueueUnavailableError, withTimeout } from "./define-queue";

describe("withTimeout", () => {
  afterEach(() => vi.useRealTimers());

  it("rejects with QueueUnavailableError when the promise never settles", async () => {
    vi.useFakeTimers();
    const pending = withTimeout(new Promise<never>(() => {}), 3000, () => new QueueUnavailableError("send-email"));
    const assertion = expect(pending).rejects.toMatchObject({ name: "QueueUnavailableError", message: expect.stringContaining("send-email") });
    await vi.advanceTimersByTimeAsync(3000);
    await assertion;
    await expect(pending).rejects.toBeInstanceOf(QueueUnavailableError);
  });

  it("returns the value and leaves no pending timer when the promise wins", async () => {
    vi.useFakeTimers();
    await expect(withTimeout(Promise.resolve(42), 3000, () => new Error("late"))).resolves.toBe(42);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the timer when the promise rejects", async () => {
    vi.useFakeTimers();
    await expect(withTimeout(Promise.reject(new Error("x")), 3000, () => new Error("late"))).rejects.toThrow("x");
    expect(vi.getTimerCount()).toBe(0);
  });
});
