export type HistoryItem = { id: string; createdAt: string; snippet: string; label?: string; strength?: string; deleteToken?: string };
const KEY = "fakt:history";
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
