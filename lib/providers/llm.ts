export type LlmRequest = { model: string; system: string; user: string; maxTokens: number };
export type LlmResponse = { text: string; tokens: number };

export interface LlmProvider {
  complete(req: LlmRequest): Promise<LlmResponse>;
}

/** Error codes only. Never carries the key, the prompt, or the provider's response body. */
export class ProviderError extends Error {
  constructor(code: string) {
    super(code);
    this.name = "ProviderError";
  }
}

/**
 * Request body variants, most specific first. Some OpenAI-compatible providers reject
 * `response_format`; newer OpenAI reasoning models reject `temperature` and `max_tokens`.
 * A 400 means nothing was generated, so stepping down costs no tokens.
 */
const VARIANTS = ["json", "plain", "reasoning"] as const;
type Variant = (typeof VARIANTS)[number];

export type ReasoningEffort = "low" | "medium" | "high";
export type LlmOptions = { reasoningEffort?: ReasoningEffort };

function body(req: LlmRequest, v: Variant, opts: LlmOptions): Record<string, unknown> {
  const messages = [
    { role: "system", content: req.system },
    { role: "user", content: req.user },
  ];
  // Reasoning models count their thinking against the output cap; a low effort leaves room for the answer.
  const effort = opts.reasoningEffort ? { reasoning_effort: opts.reasoningEffort } : {};
  if (v === "reasoning") return { model: req.model, max_completion_tokens: req.maxTokens, messages, ...effort };
  const base = { model: req.model, temperature: 0, max_tokens: req.maxTokens, messages, ...effort };
  return v === "json" ? { ...base, response_format: { type: "json_object" } } : base;
}

/** Content can be a string, null, or an array of parts ({type:"text", text}) depending on provider. */
export function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((p) => (typeof p === "string" ? p : p && typeof (p as { text?: unknown }).text === "string" ? (p as { text: string }).text : ""))
      .join("");
  }
  return "";
}

export function endpoint(baseUrl: string): string {
  const b = baseUrl.trim().replace(/\/+$/, "");
  return /\/chat\/completions$/i.test(b) ? b : `${b}/chat/completions`;
}

/** Any OpenAI-compatible chat completions endpoint, called with plain fetch. No SDK. */
export class OpenAiCompatibleLlm implements LlmProvider {
  private variant = 0;

  constructor(
    private baseUrl: string,
    private apiKey: string,
    private timeoutMs = 30_000,
    private opts: LlmOptions = {},
  ) {}

  private async post(req: LlmRequest, v: Variant): Promise<Response> {
    try {
      return await fetch(endpoint(this.baseUrl), {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify(body(req, v, this.opts)),
        signal: AbortSignal.timeout(this.timeoutMs),
        // Never follow a redirect with the API key attached.
        redirect: "error",
      });
    } catch (e) {
      const name = (e as { name?: string })?.name;
      throw new ProviderError(name === "TimeoutError" || name === "AbortError" ? "llm_timeout" : "llm_network");
    }
  }

  async complete(req: LlmRequest): Promise<LlmResponse> {
    let v = this.variant;
    let res = await this.post(req, VARIANTS[v]);
    while (res.status === 400 && v < VARIANTS.length - 1) {
      await res.body?.cancel().catch(() => {});
      v += 1;
      res = await this.post(req, VARIANTS[v]);
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new ProviderError(`llm_http_${res.status}`);
    }
    this.variant = v; // remember the body shape this provider accepts
    let data: {
      choices?: { message?: { content?: unknown } }[];
      usage?: { total_tokens?: unknown; prompt_tokens?: unknown; completion_tokens?: unknown };
    };
    try {
      data = (await res.json()) as typeof data;
    } catch {
      throw new ProviderError("llm_bad_json");
    }
    if (!data || typeof data !== "object") throw new ProviderError("llm_bad_json");
    const text = contentText(data.choices?.[0]?.message?.content);
    const u = data.usage ?? {};
    const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : undefined);
    const total = num(u.total_tokens);
    const parts = num(u.prompt_tokens) !== undefined && num(u.completion_tokens) !== undefined
      ? (u.prompt_tokens as number) + (u.completion_tokens as number)
      : undefined;
    const tokens = total ?? parts ?? Math.ceil((req.system.length + req.user.length + text.length) / 4);
    return { text, tokens };
  }
}
