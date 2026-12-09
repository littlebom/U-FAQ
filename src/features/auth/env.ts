/** The auth settings check alone, for boot (instrumentation.ts): importing it does not build the better-auth instance. */
export { readAuthEnv, validateAuthEnv, type AuthEnv } from "./_internal/auth-env";
