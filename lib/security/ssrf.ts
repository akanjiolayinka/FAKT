import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import http from "node:http";
import https from "node:https";

export class UnsafeUrlError extends Error {}

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, p) => acc * 256 + Number(p), 0);
}

function inV4(ip: string, base: string, bits: number): boolean {
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return ((ipv4ToInt(ip) & mask) >>> 0) === ((ipv4ToInt(base) & mask) >>> 0);
}

const BLOCKED_V4: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

/** True if the address is private, loopback, link-local, metadata, multicast or otherwise not public. */
export function isBlockedIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return BLOCKED_V4.some(([base, bits]) => inV4(ip, base, bits));
  if (version === 6) {
    const a = ip.toLowerCase();
    if (a === "::" || a === "::1") return true;
    const mapped = a.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isBlockedIp(mapped[1]);
    const mappedHex = a.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      return isBlockedIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    if (/^fe[89ab]/.test(a)) return true; // link-local fe80::/10
    if (/^f[cd]/.test(a)) return true; // unique local fc00::/7
    if (a.startsWith("ff")) return true; // multicast
    if (a.startsWith("64:ff9b:") || a.startsWith("2001:db8")) return true; // NAT64, documentation
    return false;
  }
  return true; // not an IP: treat as blocked
}

/** Parses and checks the URL text itself, before any DNS lookup. */
export function parsePublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("That link does not look right.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError("Only web links that start with http or https can be checked.");
  }
  if (url.username || url.password) throw new UnsafeUrlError("Links that contain a login cannot be checked.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "" || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new UnsafeUrlError("That link points to a private address, so it cannot be checked.");
  }
  if (isIP(host) && isBlockedIp(host)) {
    throw new UnsafeUrlError("That link points to a private address, so it cannot be checked.");
  }
  return url;
}

/** Resolves the host and returns one public address to pin the connection to. */
export async function resolvePublicAddress(url: URL): Promise<{ address: string; family: 4 | 6 }> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return { address: host, family: isIP(host) as 4 | 6 };
  let records: { address: string; family: number }[];
  try {
    records = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new UnsafeUrlError("We could not find that website.");
  }
  if (records.length === 0 || records.some((r) => isBlockedIp(r.address))) {
    throw new UnsafeUrlError("That link points to a private address, so it cannot be checked.");
  }
  return { address: records[0].address, family: records[0].family as 4 | 6 };
}

export type SafeFetchOptions = { maxBytes?: number; timeoutMs?: number; maxRedirects?: number };
export type SafeFetchResult = { url: string; status: number; contentType: string; body: string };

function requestOnce(url: URL, pin: { address: string; family: 4 | 6 }, opts: Required<SafeFetchOptions>) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      url,
      {
        method: "GET",
        timeout: opts.timeoutMs,
        headers: { "user-agent": "FAKT/0.1 (+claim verification)", accept: "text/html,text/plain;q=0.9,*/*;q=0.1" },
        // Pin the connection to the address we validated, so DNS cannot change between check and use.
        lookup: (_h, _o, cb) => (cb as (e: null, a: string, f: number) => void)(null, pin.address, pin.family),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          resolve({ status, headers: res.headers, body: "" });
          return;
        }
        const type = String(res.headers["content-type"] ?? "");
        if (!/^(text\/|application\/xhtml)/i.test(type)) {
          res.destroy();
          reject(new UnsafeUrlError("That link is not a web page we can read."));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > opts.maxBytes) {
            res.destroy();
            reject(new UnsafeUrlError("That page is too large to check."));
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => resolve({ status, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new UnsafeUrlError("That website took too long to respond.")));
    req.on("error", (e) => reject(e instanceof UnsafeUrlError ? e : new UnsafeUrlError("We could not open that link.")));
    req.end();
  });
}

/** Fetches a public web page with a size cap, a time cap, and every redirect re-validated. */
export async function safeFetchText(raw: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const opts = { maxBytes: 1_000_000, timeoutMs: 8000, maxRedirects: 3, ...options };
  let url = parsePublicUrl(raw);
  for (let hop = 0; hop <= opts.maxRedirects; hop++) {
    const pin = await resolvePublicAddress(url);
    const res = await requestOnce(url, pin, opts);
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.location;
      if (!location) throw new UnsafeUrlError("That link redirected somewhere we could not follow.");
      url = parsePublicUrl(new URL(location, url).toString());
      continue;
    }
    if (res.status < 200 || res.status >= 300) throw new UnsafeUrlError("That page could not be opened.");
    return { url: url.toString(), status: res.status, contentType: String(res.headers["content-type"] ?? ""), body: res.body };
  }
  throw new UnsafeUrlError("That link redirected too many times.");
}
