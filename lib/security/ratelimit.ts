import { getConfig } from "../config.ts";

type Bucket = { tokens: number; updated: number };

/**
 * Simple in-memory token bucket. One process only, which is fine for the demo.
 * Memory is bounded: a bucket that has had time to refill is the same as no bucket and is dropped,
 * and past `maxKeys` the least recently used visitors are evicted, so a flood of fresh keys
 * (forged addresses) cannot grow the map or make every call scan it.
 */
export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  private lastPrune = 0;
  constructor(
    private capacity: number,
    private refillPerSecond: number,
    private now: () => number = Date.now,
    private maxKeys = 10_000,
  ) {}

  get size() {
    return this.buckets.size;
  }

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
    // Re-insert so Map order is least recently used first.
    this.buckets.delete(key);
    this.buckets.set(key, b);
    if (this.buckets.size > this.maxKeys) this.prune(t);
    return { ok, retryAfterSeconds: ok ? 0 : Math.ceil((1 - b.tokens) / this.refillPerSecond) };
  }

  private prune(t: number) {
    // Full scans at most once a second; otherwise just evict the oldest entries.
    if (t - this.lastPrune >= 1000) {
      this.lastPrune = t;
      const refillMs = (this.capacity / this.refillPerSecond) * 1000;
      for (const [k, b] of this.buckets) if (t - b.updated >= refillMs) this.buckets.delete(k);
    }
    for (const k of this.buckets.keys()) {
      if (this.buckets.size <= this.maxKeys) break;
      this.buckets.delete(k);
    }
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

  // Reservations: concurrent runs each hold their expected spend before a call, so together they
  // cannot pass allowed() at once and overshoot the cap. Settle with release() then add(actual).
  private reserved = 0;
  private reservedDay = "";
  /** Holds `tokens` of today's budget. False (nothing held) when used + held + tokens would pass the cap. */
  reserve(tokens: number): boolean {
    this.roll();
    if (this.reservedDay !== this.day) {
      this.reservedDay = this.day;
      this.reserved = 0;
    }
    const n = Math.max(0, Math.ceil(tokens));
    if (this.used >= this.cap || this.used + this.reserved + n > this.cap) return false;
    this.reserved += n;
    return true;
  }
  /** Gives back a reservation. A reservation from an earlier day was already dropped at midnight. */
  release(tokens: number) {
    this.roll();
    if (this.reservedDay !== this.day) return;
    this.reserved = Math.max(0, this.reserved - Math.max(0, Math.ceil(tokens)));
  }
  get held() {
    this.roll();
    return this.reservedDay === this.day ? this.reserved : 0;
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
