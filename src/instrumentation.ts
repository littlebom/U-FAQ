export async function register() {
  // Server boot on the Node.js runtime only: not the edge runtime, and not `next build` (which has no real env).
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { validateEnv } = await import("@/shared/lib/env");
  validateEnv();
  const { validateAuthEnv } = await import("@/features/auth/server");
  validateAuthEnv();
}
