import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";
import { fileURLToPath } from "node:url";

/**
 * Paths the proxy skips (see `proxy.ts` matcher) still get the full set of security headers.
 * They never serve a page, so their CSP allows nothing at all. Keep the shared values in step with
 * `lib/security/headers.ts`; `tests/sec-web.test.ts` checks that they match.
 */
export const STATIC_HEADERS = [
  { key: "Content-Security-Policy", value: "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-Frame-Options", value: "DENY" },
];

/** Exactly the paths excluded from the proxy, so the two header sources never overlap. */
export const STATIC_SOURCES = ["/_next/static/:path*", "/_next/image", "/fonts/:path*", "/favicon.ico"];

// Security defaults to production strictness. Only `next dev` relaxes the CSP, because React's dev tools need it.
export default function config(phase: string): NextConfig {
  return {
    poweredByHeader: false,
    reactStrictMode: true,
    turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
    env: { FAKT_DEV: phase === PHASE_DEVELOPMENT_SERVER ? "1" : "0" },
    async headers() {
      return STATIC_SOURCES.map((source) => ({ source, headers: STATIC_HEADERS }));
    },
  };
}
