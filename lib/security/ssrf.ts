import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import http from "node:http";
import https from "node:https";

export class UnsafeUrlError extends Error {}

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, p) => acc * 256 + Number(p), 0) >>> 0;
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
  ["192.88.99.0", 24], // 6to4 relay anycast
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

/** Parses a valid IPv6 literal (including compressed and embedded-IPv4 forms) into a 128-bit BigInt. */
function ipv6ToBigInt(ip: string): bigint | null {
  let addr = ip.toLowerCase();
  const zone = addr.indexOf("%");
  if (zone >= 0) addr = addr.slice(0, zone);

  // Convert trailing dotted IPv4 (e.g. ::ffff:127.0.0.1) into two 16-bit hex groups.
  const lastColon = addr.lastIndexOf(":");
  if (lastColon >= 0 && addr.slice(lastColon + 1).includes(".")) {
    const v4 = addr.slice(lastColon + 1);
    if (isIP(v4) !== 4) return null;
    const n = ipv4ToInt(v4);
    addr = `${addr.slice(0, lastColon + 1)}${((n >>> 16) & 0xffff).toString(16)}:${(n & 0xffff).toString(16)}`;
  }

  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) return null;
  if (halves.length === 2 && missing < 0) return null;

  const groups = halves.length === 2 ? [...left, ...new Array<string>(missing).fill("0"), ...right] : left;
  if (groups.length !== 8) return null;

  let out = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    out = (out << 16n) | BigInt(parseInt(g, 16));
  }
  return out;
}

function inV6(val: bigint, base: string, bits: number): boolean {
  const b = ipv6ToBigInt(base);
  if (b === null) return false;
  const shift = BigInt(128 - bits);
  return (val >> shift) === (b >> shift);
}

const BLOCKED_V6: [string, number][] = [
  ["::", 128],          // unspecified
  ["::1", 128],         // loopback
  ["::", 96],           // deprecated IPv4-compatible
  ["::ffff:0:0:0", 96], // IPv4-translated (RFC 2765)
  ["64:ff9b::", 96],    // NAT64 well-known
  ["64:ff9b:1::", 48],  // NAT64 local-use
  ["100::", 64],        // discard-only
  ["2001::", 32],       // Teredo tunneling
  ["2001:2::", 48],     // benchmarking
  ["2001:db8::", 32],   // documentation
  ["2002::", 16],       // 6to4 (embeds IPv4)
  ["3fff::", 20],       // documentation (RFC 9637)
  ["fc00::", 7],        // unique local
  ["fe80::", 10],       // link-local
  ["fec0::", 10],       // deprecated site-local
  ["ff00::", 8],        // multicast
];

/** True if the address is private, loopback, link-local, metadata, multicast or otherwise not public. */
export function isBlockedIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return BLOCKED_V4.some(([base, bits]) => inV4(ip, base, bits));
  if (version === 6) {
    const val = ipv6ToBigInt(ip);
    if (val === null) return true;
    // IPv4-mapped ::ffff:0:0/96 -> check embedded IPv4 address.
    if ((val >> 32n) === 0xffffn) {
      const n = Number(val & 0xffffffffn);
      return isBlockedIp(`${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`);
    }
    return BLOCKED_V6.some(([base, bits]) => inV6(val, base, bits));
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
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.+$/, "").toLowerCase();
  if (
    host === "" ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".arpa")
  ) {
    throw new UnsafeUrlError("That link points to a private address, so it cannot be checked.");
  }
  if (isIP(host) && isBlockedIp(host)) {
    throw new UnsafeUrlError("That link points to a private address, so it cannot be checked.");
  }
  // Single-label names ("http://metadata/") resolve through local search domains, so they are never public sites.
  if (!isIP(host) && !host.includes(".")) {
    throw new UnsafeUrlError("That link points to a private address, so it cannot be checked.");
  }
  // Only the standard web ports: other ports are how internal services and port scans are reached.
  if (url.port !== "" && url.port !== "80" && url.port !== "443") {
    throw new UnsafeUrlError("Only links on the standard web ports can be checked.");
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

/** Single HTTP(S) hop pinned to a validated IP with both idle and total wall-clock deadlines. */
export function requestPinned(
  url: URL,
  pin: { address: string; family: 4 | 6 },
  opts: { maxBytes: number; remainingMs: number },
) {
  if (opts.remainingMs <= 0) {
    return Promise.reject(new UnsafeUrlError("That website took too long to respond."));
  }
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http;
    let settled = false;
    const done = (err?: unknown, value?: { status: number; headers: http.IncomingHttpHeaders; body: string }) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      if (err !== undefined) reject(err);
      else resolve(value!);
    };

    const req = mod.request(
      url,
      {
        method: "GET",
        timeout: opts.remainingMs,
        // A fresh socket every hop: a pooled keep-alive socket could skip the pinned lookup below.
        agent: false,
        headers: { "user-agent": "FAKT/0.1 (+claim verification)", accept: "text/html,text/plain;q=0.9,*/*;q=0.1" },
        // Pin the connection to the validated address. Honor `options.all` for Node 20+ autoSelectFamily.
        lookup: (_h, lookupOpts, cb) => {
          if (lookupOpts && typeof lookupOpts === "object" && lookupOpts.all) {
            (cb as (e: null, a: { address: string; family: number }[]) => void)(null, [
              { address: pin.address, family: pin.family },
            ]);
          } else {
            (cb as (e: null, a: string, f: number) => void)(null, pin.address, pin.family);
          }
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          done(undefined, { status, headers: res.headers, body: "" });
          return;
        }
        const type = String(res.headers["content-type"] ?? "");
        if (!/^(text\/|application\/xhtml)/i.test(type)) {
          res.destroy();
          done(new UnsafeUrlError("That link is not a web page we can read."));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > opts.maxBytes) {
            res.destroy();
            done(new UnsafeUrlError("That page is too large to check."));
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => {
          if (!res.complete) return done(new UnsafeUrlError("That website took too long to respond."));
          done(undefined, { status, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") });
        });
        res.on("close", () => {
          if (!res.complete) done(new UnsafeUrlError("That website took too long to respond."));
        });
        res.on("error", (e) => done(e instanceof UnsafeUrlError ? e : new UnsafeUrlError("We could not open that link.")));
      },
    );

    // Total wall-clock cap prevents slow-drip / Slowloris responses from holding the connection open.
    const deadline = setTimeout(() => {
      req.destroy(new UnsafeUrlError("That website took too long to respond."));
    }, opts.remainingMs);

    req.on("timeout", () => req.destroy(new UnsafeUrlError("That website took too long to respond.")));
    req.on("error", (e) => done(e instanceof UnsafeUrlError ? e : new UnsafeUrlError("We could not open that link.")));
    req.end();
  });
}

/** Fetches a public web page with a size cap, a total wall-clock time cap, and every redirect re-validated. */
export async function safeFetchText(raw: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const opts = { maxBytes: 1_000_000, timeoutMs: 8000, maxRedirects: 3, ...options };
  const endsAt = Date.now() + opts.timeoutMs;
  let url = parsePublicUrl(raw);
  for (let hop = 0; hop <= opts.maxRedirects; hop++) {
    const pin = await resolvePublicAddress(url);
    const res = await requestPinned(url, pin, { maxBytes: opts.maxBytes, remainingMs: endsAt - Date.now() });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.location;
      if (!location || Array.isArray(location)) {
        throw new UnsafeUrlError("That link redirected somewhere we could not follow.");
      }
      let nextRaw: string;
      try {
        nextRaw = new URL(location, url).toString();
      } catch {
        throw new UnsafeUrlError("That link redirected somewhere we could not follow.");
      }
      url = parsePublicUrl(nextRaw);
      continue;
    }
    if (res.status < 200 || res.status >= 300) throw new UnsafeUrlError("That page could not be opened.");
    return { url: url.toString(), status: res.status, contentType: String(res.headers["content-type"] ?? ""), body: res.body };
  }
  throw new UnsafeUrlError("That link redirected too many times.");
}
