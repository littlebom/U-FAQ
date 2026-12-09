import { checkHealth } from "@/shared/lib/infra/health";
import { fail, ok } from "@/shared/lib/utils/api-response";

export const dynamic = "force-dynamic";

/** GET /api/v1/health — 200 when PostgreSQL and Redis both answer, 503 otherwise. For Docker and uptime checks. */
export async function GET() {
  const health = await checkHealth();
  if (health.db === "up" && health.redis === "up") return ok(health);
  return fail("UNHEALTHY", "A dependency is not answering", 503, health);
}
