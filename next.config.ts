import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The E2E server (port 3011) builds into its own folder, so it can run beside a dev server on the same checkout.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // jsdom (inside isomorphic-dompurify) must be loaded by Node itself, not bundled.
  serverExternalPackages: ["isomorphic-dompurify", "jsdom"],
  experimental: {
    // forbidden() from next/navigation: a signed-in non-staff visitor of /admin gets HTTP 403 (requireStaffPage).
    authInterrupts: true,
    // The ask form uploads up to three 5 MB files (spec 2 §9). The proxy only matches "/", but a body that passes
    // through it is cut at 10 MB by default, silently: keep the limit above what the upload route accepts.
    proxyClientMaxBodySize: "20mb",
  },
  async headers() {
    return [
      {
        // A question's own link is a secret: it must never travel to another site in a Referer header (spec 2 §6).
        source: "/:locale(th|en)/questions/:ref*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
};

export default nextConfig;
