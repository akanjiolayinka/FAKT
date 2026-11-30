import { mkdir, readFile, writeFile, rm, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import type { Investigation } from "./types.ts";

export const ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;

export function newId(): string {
  return randomBytes(16).toString("base64url");
}

export interface Store {
  get(id: string): Promise<Investigation | undefined>;
  put(inv: Investigation): Promise<void>;
  delete(id: string): Promise<boolean>;
  findByHash(sha256: string): Promise<Investigation | undefined>;
}

export class MemoryStore implements Store {
  protected items = new Map<string, Investigation>();
  async get(id: string) {
    return this.items.get(id);
  }
  async put(inv: Investigation) {
    this.items.set(inv.id, structuredClone(inv));
  }
  async delete(id: string) {
    return this.items.delete(id);
  }
  async findByHash(sha256: string) {
    for (const inv of this.items.values()) if (inv.sha256 === sha256 && inv.status === "done") return inv;
    return undefined;
  }
}

/** Writes each investigation to its own JSON file. Falls back to memory only if the disk is not writable. */
export class FileStore extends MemoryStore {
  private ready = false;
  constructor(private dir: string, private retentionDays: number) {
    super();
  }

  private async init() {
    if (this.ready) return;
    this.ready = true;
    try {
      await mkdir(this.dir, { recursive: true });
      const now = Date.now();
      for (const name of await readdir(this.dir)) {
        const file = path.join(this.dir, name);
        const s = await stat(file);
        if (now - s.mtimeMs > this.retentionDays * 86_400_000) await rm(file, { force: true });
      }
    } catch {
      /* memory-only */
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
      const age = Date.now() - new Date(inv.createdAt).getTime();
      if (age > this.retentionDays * 86_400_000) {
        await this.delete(id);
        return undefined;
      }
      this.items.set(id, inv);
      return inv;
    } catch {
      return undefined;
    }
  }

  override async put(inv: Investigation) {
    await this.init();
    await super.put(inv);
    try {
      await writeFile(this.file(inv.id), JSON.stringify(inv), "utf8");
    } catch {
      /* memory-only */
    }
  }

  override async delete(id: string) {
    await this.init();
    if (!ID_PATTERN.test(id)) return false;
    const had = await super.delete(id);
    try {
      await rm(this.file(id));
      return true;
    } catch {
      return had;
    }
  }
}

const g = globalThis as unknown as { __faktStore?: Store };

export function getStore(retentionDays: number): Store {
  g.__faktStore ??= new FileStore(path.join(process.cwd(), ".data", "investigations"), retentionDays);
  return g.__faktStore;
}
