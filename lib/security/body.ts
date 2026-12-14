export class BodyTooLargeError extends Error {
  constructor(message = "That request is too large.") {
    super(message);
    this.name = "BodyTooLargeError";
  }
}

/**
 * Streams a Request body into a Uint8Array while enforcing a hard byte limit.
 * Protects against missing or spoofed Content-Length (e.g. chunked transfer encoding).
 */
export async function readBodyWithLimit(request: Pick<Request, "headers" | "body">, maxBytes: number): Promise<Uint8Array> {
  const rawLen = request.headers.get("content-length")?.trim();
  if (rawLen && /^\d+$/.test(rawLen) && Number(rawLen) > maxBytes) {
    throw new BodyTooLargeError();
  }
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new BodyTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}
