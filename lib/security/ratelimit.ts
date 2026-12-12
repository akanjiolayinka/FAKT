import { getConfig } from "../config.ts";

type Bucket = { tokens: number; updated: number };

/** Simple in-memory token bucket. One process only, which is fine for the demo. */
export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  constructor(
    private capacity: number,
    private refillPerSecond: number,
    private now: () => number = Date.now,
  ) {}

  take(key: string): { ok: boolean; retryAfterSeconds: number } {
    const t = this.now();
    const b = this.buckets.get(key) ?? { tokens: this.capacity, updated: t };
    b.tokens = Math.min(this.capacity, b.tokens + ((t - b.updated) / 1000) * this.refillPerSecond);
    b.updated = t;
    let ok = false;
    if (b.tokens >= 1) {
      b.tokens -= 1;
      ok = true;
    }
    this.buckets.set(key, b);
    if (this.buckets.size > 5000) this.prune(t);
    return { ok, retryAfterSeconds: ok ? 0 : Math.ceil((1 - b.tokens) / this.refillPerSecond) };
  }

  private prune(t: number) {
    for (const [k, b] of this.buckets) if (t - b.updated > 3_600_000) this.buckets.delete(k);
  }
}

/** Daily token budget. Stops model calls once the cap is reached. */
export class SpendCap {
  private day = "";
  private used = 0;
  constructor(private cap: number, private now: () => Date = () => new Date()) {}

  private roll() {
    const d = this.now().toISOString().slice(0, 10);
    if (d !== this.day) {
      this.day = d;
      this.used = 0;
    }
  }
  allowed(): boolean {
    this.roll();
    return this.used < this.cap;
  }
  add(tokens: number) {
    this.roll();
    this.used += Math.max(0, Math.floor(tokens));
  }
  get total() {
    this.roll();
    return this.used;
  }
}

/**
 * The visitor key for rate limits. Proxies append to x-forwarded-for, so only the right-most
 * `hops` entries were written by infrastructure we trust; everything to their left came from
 * the client and can be forged. With no proxy, Next.js fills the header from the socket only
 * when the client did not send one, so deploy behind a proxy (see docs/deploy.md).
 */
export function clientKey(headers: Headers, hops: number = getConfig().trustProxyHops): string {
  const chain = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const fwd = chain.length ? chain[Math.max(0, chain.length - hops)] : "";
  return (fwd || headers.get("x-real-ip")?.trim() || "local").slice(0, 64);
}
