import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./src/server/security/csp";

const nextConfig: NextConfig = {
  // Webhook URLs, directory searches and Server Action arguments can contain private data.
  logging: {
    incomingRequests: {
      ignore: [/^\/api\/v1\/(webhooks|forms)\//, /^\/(contacts|companies|leads|deals)\b/],
    },
    serverFunctions: false,
  },
  poweredByHeader: false,
  reactStrictMode: true,
  // Static security headers for every response. The CSP (with a per-request nonce) is set in src/proxy.ts.
  async headers() {
    return [{ source: "/(.*)", headers: [...SECURITY_HEADERS] }];
  },
};

export default nextConfig;
