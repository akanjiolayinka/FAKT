import { ProviderError } from "./llm.ts";

/** Turns a short recording into text. The text is untrusted data, like any message. */
export interface Transcriber {
  /** `seconds` is the length the provider actually heard, when it reports one. */
  transcribe(audio: Uint8Array, format: string): Promise<{ text: string; seconds?: number }>;
}

export function transcriptionEndpoint(baseUrl: string): string {
  const b = baseUrl.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/i, "");
  return /\/audio\/transcriptions$/i.test(b) ? b : `${b}/audio/transcriptions`;
}

const EXT: Record<string, string> = { mp4: "mp4", webm: "webm", ogg: "ogg", wav: "wav" };

/** Any OpenAI-compatible speech-to-text endpoint (Groq Whisper by default), called with plain fetch. */
export class OpenAiCompatibleTranscriber implements Transcriber {
  constructor(
    private baseUrl: string,
    private apiKey: string,
    private model: string,
    private timeoutMs = 60_000,
  ) {}

  async transcribe(audio: Uint8Array, format: string): Promise<{ text: string; seconds?: number }> {
    const form = new FormData();
    // The name only tells the provider the container; the content was already identified by its bytes.
    form.append("file", new Blob([audio as Uint8Array<ArrayBuffer>]), `recording.${EXT[format] ?? "bin"}`);
    form.append("model", this.model);
    // Whisper models report the length they decoded, which catches a container that lies about its length.
    form.append("response_format", /whisper/i.test(this.model) ? "verbose_json" : "json");
    form.append("temperature", "0");
    let res: Response;
    try {
      res = await fetch(transcriptionEndpoint(this.baseUrl), {
        method: "POST",
        headers: { authorization: `Bearer ${this.apiKey}` },
        body: form,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      const name = (e as { name?: string })?.name;
      throw new ProviderError(name === "TimeoutError" || name === "AbortError" ? "stt_timeout" : "stt_network");
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new ProviderError(`stt_http_${res.status}`);
    }
    let data: { text?: unknown; duration?: unknown };
    try {
      data = (await res.json()) as typeof data;
    } catch {
      throw new ProviderError("stt_bad_json");
    }
    const text = typeof data?.text === "string" ? data.text : "";
    const d = data?.duration;
    return typeof d === "number" && Number.isFinite(d) && d >= 0 ? { text, seconds: d } : { text };
  }
}

/** Demo and tests: a fixed transcript that matches a demo claim, so the rest of the check runs offline. */
export class FakeTranscriber implements Transcriber {
  async transcribe(): Promise<{ text: string }> {
    return { text: "Demo transcript. Please share this: polling day has been moved to a different date." };
  }
}
