import { isIP } from "node:net";
import { z } from "zod";

export interface EntraConfig {
  tenantId: string;
  clientId: string;
  clientSecret: string;
}

export interface AuthEnv {
  secret: string;
  appUrl: string;
  /** null = the Microsoft 365 button is off */
  entra: EntraConfig | null;
  /** better-auth `advanced.ipAddress`: where the rate limiter reads the client IP (README "Production: client IP and rate limits") */
  ipAddress: ClientIpConfig;
}

export interface ClientIpConfig {
  /** exactly one header, lower-case: the one the reverse proxy sets · default `x-forwarded-for` */
  ipAddressHeaders: [string];
  /** IPs / CIDR ranges of our own proxies; set = walk the forwarded chain from the right, skipping these */
  trustedProxies?: string[];
}

const optional = z
  .string()
  .optional()
  .transform((value) => (value && value.trim() ? value.trim() : undefined));

const schema = z.object({
  BETTER_AUTH_SECRET: z.string().min(32, "must be at least 32 characters"),
  APP_URL: z.url(),
  ENTRA_TENANT_ID: optional,
  ENTRA_CLIENT_ID: optional,
  ENTRA_CLIENT_SECRET: optional,
  CLIENT_IP_HEADER: optional,
  TRUSTED_PROXIES: optional,
});

/** An HTTP header name (RFC 9110 token). */
const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9a-z]+$/i;

/** An IPv4/IPv6 address, optionally with a /prefix inside the address family. */
function isIpOrCidr(value: string): boolean {
  const slash = value.lastIndexOf("/");
  const family = isIP(slash === -1 ? value : value.slice(0, slash));
  if (family === 0) return false;
  if (slash === -1) return true;
  const prefix = value.slice(slash + 1);
  return /^\d{1,3}$/.test(prefix) && Number(prefix) <= (family === 4 ? 32 : 128);
}

/**
 * The client IP the rate limiter keys on. better-auth 1.7.14 reads it only from request headers (Next keeps a header the
 * client sent), so the header must be one our reverse proxy overwrites, or a chain our listed proxies append to.
 */
function readClientIp(header: string | undefined, proxies: string | undefined): ClientIpConfig {
  if (header !== undefined && !HEADER_NAME.test(header)) {
    throw new Error(`Invalid auth environment: CLIENT_IP_HEADER must be one header name, such as x-real-ip`);
  }
  const config: ClientIpConfig = { ipAddressHeaders: [(header ?? "x-forwarded-for").toLowerCase()] };
  if (proxies !== undefined) {
    const entries = proxies.split(",").map((entry) => entry.trim());
    const invalid = entries.filter((entry) => !isIpOrCidr(entry));
    if (invalid.length > 0) {
      throw new Error(
        `Invalid auth environment: TRUSTED_PROXIES must be a comma-separated list of IP addresses or CIDR ranges (bad: ${invalid
          .map((entry) => `"${entry}"`)
          .join(", ")})`,
      );
    }
    config.trustedProxies = entries;
  }
  return config;
}

/**
 * Microsoft emails are trusted as verified and link to pre-created staff rows (decision 3), so the tenant must be one
 * fixed organisation: a GUID, never Entra's multi-tenant aliases.
 */
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MULTI_TENANT = new Set(["common", "organizations", "consumers"]);

/** Auth settings from the environment. Throws one error naming every problem. */
export function readAuthEnv(env: Record<string, string | undefined>): AuthEnv {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid auth environment: ${problems.join("; ")}`);
  }
  const { BETTER_AUTH_SECRET, APP_URL, ENTRA_TENANT_ID, ENTRA_CLIENT_ID, ENTRA_CLIENT_SECRET, CLIENT_IP_HEADER, TRUSTED_PROXIES } =
    parsed.data;
  const entraValues = [ENTRA_TENANT_ID, ENTRA_CLIENT_ID, ENTRA_CLIENT_SECRET];
  const setCount = entraValues.filter(Boolean).length;
  if (setCount > 0 && setCount < 3) {
    throw new Error("Invalid auth environment: ENTRA_TENANT_ID, ENTRA_CLIENT_ID and ENTRA_CLIENT_SECRET must be set together");
  }
  if (ENTRA_TENANT_ID && MULTI_TENANT.has(ENTRA_TENANT_ID.toLowerCase())) {
    throw new Error(
      `Invalid auth environment: ENTRA_TENANT_ID must be Chula's tenant GUID, not "${ENTRA_TENANT_ID}": ` +
        "a multi-tenant value would let any Microsoft account sign in and link to staff accounts",
    );
  }
  if (ENTRA_TENANT_ID && !GUID.test(ENTRA_TENANT_ID)) {
    throw new Error("Invalid auth environment: ENTRA_TENANT_ID must be a tenant GUID (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)");
  }
  return {
    secret: BETTER_AUTH_SECRET,
    appUrl: APP_URL,
    entra: setCount === 3 ? { tenantId: ENTRA_TENANT_ID!, clientId: ENTRA_CLIENT_ID!, clientSecret: ENTRA_CLIENT_SECRET! } : null,
    ipAddress: readClientIp(CLIENT_IP_HEADER, TRUSTED_PROXIES),
  };
}

/**
 * The two BETTER_AUTH_SECRET values that are in this repository: the one in .env.example and the placeholder the
 * Dockerfile sets for `next build`. Anyone can read them, so sessions signed with them can be forged.
 * (auth-env.test.ts reads both files and fails when one of them changes.)
 */
const PUBLISHED_SECRETS: ReadonlySet<string> = new Set([
  "dev-only-secret-change-me-0123456789abcdef",
  "build-only-placeholder-not-used-at-runtime",
]);

/** True for a published secret, also when it arrives padded with spaces, wrapped in matching quotes or ending in \r / \n. */
export function isPublishedSecret(secret: string): boolean {
  const normalized = secret.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  return PUBLISHED_SECRETS.has(normalized);
}

/**
 * Boot-time check (instrumentation.ts and worker.ts): fail fast instead of at the first sign-in. In production it also
 * refuses a secret that is published in this repository.
 */
export function validateAuthEnv(env: Record<string, string | undefined> = process.env): void {
  const { secret } = readAuthEnv(env);
  if (env.NODE_ENV === "production" && isPublishedSecret(secret)) {
    throw new Error(
      "Invalid auth environment: BETTER_AUTH_SECRET is a value published in this repository (.env.example or the Dockerfile). " +
        "Generate a new one: openssl rand -base64 32",
    );
  }
}
