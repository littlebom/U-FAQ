import { afterAll, describe, expect, it, vi } from "vitest";
import { defineQueue } from "@/shared/lib/infra/queue/define-queue";
import { runShutdownHooks } from "@/shared/lib/infra/shutdown";

afterAll(async () => {
  await runShutdownHooks(5_000);
});

describe("defineQueue with Redis", () => {
  it("queues the job and a worker processes it", async () => {
    const queue = defineQueue<{ n: number }>({ name: `test-redis-${Date.now()}` });
    const seen: number[] = [];
    const inlineRun = vi.fn();

    queue.startWorker({
      shutdownName: "test-redis-worker",
      options: { concurrency: 1 },
      process: async (job) => { seen.push(job.data.n); },
    });
    const outcome = await queue.enqueue({ n: 42 }, { jobName: "t", inline: { run: inlineRun, onError: vi.fn() } });

    expect(outcome.status).toBe("queued");
    await vi.waitFor(() => expect(seen).toEqual([42]), { timeout: 10_000, interval: 100 });
    expect(inlineRun).not.toHaveBeenCalled();
  });

  it("retries a failing job up to its attempts", async () => {
    const queue = defineQueue<{ n: number }>({
      name: `test-redis-retry-${Date.now()}`,
      defaultJobOptions: { attempts: 3, backoff: { type: "fixed", delay: 50 } },
    });
    let calls = 0;

    queue.startWorker({
      shutdownName: "test-redis-retry-worker",
      options: { concurrency: 1 },
      process: async () => {
        calls += 1;
        if (calls < 3) throw new Error("not yet");
      },
    });
    await queue.enqueue({ n: 1 }, { jobName: "t", inline: { run: vi.fn(), onError: vi.fn() } });

    await vi.waitFor(() => expect(calls).toBe(3), { timeout: 10_000, interval: 100 });
  });
});
