/** For state-changing requests: reject cross-site browser requests and mismatched Origins. */
export function sameOrigin(headers: Headers): boolean {
  const fetchSite = headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite === "cross-site") return false;
  const origin = headers.get("origin");
  if (!origin) return true; // non-browser clients send none
  const host = (headers.get("x-forwarded-host")?.split(",")[0] ?? headers.get("host") ?? "").trim().toLowerCase();
  if (!host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host;
  } catch {
    return false;
  }
}
