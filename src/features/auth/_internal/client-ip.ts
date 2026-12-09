import { getIPFromHeader } from "@better-auth/core/utils/ip";
import type { ClientIpConfig } from "./auth-env";

/**
 * The client IP of a request, read exactly as better-auth's rate limiter reads it (CLIENT_IP_HEADER, TRUSTED_PROXIES),
 * so our own limits key on the same address. Outside production a request without one counts as 127.0.0.1, as in
 * better-auth; in production it is null (no trustworthy address: README "Production: client IP and rate limits").
 */
export function clientIpOf(
  headers: Pick<Headers, "get">,
  config: ClientIpConfig,
  production = process.env.NODE_ENV === "production",
): string | null {
  for (const name of config.ipAddressHeaders) {
    const value = headers.get(name);
    if (!value) continue;
    const ip = getIPFromHeader(value, config.trustedProxies ? { trustedProxies: config.trustedProxies } : {});
    if (ip) return ip;
  }
  return production ? null : "127.0.0.1";
}
