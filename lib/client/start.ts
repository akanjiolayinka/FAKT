import { saveHistory } from "./history.ts";

/** Starts a text check from anywhere in the app and records it in this browser's history. */
export async function startTextCheck(text: string): Promise<{ id: string } | { error: string }> {
  try {
    const res = await fetch("/api/investigations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "text", text }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; deleteToken?: string; error?: string };
    if (!res.ok || !data.id) return { error: data.error ?? "Something went wrong. Please try again." };
    saveHistory({ id: data.id, createdAt: new Date().toISOString(), snippet: text.slice(0, 120), deleteToken: data.deleteToken });
    return { id: data.id };
  } catch (e) {
    return {
      error: e instanceof DOMException && e.name === "TimeoutError" ? "That took too long. Please try again." : "We could not reach FAKT. Check your connection and try again.",
    };
  }
}
