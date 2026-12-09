/**
 * The one BullMQ boilerplate of the app: every queue module declares its queue here and keeps only its job type, its
 * process function and its options.
 *
 * What a handle does:
 * - `queue()` builds the `Queue` lazily (`connection: bullConnection`, the module's `defaultJobOptions`), `null` without Redis
 * - `enqueue()` adds one job: optional skip-if-busy by jobId, an optional `prepare` step between the busy check and the add,
 *   and a timeout so a down Redis fails fast with `QueueUnavailableError`
 * - `startWorker()` builds the `Worker` once, registers the shutdown hook under the module's own name, and attaches the
 *   module's `failed` / `completed` handlers as they are — log lines and side effects stay in the queue module
 *
 * Workers run only in the separate `worker.ts` process (`npm run worker`), which catches SIGTERM/SIGINT and runs the shutdown
 * hooks. The web app only enqueues.
 *
 * **In-process mode (no Redis client) is for unit tests and scripts only.** `vitest.setup.ts` sets `REDIS_URL=""`, so unit
 * tests take this path by default; the db run uses a real Redis. Each queue says what its in-process mode does (`inline` of
 * `enqueue`, or `runInline` directly): run fire-and-forget, refuse a second run of the same key while the first runs, or
 * refuse the job (`unavailable`).
 *
 * The in-process running set lives on `globalThis` when the queue names a key (Turbopack compiles one module instance per
 * route entry), otherwise in this module instance.
 *
 * Must not import `@/features/*` (shared never depends on features).
 */
import { Queue, Worker, type ConnectionOptions, type DefaultJobOptions, type Job, type JobsOptions, type WorkerOptions } from "bullmq";
import { bullConnection, redis } from "@/shared/lib/infra/redis";
import { logger } from "@/shared/lib/infra/logger";
import { registerShutdownHook } from "@/shared/lib/infra/shutdown";

/** a log line as the queue module wrote it: message + context (context omitted = no second argument) */
export type QueueLogLine = readonly [message: string, context?: Record<string, unknown>];
export type WorkerTuning = Pick<WorkerOptions, "concurrency" | "lockDuration" | "lockRenewTime" | "maxStalledCount" | "limiter">;

export interface QueueDef {
  /** the BullMQ queue name — the Redis key namespace (`bull:<name>:*`); never change it for a queue in use */
  name: string;
  /** omitted → `new Queue(name, { connection })` with no `defaultJobOptions` key */
  defaultJobOptions?: DefaultJobOptions;
  /** `globalThis` property that holds the in-process running set · omitted → a set in this module instance */
  inlineGlobalKey?: string;
  /** how long `enqueue` waits for Redis to accept a job before it throws `QueueUnavailableError` · default 3000 ms */
  enqueueTimeoutMs?: number;
}

const DEFAULT_ENQUEUE_TIMEOUT_MS = 3000;

/** Redis did not accept the job in time. Carries the queue name only — never job data. */
export class QueueUnavailableError extends Error {
  constructor(queueName: string) {
    super(`Queue "${queueName}" is unavailable (Redis did not respond in time)`);
    this.name = "QueueUnavailableError";
  }
}

/** Race `promise` against a timer; the timer is always cleared once either side settles. */
export function withTimeout<R>(promise: Promise<R>, ms: number, onTimeout: () => Error): Promise<R> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(onTimeout()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export interface WorkerDef<T> {
  /** the key under `registerShutdownHook` (worker.ts runs every hook on SIGTERM / SIGINT) */
  shutdownName: string;
  options: WorkerTuning;
  process: (job: Job<T>) => Promise<unknown>;
  /** started once, right before the Worker is built; every job waits for it */
  setup?: () => Promise<unknown>;
  /** attached as `worker.on("failed", …)` — BullMQ fires it on every failed attempt */
  onFailed?: (job: Job<T> | undefined, err: Error) => unknown;
  onCompleted?: (job: Job<T>) => unknown;
  /** optional gate checked after the Redis check: return false to leave this worker off */
  enabled?: () => boolean;
  logs?: { noRedis?: QueueLogLine; disabled?: QueueLogLine; started?: QueueLogLine };
}

export interface InlineRun {
  /** running-set key · omitted = untracked (never refused) */
  key?: string;
  /** a second enqueue while `key` runs in this process → `{ status: "busy" }` */
  dedupe?: boolean;
  run: () => Promise<unknown>;
  /** the job threw — log / mark the row; the running key is released after this settles */
  onError: (err: unknown) => unknown;
}

export interface EnqueueSpec {
  jobName: string;
  jobId?: string;
  /** Redis: a job with this id that is active / waiting / delayed → busy; a finished one still holding the id is removed first */
  skipIfBusy?: boolean;
  /** merged after `jobId` into the third argument of `queue.add` */
  jobOptions?: JobsOptions;
  /** after the busy check, before the add (Redis) or the in-process run */
  prepare?: () => Promise<unknown>;
  inline: InlineRun | { unavailable: () => Error };
}

/** "queued" carries what `queue.add` returned (callers that need the id read `job.id!` as before) */
export type EnqueueOutcome<T> = { status: "queued"; job: Job<T> } | { status: "busy" } | { status: "inline" };

export interface QueueHandle<T> {
  readonly name: string;
  queue(): Queue<T> | null;
  enqueue(data: T, spec: EnqueueSpec): Promise<EnqueueOutcome<T>>;
  /** skip-if-busy by jobId: "busy" when active / waiting / delayed · a finished job still holding the id is removed → "free" */
  claimJobId(q: Queue<T>, jobId: string): Promise<"busy" | "free">;
  isRunningInline(match: string | ((key: string) => boolean)): boolean;
  /** in-process mode (tests and scripts only): fire-and-forget, `key` held in the running set until the job settles */
  runInline(spec: Omit<InlineRun, "dedupe">): void;
  startWorker(def: WorkerDef<T>): void;
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const log = (level: "info" | "error", line: QueueLogLine | undefined) => {
  if (!line) return;
  if (line[1] === undefined) logger[level](line[0]);
  else logger[level](line[0], line[1]);
};

export function defineQueue<T>(def: QueueDef): QueueHandle<T> {
  let queue: Queue<T> | null = null;
  let worker: Worker<T> | null = null;
  const localRunning = new Set<string>();
  const running = (): Set<string> => {
    if (!def.inlineGlobalKey) return localRunning;
    const g = globalThis as unknown as Record<string, Set<string> | undefined>;
    return (g[def.inlineGlobalKey] ??= new Set());
  };

  const getQueue = (): Queue<T> | null => {
    if (!redis) return null;
    const connection = bullConnection as ConnectionOptions;
    return (queue ??= new Queue<T>(def.name, def.defaultJobOptions ? { connection, defaultJobOptions: def.defaultJobOptions } : { connection }));
  };

  const runInline = ({ key, run, onError }: Omit<InlineRun, "dedupe">): void => {
    if (key !== undefined) running().add(key);
    void run()
      .catch(onError)
      .finally(() => { if (key !== undefined) running().delete(key); });
  };

  const claimJobId = async (q: Queue<T>, jobId: string): Promise<"busy" | "free"> => {
    const existing = await q.getJob(jobId);
    if (!existing) return "free";
    const state = await existing.getState();
    if (state === "active" || state === "waiting" || state === "delayed") return "busy";
    await existing.remove();
    return "free";
  };

  return {
    name: def.name,
    queue: getQueue,
    claimJobId,
    runInline,
    isRunningInline: (match) => (typeof match === "string" ? running().has(match) : [...running()].some(match)),

    async enqueue(data, spec) {
      const q = getQueue();
      if (!q) {
        if ("unavailable" in spec.inline) throw spec.inline.unavailable();
        const inline = spec.inline;
        if (inline.dedupe && inline.key !== undefined && running().has(inline.key)) return { status: "busy" };
        if (spec.prepare) await spec.prepare();
        runInline(inline);
        return { status: "inline" };
      }
      if (spec.skipIfBusy && spec.jobId !== undefined && (await claimJobId(q, spec.jobId)) === "busy") return { status: "busy" };
      if (spec.prepare) await spec.prepare();
      const opts = spec.jobId !== undefined || spec.jobOptions ? { ...(spec.jobId !== undefined ? { jobId: spec.jobId } : {}), ...spec.jobOptions } : undefined;
      // BullMQ's generic name type is keyed on the data type; every module passes plain strings
      const add = q.add.bind(q) as unknown as (name: string, data: T, opts?: JobsOptions) => Promise<Job<T>>;
      // ioredis retries forever (maxRetriesPerRequest: null), so a down Redis would leave `add` pending: fail fast instead
      const adding = opts ? add(spec.jobName, data, opts) : add(spec.jobName, data);
      const job = await withTimeout(adding, def.enqueueTimeoutMs ?? DEFAULT_ENQUEUE_TIMEOUT_MS, () => new QueueUnavailableError(def.name));
      return { status: "queued", job };
    },

    startWorker(w) {
      if (worker) return;
      if (!redis) { log("info", w.logs?.noRedis); return; }
      if (w.enabled && !w.enabled()) { log("info", w.logs?.disabled); return; }
      const ready = w.setup?.();
      const processor = ready ? async (job: Job<T>) => { await ready; return w.process(job); } : (job: Job<T>) => w.process(job);
      const built = new Worker<T>(def.name, processor, { connection: bullConnection as ConnectionOptions, ...w.options });
      worker = built;
      registerShutdownHook(w.shutdownName, () => built.close());
      if (w.onFailed) built.on("failed", w.onFailed);
      if (w.onCompleted) built.on("completed", w.onCompleted);
      log("info", w.logs?.started);
    },
  };
}

export interface ScheduleDef {
  name: string;
  everyMs: number;
  /** the repeat job's id — one tick per interval across replicas */
  tickJobId: string;
  /** removeOnComplete / removeOnFail of the tick job */
  keep: number;
  shutdownName: string;
  /** logger component of the three lines below */
  component: string;
  /** "<label> failed" (a tick threw) · "<label> scheduling failed" (the repeat job could not be added) */
  label: string;
  /** called with no argument (the job is never passed); its value is the job's return value */
  run: () => Promise<unknown>;
}

/**
 * A repeatable tick (a periodic cleanup, for example). With Redis: a repeat job + a concurrency-1 worker, so one
 * replica runs each tick. Without Redis (tests and scripts only): `setInterval(...).unref()`.
 */
export function defineSchedule(def: ScheduleDef): { start(): void } {
  let worker: Worker | null = null;
  let timer: NodeJS.Timeout | null = null;
  const failed = (err: string) => logger.error(`${def.label} failed`, { component: def.component, err });
  return {
    start() {
      if (worker || timer) return;
      if (!redis) {
        timer = setInterval(() => void def.run().catch((e: unknown) => failed(errMsg(e))), def.everyMs);
        timer.unref?.();
        return;
      }
      const connection = bullConnection as ConnectionOptions;
      const queue = new Queue(def.name, { connection });
      void queue
        .add("tick", {}, { repeat: { every: def.everyMs }, jobId: def.tickJobId, removeOnComplete: def.keep, removeOnFail: def.keep })
        .catch((e: unknown) => logger.error(`${def.label} scheduling failed`, { component: def.component, err: errMsg(e) }));
      const built = new Worker(def.name, () => def.run(), { connection, concurrency: 1 });
      worker = built;
      registerShutdownHook(def.shutdownName, () => built.close());
      built.on("failed", (_job, err) => failed(err.message));
    },
  };
}
