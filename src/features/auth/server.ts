import "server-only";

/** The server-only face of the auth feature. Other code imports auth from here, never from _internal. */
export { auth, isMicrosoftEnabled, type AuthSession } from "./_internal/auth";
export { readAuthEnv, validateAuthEnv, type AuthEnv } from "./_internal/auth-env";
export { wouldRemoveLastAdmin, type Role } from "./_internal/policies";
export { startMagicLinkWorker } from "./_internal/magic-link-queue";
