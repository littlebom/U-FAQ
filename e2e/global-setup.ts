import { execFileSync, execSync, spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { E2E_ENV } from "../playwright.config";
import { clearChatLimits, clearQuestionLimits } from "./questions-helpers";
import { E2E_ADMIN, E2E_STAFF, E2E_SUPERVISOR } from "./staff";

const STOP_TIMEOUT_MS = 10_000;

/** True once the worker process has exited (normally or by a signal). */
function hasExited(worker: ChildProcess): boolean {
  return worker.exitCode !== null || worker.signalCode !== null;
}

/** Send a signal to the worker's whole process group (tsx and the node process it starts). */
function signalGroup(worker: ChildProcess, signal: NodeJS.Signals): void {
  try {
    process.kill(-worker.pid!, signal);
  } catch {
    // The group is already gone.
  }
}

/** Stop the worker: SIGINT for a clean shutdown, then SIGKILL if it has not exited within STOP_TIMEOUT_MS. */
async function stopWorker(worker: ChildProcess): Promise<void> {
  if (hasExited(worker) || worker.pid === undefined) return;
  const exited = new Promise<void>((resolve) => worker.once("exit", () => resolve()));
  signalGroup(worker, "SIGINT");
  let timer: NodeJS.Timeout | undefined;
  const timedOut = await Promise.race([
    exited.then(() => false),
    new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(true), STOP_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);
  if (timedOut) {
    signalGroup(worker, "SIGKILL");
    await exited;
  }
}

/**
 * Routes the specs open. `next dev` compiles a route on its first request, which on a cold `.next-e2e` can outlast an
 * expect timeout, so each is requested once before the tests start. A 404, 302 or 401 still compiles the route.
 */
const WARM_UP_PATHS = [
  "/th/login",
  "/en/login",
  "/th",
  "/th/c/warmup",
  "/th/a/warmup",
  "/th/search?q=warm",
  "/th/privacy",
  "/th/account",
  "/th/account/questions",
  "/admin",
  "/admin/articles",
  "/admin/categories",
  "/admin/users",
  "/admin/settings",
  "/admin/questions",
  "/admin/questions/00000000-0000-0000-0000-000000000000",
  "/api/auth/get-session",
  "/th/ask",
  "/th/questions/warmup",
  "/api/v1/public/questions/suggest?q=warm",
  "/th/chat",
  "/th/chat/00000000-0000-0000-0000-000000000000",
  "/api/v1/public/chat/status",
  "/api/v1/public/chat/messages",
  "/api/v1/account/chat/conversations",
  "/admin/chat",
  "/admin/chat/00000000-0000-0000-0000-000000000000",
  "/admin/articles/new?fromChat=00000000-0000-0000-0000-000000000000",
  "/api/v1/admin/chat/conversations",
  "/api/v1/admin/chat/unanswered",
  "/api/v1/admin/chat/conversations/00000000-0000-0000-0000-000000000000",
];

/** Request each route once, one at a time; the answer and any error are ignored. Playwright starts webServer before globalSetup. */
async function warmUpRoutes(baseUrl: string): Promise<void> {
  for (const route of WARM_UP_PATHS) {
    try {
      const res = await fetch(new URL(route, baseUrl), { redirect: "manual", signal: AbortSignal.timeout(120_000) });
      await res.arrayBuffer();
    } catch {
      // Only the compile matters.
    }
  }
}

/**
 * Before the run: apply migrations to the throwaway database, create the staff account, warm up the routes, then start
 * the worker (it sends the sign-in emails) and wait for "worker ready". The returned function stops the worker after the run. If the worker does not become ready,
 * it is stopped before the error is rethrown, so it cannot keep consuming jobs on Redis db 14.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const env = { ...process.env, ...E2E_ENV };
  execSync("npx prisma migrate deploy", { env, stdio: "inherit" });
  // The same command as `npm run worker`, without npm in between, in its own process group so the whole tree can be signalled.
  const tsx = path.join(process.cwd(), "node_modules", ".bin", "tsx");
  // The accounts of the run (e2e/staff.ts). The script creates an ADMIN or resets its password, so reruns are fine.
  // The second account is the run's STAFF member: created the same way (the script is the only way to set a password)
  // and lowered to STAFF by the test that needs it (lowerStaffAccount in e2e/staff.ts). The third is the run's
  // SUPERVISOR, made one by makeSupervisor in the specs that need it.
  for (const account of [E2E_ADMIN, E2E_STAFF, E2E_SUPERVISOR]) {
    execFileSync(tsx, ["--conditions=react-server", "scripts/admin-create.ts", "--email", account.email, "--name", account.name], {
      env: { ...env, ADMIN_PASSWORD: account.password },
      stdio: "inherit",
    });
  }

  await clearQuestionLimits(E2E_ENV.REDIS_URL);
  await clearChatLimits(E2E_ENV.REDIS_URL);
  await warmUpRoutes(E2E_ENV.APP_URL);

  const worker = spawn(tsx, ["--conditions=react-server", "worker.ts"], {
    env,
    stdio: ["ignore", "pipe", "inherit"],
    detached: true,
  });

  let onData: ((chunk: Buffer) => void) | undefined;
  let onExit: ((code: number | null) => void) | undefined;
  let timer: NodeJS.Timeout | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("the worker did not report ready within 60s")), 60_000);
      onData = (chunk: Buffer) => {
        if (chunk.toString().includes("worker ready")) resolve();
      };
      onExit = (code: number | null) => reject(new Error(`the worker exited early with code ${code}`));
      worker.stdout!.on("data", onData);
      worker.once("exit", onExit);
      worker.once("error", reject);
    });
  } catch (error) {
    await stopWorker(worker);
    throw error;
  } finally {
    clearTimeout(timer);
    if (onData) worker.stdout!.off("data", onData);
    if (onExit) worker.off("exit", onExit);
  }
  // Keep draining stdout so the worker never blocks on a full pipe.
  worker.stdout!.resume();

  return () => stopWorker(worker);
}
