import { describe, expect, it, vi } from "vitest";
import { defineQueue } from "./define-queue";

describe("defineQueue without Redis (unit-test mode)", () => {
  it("runs the job in process and reports it as inline", async () => {
    const queue = defineQueue<{ n: number }>({ name: "test-inline-run" });
    const run = vi.fn().mockResolvedValue(undefined);

    const outcome = await queue.enqueue({ n: 1 }, { jobName: "t", inline: { run, onError: vi.fn() } });

    expect(outcome.status).toBe("inline");
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce());
  });

  it("hands a thrown error to onError instead of rejecting enqueue", async () => {
    const queue = defineQueue<{ n: number }>({ name: "test-inline-error" });
    const boom = new Error("boom");
    const onError = vi.fn();

    await queue.enqueue({ n: 1 }, { jobName: "t", inline: { run: () => Promise.reject(boom), onError } });

    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(boom));
  });

  it("answers busy for a second job with the same key while the first is running", async () => {
    const queue = defineQueue<{ n: number }>({ name: "test-inline-dedupe" });
    let release!: () => void;
    const first = new Promise<void>((resolve) => { release = resolve; });
    const spec = (run: () => Promise<unknown>) => ({ jobName: "t", inline: { key: "same", dedupe: true, run, onError: vi.fn() } });

    expect((await queue.enqueue({ n: 1 }, spec(() => first))).status).toBe("inline");
    expect((await queue.enqueue({ n: 2 }, spec(() => Promise.resolve()))).status).toBe("busy");

    release();
    await vi.waitFor(() => expect(queue.isRunningInline("same")).toBe(false));
  });

  it("does not start a worker", () => {
    const queue = defineQueue<{ n: number }>({ name: "test-inline-worker" });
    const process = vi.fn();
    expect(() => queue.startWorker({ shutdownName: "test-worker", options: { concurrency: 1 }, process })).not.toThrow();
    expect(process).not.toHaveBeenCalled();
  });
});
