export type LogLevel = "info" | "warn" | "error";

/** Allowed operational fields only. Never accepts user text, URLs, prompts, keys, or PII. */
export type LogFields = {
  event: string;
  id?: string;
  step?: string;
  ms?: number;
  tokens?: number;
  code?: string;
  count?: number;
  cached?: boolean;
  demo?: boolean;
};

type Sink = (level: LogLevel, line: string) => void;

let sink: Sink = (level, line) => {
  if (process.env.NODE_ENV === "test" || process.env.FAKT_QUIET_LOGS === "1") return;
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
};

export function setLogSink(next: Sink): () => void {
  const prev = sink;
  sink = next;
  return () => {
    sink = prev;
  };
}

/** Extracts a safe machine-readable error code; never returns arbitrary error messages or stack traces. */
export function safeErrorCode(err: unknown): string {
  if (err instanceof Error) {
    if (/^[a-z0-9_]{2,40}$/.test(err.message)) return err.message;
    if (/^[A-Za-z0-9_]{2,40}$/.test(err.name)) return err.name;
  }
  return "unknown_error";
}

export function logEvent(level: LogLevel, fields: LogFields): void {
  const payload: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    event: fields.event,
  };
  if (fields.id !== undefined) payload.id = fields.id;
  if (fields.step !== undefined) payload.step = fields.step;
  if (fields.ms !== undefined) payload.ms = Math.round(fields.ms);
  if (fields.tokens !== undefined) payload.tokens = Math.round(fields.tokens);
  if (fields.code !== undefined) payload.code = fields.code;
  if (fields.count !== undefined) payload.count = fields.count;
  if (fields.cached !== undefined) payload.cached = fields.cached;
  if (fields.demo !== undefined) payload.demo = fields.demo;
  sink(level, JSON.stringify(payload));
}
