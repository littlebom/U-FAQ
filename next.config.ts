import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The E2E server (port 3011) builds into its own folder, so it can run beside a dev server on the same checkout.
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
