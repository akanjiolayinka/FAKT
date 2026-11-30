import { NextResponse, type NextRequest } from "next/server";
import { buildSecurityHeaders, makeNonce } from "./lib/security/headers.ts";

export function proxy(request: NextRequest) {
  const nonce = makeNonce();
  const headers = buildSecurityHeaders({ nonce, dev: process.env.NODE_ENV !== "production" });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", headers["Content-Security-Policy"]);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  for (const [k, v] of Object.entries(headers)) response.headers.set(k, v);
  return response;
}

export const config = {
  matcher: [{ source: "/((?!_next/static|_next/image|fonts/|favicon.ico).*)" }],
};
