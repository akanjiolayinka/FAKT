import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { toPublic } from "../lib/public.ts";
import type { Investigation } from "../lib/types.ts";
import {
  clearHistory,
  getDeleteToken,
  readHistory,
  removeHistory,
  saveHistory,
  updateHistoryLabel,
  type HistoryItem,
} from "../lib/client/history.ts";

// bun:test runs with no DOM. history.ts only touches localStorage inside its
// functions, so a tiny in-memory shim is enough to exercise the real module.
class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string) {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.store.set(key, String(value));
  }
  removeItem(key: string) {
    this.store.delete(key);
  }
  clear() {
    this.store.clear();
  }
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  (globalThis as unknown as { localStorage: MemoryStorage }).localStorage = storage;
});

afterEach(() => {
  delete (globalThis as unknown as { localStorage?: MemoryStorage }).localStorage;
});

test("saveHistory adds newest first and dedupes by id", () => {
  saveHistory({ id: "a", createdAt: "2026-01-01T00:00:00.000Z", snippet: "first" });
  saveHistory({ id: "b", createdAt: "2026-01-02T00:00:00.000Z", snippet: "second" });
  saveHistory({ id: "a", createdAt: "2026-01-03T00:00:00.000Z", snippet: "first again" });

  const items = readHistory();
  expect(items.map((x) => x.id)).toEqual(["a", "b"]);
  expect(items[0].snippet).toBe("first again");
});

test("saveHistory caps the list at 30 items, keeping the newest", () => {
  for (let i = 0; i < 35; i++) {
    saveHistory({ id: `id-${i}`, createdAt: new Date(2026, 0, 1).toISOString(), snippet: `#${i}` });
  }
  const items = readHistory();
  expect(items.length).toBe(30);
  expect(items[0].id).toBe("id-34"); // most recently saved stays first
  expect(items.find((x) => x.id === "id-0")).toBeUndefined(); // oldest falls off
});

test("updateHistoryLabel only touches the matching entry", () => {
  saveHistory({ id: "a", createdAt: "2026-01-01T00:00:00.000Z", snippet: "a" });
  saveHistory({ id: "b", createdAt: "2026-01-02T00:00:00.000Z", snippet: "b" });
  updateHistoryLabel("a", "Supported by Evidence");

  const items = readHistory();
  expect(items.find((x) => x.id === "a")?.label).toBe("Supported by Evidence");
  expect(items.find((x) => x.id === "b")?.label).toBeUndefined();
});

test("removeHistory removes only the given id", () => {
  saveHistory({ id: "a", createdAt: "2026-01-01T00:00:00.000Z", snippet: "a" });
  saveHistory({ id: "b", createdAt: "2026-01-02T00:00:00.000Z", snippet: "b" });
  removeHistory("a");

  expect(readHistory().map((x) => x.id)).toEqual(["b"]);
});

test("clearHistory empties the list", () => {
  saveHistory({ id: "a", createdAt: "2026-01-01T00:00:00.000Z", snippet: "a" });
  clearHistory();
  expect(readHistory()).toEqual([]);
});

test("getDeleteToken returns the token saved for that id, or undefined", () => {
  saveHistory({ id: "a", createdAt: "2026-01-01T00:00:00.000Z", snippet: "a", deleteToken: "secret-token" });
  saveHistory({ id: "b", createdAt: "2026-01-02T00:00:00.000Z", snippet: "b" });

  expect(getDeleteToken("a")).toBe("secret-token");
  expect(getDeleteToken("b")).toBeUndefined();
  expect(getDeleteToken("missing")).toBeUndefined();
});

test("readHistory recovers from corrupted storage instead of throwing", () => {
  storage.setItem("fakt:history", "{not valid json");
  expect(readHistory()).toEqual([]);
});

test("readHistory drops malformed entries but keeps valid ones", () => {
  storage.setItem(
    "fakt:history",
    JSON.stringify([
      { id: "a", createdAt: "2026-01-01T00:00:00.000Z", snippet: "a" },
      { createdAt: "2026-01-02T00:00:00.000Z", snippet: "no id" },
      "not even an object",
      null,
    ]),
  );
  const items = readHistory();
  expect(items.map((x: HistoryItem) => x.id)).toEqual(["a"]);
});

test("readHistory returns an empty list when storage is unset", () => {
  storage.clear();
  expect(readHistory()).toEqual([]);
});

test("toPublic exposes tokens only in development mode and ReportView gates display on it", () => {
  const inv: Investigation = {
    id: "abcdefghijklmnopqrstuv",
    createdAt: "2026-12-12T10:00:00.000Z",
    status: "done",
    step: "done",
    input: { kind: "text", text: "Test claim" },
    sha256: "a".repeat(64),
    claims: [],
    tokens: 1120,
  };
  expect(toPublic(inv, true).tokens).toBe(1120);
  expect("tokens" in toPublic(inv, false)).toBe(false);

  const src = readFileSync(new URL("../components/ReportView.tsx", import.meta.url), "utf8");
  expect(src).toContain("!view.mediaDemo && view.tokens !== undefined");
  expect(src).toContain('data-dev-tokens="true"');
});

test("CheckForm and ReportView preserve recording durationSeconds and use honest recording wording", () => {
  const checkSrc = readFileSync(new URL("../components/CheckForm.tsx", import.meta.url), "utf8");
  expect(checkSrc).toContain("durationSeconds: data.durationSeconds");
  expect(checkSrc).toContain("audio/ogg,audio/wav,.opus");
  expect(checkSrc.toLowerCase()).toContain("tags checked, fingerprinted and discarded; the sound and picture were not examined");

  const reportSrc = readFileSync(new URL("../components/ReportView.tsx", import.meta.url), "utf8");
  expect(reportSrc).toContain("RECORDING_TYPES.includes");
  expect(reportSrc).toContain("Attached recording");
  expect(reportSrc.toLowerCase()).toContain("tags checked, fingerprinted and discarded; the sound and picture were not examined");
});

test("CheckForm and ReportView support opt-in media text extraction and report provenance", () => {
  const checkSrc = readFileSync(new URL("../components/CheckForm.tsx", import.meta.url), "utf8");
  expect(checkSrc).toContain('fetch("/api/media", { cache: "no-store" })');
  expect(checkSrc).toContain('fetch("/api/media?text=1"');
  expect(checkSrc).toContain("extracted: data.extracted");
  expect(checkSrc).toContain("Get the words from this file");
  expect(checkSrc).toContain("Automated transcript. Check it before you send.");
  expect(checkSrc).toContain("Text read from the image automatically. Check it before you send.");

  const reportSrc = readFileSync(new URL("../components/ReportView.tsx", import.meta.url), "utf8");
  expect(reportSrc).toContain("view.input.textFrom");
  expect(reportSrc).toContain("view.input.textEdited");
  expect(reportSrc).toContain("edited before checking");
});

test("ReportView and ReviewQueue wire human review states and sessionStorage-only reviewer auth", () => {
  const reportSrc = readFileSync(new URL("../components/ReportView.tsx", import.meta.url), "utf8");
  expect(reportSrc).toContain("Ask a person to review this");
  expect(reportSrc).toContain("/api/investigations/${id}/review");
  expect(reportSrc).toContain('data-review-status="requested"');
  expect(reportSrc).toContain('data-review-status="reviewed"');
  expect(reportSrc).toContain("view.review.previousLabel");

  const queueSrc = readFileSync(new URL("../components/review/ReviewQueue.tsx", import.meta.url), "utf8");
  expect(queueSrc).toContain('type="password"');
  expect(queueSrc).toContain("sessionStorage");
  expect(queueSrc).not.toContain("localStorage");
  expect(queueSrc).toContain("Authorization: `Bearer ${activeToken}`");
  expect(queueSrc).toContain("/api/review/${item.id}");
});

test("ChatChannels reads public handles from GET /api/messaging and hides unconfigured bots", () => {
  const chatSrc = readFileSync(new URL("../app/chat/ChatChannels.tsx", import.meta.url), "utf8");
  expect(chatSrc).toContain('fetch("/api/messaging", { cache: "no-store" })');
  expect(chatSrc).toContain("https://t.me/");
  expect(chatSrc).toContain("https://wa.me/");
  expect(chatSrc).toContain("Chat bots are not active on this server yet");
});

test("retry keeps only the report id in the URL and restores the original input from the public view", async () => {
  const { parseRetryId, retryHref, retryInput } = await import("../lib/client/retry.ts");
  const id = "abcdefghijklmnopqrstuv";

  expect(retryHref(id)).toBe(`/check?retry=${id}`);
  expect(retryHref("media-demo-00000000-0000-0000-0000-000000000000")).toBe("/check");
  expect(retryHref("../stats")).toBe("/check");

  expect(parseRetryId(`?retry=${id}`)).toBe(id);
  expect(parseRetryId("?retry=../stats")).toBeNull();
  expect(parseRetryId("?retry=short")).toBeNull();
  expect(parseRetryId("")).toBeNull();

  const base: Investigation = {
    id,
    createdAt: "2026-12-12T10:00:00.000Z",
    status: "error",
    step: "reading",
    error: "Search failed",
    input: { kind: "text", text: "Polling day moved to Friday" },
    sha256: "a".repeat(64),
    claims: [],
    tokens: 0,
  };
  expect(retryInput(toPublic(base))).toEqual({ mode: "text", value: "Polling day moved to Friday", truncated: false, hadMedia: false });
  expect(retryInput(toPublic({ ...base, input: { kind: "url", url: "https://example.org/post" } }))).toEqual({
    mode: "url",
    value: "https://example.org/post",
    truncated: false,
    hadMedia: false,
  });
  expect(retryInput(toPublic({ ...base, input: { kind: "text", text: "   " } }))).toBeNull();
  expect(retryInput(null)).toBeNull();
  expect(retryInput({ error: "Not found" })).toBeNull();

  const reportSrc = readFileSync(new URL("../components/ReportView.tsx", import.meta.url), "utf8");
  expect(reportSrc).toContain("retryHref(view.id)");
  const checkSrc = readFileSync(new URL("../components/CheckForm.tsx", import.meta.url), "utf8");
  expect(checkSrc).toContain("parseRetryId(window.location.search)");
  expect(checkSrc).not.toContain("retry=${");
});
