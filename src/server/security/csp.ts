/**
 * Content-Security-Policy (OWASP A02/A05). A fresh nonce per request is set in src/proxy.ts;
 * Next.js reads it and adds it to its own scripts. Add third-party origins here only when a
 * phase needs them (e.g. Clerk in Phase 3) and say why in a comment.
 */
export interface CspOptions {
  nonce: string;
  isDev: boolean;
  /** true when the site is served over https (adds upgrade-insecure-requests) */
  https?: boolean;
  /** Extra origins per directive, e.g. { "connect-src": ["https://clerk.example.com"] } */
  extra?: Partial<
    Record<
      "script-src" | "connect-src" | "img-src" | "frame-src" | "style-src" | "font-src",
      string[]
    >
  >;
}

export function buildCsp({ nonce, isDev, https = false, extra = {} }: CspOptions): string {
  const add = (d: keyof NonNullable<CspOptions["extra"]>) => (extra[d] ?? []).join(" ");
  const directives: string[] = [
    `default-src 'self'`,
    // 'strict-dynamic' lets Next's nonce'd bootstrap load its chunks. Dev needs eval for fast refresh.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""} ${add("script-src")}`,
    // React/Next inject style attributes; inline styles cannot run code.
    `style-src 'self' 'unsafe-inline' ${add("style-src")}`,
    `img-src 'self' data: blob: ${add("img-src")}`,
    `font-src 'self' data: ${add("font-src")}`,
    `connect-src 'self'${isDev ? " ws: wss:" : ""} ${add("connect-src")}`,
    `frame-src ${add("frame-src") || "'none'"}`,
    `frame-ancestors 'none'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    ...(https && !isDev ? ["upgrade-insecure-requests"] : []),
  ];
  return directives.map((d) => d.replace(/\s+/g, " ").trim()).join("; ");
}

/** Static headers applied to every response (next.config.ts). */
export const SECURITY_HEADERS: ReadonlyArray<{ key: string; value: string }> = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

// Restrict ClerkJS and session requests to this instance's Frontend API.
// Clerk Protect and Turnstile supply bot challenges. Clerk hosts profile images.
export function clerkOrigins(key: string): CspOptions["extra"] {
  const host = Buffer.from(key.replace(/^pk_(test|live)_/, ""), "base64")
    .toString()
    .replace(/\$$/, "");
  if (!/^[a-z0-9.-]+$/i.test(host)) return {};
  const api = "https://" + host;
  const protect = "https://*.protect.clerk.com";
  const challenge = "https://challenges.cloudflare.com";
  return {
    "script-src": [api, challenge, protect],
    "connect-src": [api, protect + ":*"],
    "img-src": ["https://img.clerk.com"],
    "frame-src": [challenge, protect],
  };
}
