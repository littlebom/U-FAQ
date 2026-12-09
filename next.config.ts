import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The E2E server (port 3011) builds into its own folder, so it can run beside a dev server on the same checkout.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // jsdom (inside isomorphic-dompurify) must be loaded by Node itself, not bundled.
  serverExternalPackages: ["isomorphic-dompurify", "jsdom"],
  // forbidden() from next/navigation: a signed-in non-staff visitor of /admin gets HTTP 403 (requireStaffPage).
  experimental: { authInterrupts: true },
};

export default nextConfig;
