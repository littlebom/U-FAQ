import "server-only";
import { readAuthEnv } from "./_internal/auth-env";
import { clientIpOf } from "./_internal/client-ip";

/** The client IP for rate limits outside better-auth. A small public module: importing it does not build the better-auth instance. */
export function requestClientIp(headers: Pick<Headers, "get">): string | null {
  return clientIpOf(headers, readAuthEnv(process.env).ipAddress);
}
