import { mkdir, readFile, writeFile, rename, rm, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Investigation, Label, Strength, Tier } from "./types.ts";

export const ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const TMP_PATTERN = /^[A-Za-z0-9_-]{22}\.json\.[0-9a-f]{12}\.tmp$/;
export const STALE_RUNNING_MS = 3 * 60 * 1000;
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

export function newId(): string {
  return randomBytes(16).toString("base64url");
}

export function hashDeleteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Timing-safe check that a caller holds the creator's delete token for this report. */
export function verifyDeleteToken(inv: Investigation, token: string | null | undefined): boolean {
  if (!inv.deleteTokenHash || !token || typeof token !== "string") return false;
  const actual = Buffer.from(hashDeleteToken(token), "hex");
  const expected = Buffer.from(inv.deleteTokenHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export type FindByHashOptions = { demo?: boolean; pipeline?: string };

/** Counts only. Never includes submitted text, hashes or ids. */
export type StoreSummary = {
  total: number;
  byLabel: Record<Label, number>;
  byStrength: Record<Strength, number>;
  byTier: Record<Tier, number>;
  /** Reports where the weighing rules changed the label the model proposed. */
  adjusted: number;
  references: number;
  last24h: number;
  /** Checks per day, oldest first, ending today (UTC). */
  perDay: number[];
  lastAt?: string;
};

type LabelRecord = { label: Label; createdAt: string; strength?: Strength; tiers?: Tier[]; adjusted?: boolean; references?: number };

function recordOf(inv: Investigation): LabelRecord | undefined {
  if (inv.status !== "done" || !inv.report) return undefined;
  const ev = inv.report.perClaim.flatMap((p) => p.evidence);
  return {
    label: inv.report.label,
    createdAt: inv.createdAt,
    strength: inv.report.strength,
    tiers: ev.map((e) => e.tier).filter((t): t is Tier => Boolean(t)),
    adjusted: inv.report.perClaim.some((p) => p.weighing?.adjusted),
    references: ev.filter((e) => e.reference).length,
  };
}

const DAYS = 7;

function summarize(records: Iterable<LabelRecord>, now: number): StoreSummary {
  const byLabel: Record<Label, number> = { supported: 0, contradicted: 0, misleading: 0, inconclusive: 0, review: 0 };
  const byStrength: Record<Strength, number> = { strong: 0, moderate: 0, limited: 0, none: 0 };
  const byTier: Record<Tier, number> = { official: 0, electoral: 0, news: 0, outlet: 0, other: 0, social: 0 };
  const perDay = new Array<number>(DAYS).fill(0);
  const today = Math.floor(now / 86_400_000);
  let total = 0;
  let last24h = 0;
  let adjusted = 0;
  let references = 0;
  let lastAt: string | undefined;
  for (const r of records) {
    total++;
    byLabel[r.label]++;
    if (r.strength) byStrength[r.strength]++;
    for (const t of r.tiers ?? []) byTier[t]++;
    if (r.adjusted) adjusted++;
    references += r.references ?? 0;
    const t = new Date(r.createdAt).getTime();
    if (now - t < 86_400_000) last24h++;
    const ago = today - Math.floor(t / 86_400_000);
    if (ago >= 0 && ago < DAYS) perDay[DAYS - 1 - ago]++;
    if (!lastAt || r.createdAt > lastAt) lastAt = r.createdAt;
  }
  return { total, byLabel, byStrength, byTier, adjusted, references, last24h, perDay, lastAt };
}
export interface Store {
  get(id: string): Promise<Investigation | undefined>;
  put(inv: Investigation): Promise<void>;
  delete(id: string): Promise<boolean>;
  findByHash(sha256: string, opts?: FindByHashOptions): Promise<Investigation | undefined>;
  summary(): Promise<StoreSummary>;
  /** Reports waiting for a person, oldest request first. */
  reviewQueue(limit?: number): Promise<Investigation[]>;
}

const byRequest = (a: Investigation, b: Investigation) => (a.review?.requestedAt ?? "").localeCompare(b.review?.requestedAt ?? "");

function isExpired(inv: Investigation, retentionDays: number, now: number): boolean {
  const created = new Date(inv.createdAt).getTime();
  return Number.isFinite(created) && now - created > retentionDays * 86_400_000;
}

function isStaleRunning(inv: Investigation, now: number): boolean {
  if (inv.status !== "running") return false;
  const created = new Date(inv.createdAt).getTime();
  return Number.isFinite(created) && now - created > STALE_RUNNING_MS;
}

function matchesPipeline(inv: Investigation, pipeline: string | undefined): boolean {
  return pipeline === undefined || inv.report?.pipeline === pipeline;
}

function matchesDemo(inv: Investigation, demo: boolean | undefined): boolean {
  if (demo === undefined) return true;
  const invDemo = inv.report?.demo ?? inv.demo ?? false;
  return invDemo === demo;
}

export class MemoryStore implements Store {
  protected items = new Map<string, Investigation>();
  constructor(
    protected retentionDays = 7,
    protected now: () => number = Date.now,
  ) {}

  async get(id: string) {
    const inv = this.items.get(id);
    if (!inv) return undefined;
    const t = this.now();
    if (isExpired(inv, this.retentionDays, t)) {
      this.items.delete(id);
      return undefined;
    }
    if (isStaleRunning(inv, t)) {
      const failed: Investigation = {
        ...structuredClone(inv),
        status: "error",
        error: "This check was interrupted before it finished. Please try again.",
      };
      this.items.set(id, failed);
      return failed;
    }
    return inv;
  }

  async put(inv: Investigation) {
    this.items.set(inv.id, structuredClone(inv));
  }

  async delete(id: string) {
    return this.items.delete(id);
  }

  async findByHash(sha256: string, opts: FindByHashOptions = {}) {
    const t = this.now();
    for (const [id, inv] of this.items.entries()) {
      if (isExpired(inv, this.retentionDays, t)) {
        this.items.delete(id);
        continue;
      }
      if (inv.sha256 === sha256 && inv.status === "done" && matchesDemo(inv, opts.demo) && matchesPipeline(inv, opts.pipeline)) return inv;
    }
    return undefined;
  }

  async reviewQueue(limit = 50) {
    const out: Investigation[] = [];
    for (const id of [...this.items.keys()]) {
      const inv = await this.get(id);
      if (inv?.review?.status === "requested") out.push(inv);
    }
    return out.sort(byRequest).slice(0, limit);
  }

  async summary() {
    const t = this.now();
    const recs: LabelRecord[] = [];
    for (const inv of this.items.values()) {
      const rec = isExpired(inv, this.retentionDays, t) ? undefined : recordOf(inv);
      if (rec) recs.push(rec);
    }
    return summarize(recs, t);
  }
}

/**
 * Writes each investigation to its own JSON file. Maintains a restart-safe hash index
 * and sweeps expired files periodically. Falls back to memory only if the disk is not writable.
 */
export class FileStore extends MemoryStore {
  private ready = false;
  private lastSweep = 0;
  private hashIndex = new Map<string, string>(); // `${demo?1:0}:${sha256}` -> id
  private labels = new Map<string, LabelRecord>(); // id -> label, for counts only
  private waiting = new Set<string>(); // ids with a review requested

  constructor(private dir: string, retentionDays: number, now: () => number = Date.now) {
    super(retentionDays, now);
  }

  private indexKey(sha256: string, demo: boolean) {
    return `${demo ? "1" : "0"}:${sha256}`;
  }

  private indexRecord(inv: Investigation) {
    if (inv.review?.status === "requested") this.waiting.add(inv.id);
    else this.waiting.delete(inv.id);
    if (inv.status !== "done") return;
    const rec = recordOf(inv);
    if (rec) this.labels.set(inv.id, rec);
    const demo = Boolean(inv.report?.demo ?? inv.demo ?? false);
    this.hashIndex.set(this.indexKey(inv.sha256, demo), inv.id);
  }

  /** Drops every in-memory trace of a report (cache, counts, queue, hash index). */
  private forget(id: string) {
    this.items.delete(id);
    this.labels.delete(id);
    this.waiting.delete(id);
    for (const [k, v] of this.hashIndex.entries()) if (v === id) this.hashIndex.delete(k);
  }

  private async sweepDisk() {
    this.lastSweep = this.now();
    const t = this.now();
    // Expired reports leave memory too, not just the disk.
    for (const [id, inv] of [...this.items.entries()]) if (isExpired(inv, this.retentionDays, t)) this.forget(id);
    try {
      await mkdir(this.dir, { recursive: true });
      for (const name of await readdir(this.dir)) {
        if (TMP_PATTERN.test(name)) {
          // Leftover from a write interrupted by a crash; never served, so remove it once it is old.
          const s = await stat(path.join(this.dir, name)).catch(() => null);
          if (s && t - s.mtimeMs > 60_000) await rm(path.join(this.dir, name), { force: true }).catch(() => {});
          continue;
        }
        if (!name.endsWith(".json")) continue;
        const id = name.slice(0, -5);
        if (!ID_PATTERN.test(id)) continue;
        const file = path.join(this.dir, name);
        const s = await stat(file).catch(() => null);
        if (!s || !s.isFile()) continue;
        if (t - s.mtimeMs > this.retentionDays * 86_400_000) {
          this.forget(id);
          await rm(file, { force: true }).catch(() => {});
          continue;
        }
        // Populate hash index on startup and recover any running jobs orphaned by a restart.
        try {
          const inv = JSON.parse(await readFile(file, "utf8")) as Investigation;
          if (isExpired(inv, this.retentionDays, t)) {
            this.forget(id);
            await rm(file, { force: true }).catch(() => {});
            continue;
          }
          if (inv.status === "done") this.indexRecord(inv);
        } catch {
          /* ignore unreadable file */
        }
      }
    } catch {
      /* memory-only */
    }
  }

  private async init() {
    if (!this.ready) {
      this.ready = true;
      await this.sweepDisk();
      return;
    }
    if (this.now() - this.lastSweep > SWEEP_INTERVAL_MS) {
      await this.sweepDisk();
    }
  }

  private file(id: string) {
    if (!ID_PATTERN.test(id)) throw new Error("bad id");
    return path.join(this.dir, `${id}.json`);
  }

  override async get(id: string) {
    await this.init();
    if (!ID_PATTERN.test(id)) return undefined;
    const cached = await super.get(id);
    if (cached) return cached;
    try {
      const inv = JSON.parse(await readFile(this.file(id), "utf8")) as Investigation;
      const t = this.now();
      if (isExpired(inv, this.retentionDays, t)) {
        await this.delete(id);
        return undefined;
      }
      if (isStaleRunning(inv, t)) {
        inv.status = "error";
        inv.error = "This check was interrupted before it finished. Please try again.";
        await this.put(inv);
        return inv;
      }
      this.items.set(id, inv);
      this.indexRecord(inv);
      return inv;
    } catch {
      return undefined;
    }
  }

  override async put(inv: Investigation) {
    const file = this.file(inv.id); // throws on an id that is not ours, before anything is kept
    await this.init();
    await super.put(inv);
    this.indexRecord(inv);
    // Write to a temporary file, then rename: a crash mid-write never leaves a half-written report.
    const tmp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
    try {
      await writeFile(tmp, JSON.stringify(inv), { encoding: "utf8", mode: 0o600 });
      await rename(tmp, file);
    } catch {
      await rm(tmp, { force: true }).catch(() => {});
      // Windows can refuse a rename while a reader has the file open; fall back to a direct write.
      await writeFile(file, JSON.stringify(inv), { encoding: "utf8", mode: 0o600 }).catch(() => {
        /* memory-only */
      });
    }
  }

  override async delete(id: string) {
    await this.init();
    if (!ID_PATTERN.test(id)) return false;
    const had = await super.delete(id);
    this.forget(id);
    try {
      await rm(this.file(id));
      return true;
    } catch {
      return had;
    }
  }

  override async findByHash(sha256: string, opts: FindByHashOptions = {}) {
    await this.init();
    const mem = await super.findByHash(sha256, opts);
    if (mem) return mem;
    const keys = opts.demo === undefined ? [this.indexKey(sha256, false), this.indexKey(sha256, true)] : [this.indexKey(sha256, opts.demo)];
    for (const k of keys) {
      const id = this.hashIndex.get(k);
      if (!id) continue;
      const inv = await this.get(id);
      if (inv && inv.status === "done" && matchesDemo(inv, opts.demo) && matchesPipeline(inv, opts.pipeline)) return inv;
      this.hashIndex.delete(k);
    }
    return undefined;
  }

  override async reviewQueue(limit = 50) {
    await this.init();
    const out: Investigation[] = [];
    for (const id of [...this.waiting]) {
      const inv = await this.get(id);
      if (inv?.review?.status === "requested") out.push(inv);
      else this.waiting.delete(id);
    }
    return out.sort(byRequest).slice(0, limit);
  }

  override async summary() {
    await this.init();
    const t = this.now();
    const live = [...this.labels.values()].filter((r) => t - new Date(r.createdAt).getTime() <= this.retentionDays * 86_400_000);
    return summarize(live, t);
  }
}

const g = globalThis as unknown as { __faktStore?: Store };

export function getStore(retentionDays: number): Store {
  g.__faktStore ??= new FileStore(path.join(process.cwd(), ".data", "investigations"), retentionDays);
  return g.__faktStore;
}
