import { execSync, spawn } from "node:child_process";
import { E2E_ENV } from "../playwright.config";

/**
 * Before the run: apply migrations to the throwaway database, then start the worker (it sends the sign-in emails) and
 * wait for "worker ready". The returned function stops the worker after the run.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const env = { ...process.env, ...E2E_ENV };
  execSync("npx prisma migrate deploy", { env, stdio: "inherit" });

  const worker = spawn("npm", ["run", "worker"], { env, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the worker did not report ready within 60s")), 60_000);
    worker.stdout.on("data", (chunk: Buffer) => {
      if (chunk.toString().includes("worker ready")) {
        clearTimeout(timer);
        resolve();
      }
    });
    worker.on("exit", (code) => reject(new Error(`the worker exited early with code ${code}`)));
  });

  return async () => {
    worker.kill("SIGINT");
    await new Promise((resolve) => worker.once("exit", resolve));
  };
}
