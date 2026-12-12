import { test, expect } from "bun:test";
import { buildCsp, buildSecurityHeaders, makeNonce } from "../lib/security/headers.ts";

test("csp has nonce, no unsafe-inline scripts, no third-party origins", () => {
  const csp = buildCsp({ nonce: "abc", dev: false });
  expect(csp).toContain("'nonce-abc'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("img-src 'self' data: blob:");
  expect(csp).toContain("media-src 'self' blob:");
  expect(csp).not.toContain("unsafe-eval");
  expect(csp).not.toContain("unsafe-inline");
  expect(csp).not.toMatch(/https?:\/\//);
});

test("security headers are complete", () => {
  const h = buildSecurityHeaders({ nonce: "n", dev: false });
  for (const k of ["Content-Security-Policy", "Strict-Transport-Security", "X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy", "Cross-Origin-Opener-Policy"]) {
    expect(h[k]).toBeTruthy();
  }
});

test("nonces are unique", () => {
  expect(makeNonce()).not.toBe(makeNonce());
});
