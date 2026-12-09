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
});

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
  const { BETTER_AUTH_SECRET, APP_URL, ENTRA_TENANT_ID, ENTRA_CLIENT_ID, ENTRA_CLIENT_SECRET } = parsed.data;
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
  };
}

/** Boot-time check (instrumentation.ts): fail fast instead of at the first sign-in. */
export function validateAuthEnv(env: Record<string, string | undefined> = process.env): void {
  readAuthEnv(env);
}
