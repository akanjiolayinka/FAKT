export type LlmRequest = { model: string; system: string; user: string; maxTokens: number };
export type LlmResponse = { text: string; tokens: number };

export interface LlmProvider {
  complete(req: LlmRequest): Promise<LlmResponse>;
}

/** Any OpenAI-compatible chat completions endpoint, called with plain fetch. No SDK. */
export class OpenAiCompatibleLlm implements LlmProvider {
  constructor(private baseUrl: string, private apiKey: string) {}

  async complete(req: LlmRequest): Promise<LlmResponse> {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model: req.model,
        temperature: 0,
        max_tokens: req.maxTokens,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`llm_http_${res.status}`);
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { total_tokens?: number };
    };
    const text = data.choices?.[0]?.message?.content ?? "";
    const tokens = data.usage?.total_tokens ?? Math.ceil((req.system.length + req.user.length + text.length) / 4);
    return { text, tokens };
  }
}
