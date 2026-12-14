export type HistoryItem = { id: string; createdAt: string; snippet: string; label?: string; strength?: string; deleteToken?: string };
const KEY = "fakt:history";

/** Server report ids (22 base64url chars) or this tab's local media demo ids. Anything else is not a report. */
export function isReportId(id: unknown): id is string {
  return typeof id === "string" && (/^[A-Za-z0-9_-]{22}$/.test(id) || /^media-demo-[0-9a-f-]{36}$/i.test(id));
}
const MAX = 30;

export function readHistory(): HistoryItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? (raw as HistoryItem[]).filter((x) => typeof x?.id === "string") : [];
  } catch {
    return [];
  }
}

function write(items: HistoryItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items.slice(0, MAX)));
  } catch {
    /* storage unavailable */
  }
}

export function saveHistory(item: HistoryItem) {
  write([item, ...readHistory().filter((x) => x.id !== item.id)]);
}

export function updateHistoryLabel(id: string, label: string, strength?: string) {
  write(readHistory().map((x) => (x.id === id ? { ...x, label, ...(strength ? { strength } : {}) } : x)));
}

export function removeHistory(id: string) {
  write(readHistory().filter((x) => x.id !== id));
}

/** The delete token is only ever known by the browser that created the report. */
export function getDeleteToken(id: string): string | undefined {
  return readHistory().find((x) => x.id === id)?.deleteToken;
}

export function clearHistory() {
  write([]);
}
