"use client";

import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields, magicLinkClient } from "better-auth/client/plugins";
import type { auth } from "./_internal/auth";

/** The browser's better-auth client (same origin, /api/auth). The `auth` import is type-only: no server code reaches the bundle. */
export const authClient = createAuthClient({
  plugins: [inferAdditionalFields<typeof auth>(), magicLinkClient()],
});
