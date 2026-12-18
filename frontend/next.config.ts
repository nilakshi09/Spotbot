import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

const backendUrl = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  // Auth calls go through this site's own domain, so the refresh-token cookie
  // is first-party. Browsers that block third-party cookies would otherwise
  // drop it and log the user out on every page reload.
  async rewrites() {
    return [
      { source: "/api/auth/:path*", destination: `${backendUrl}/api/auth/:path*` },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  org: "spotbot",
  project: "spotbot-frontend",

  silent: true,
  widenClientFileUpload: true,
});
