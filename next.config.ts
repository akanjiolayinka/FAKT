import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";
import { fileURLToPath } from "node:url";

const STATIC_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "Referrer-Policy", value: "no-referrer" },
];

// Security defaults to production strictness. Only `next dev` relaxes the CSP, because React's dev tools need it.
export default function config(phase: string): NextConfig {
  return {
    poweredByHeader: false,
    reactStrictMode: true,
    turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
    env: { FAKT_DEV: phase === PHASE_DEVELOPMENT_SERVER ? "1" : "0" },
    async headers() {
      return [
        { source: "/_next/static/:path*", headers: STATIC_HEADERS },
        { source: "/fonts/:path*", headers: STATIC_HEADERS },
        { source: "/images/:path*", headers: STATIC_HEADERS },
      ];
    },
  };
}
