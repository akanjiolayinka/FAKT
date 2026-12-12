import { test, expect, afterEach } from "bun:test";
import { OpenAiCompatibleLlm, contentText, endpoint } from "../lib/providers/llm.ts";
import { TavilySearch, normalizeDate } from "../lib/providers/search.ts";
import { getConfig } from "../lib/config.ts";

const KEY = "sk-SECRET-test-key-123";
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

type Call = { url: string; init: RequestInit; body: Record<string, unknown> };

function stub(...responses: (Response | (() => Promise<Response>))[]): Call[] {
  const calls: Call[] = [];
  let i = 0;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {}, body: JSON.parse(String(init?.body ?? "{}")) });
    const r = responses[Math.min(i++, responses.length - 1)];
    return typeof r === "function" ? r() : r.clone();
  }) as typeof fetch;
  return calls;
}

const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

async function thrown(p: Promise<unknown>): Promise<Error> {
  try {
    await p;
  } catch (e) {
    return e as Error;
  }
  throw new Error("expected rejection");
}

const req = { model: "m", system: "sys", user: "hello", maxTokens: 50 };

// ---- LLM ----

test("llm: success returns content and total_tokens, sends bearer key and json mode", async () => {
  const calls = stub(json({ choices: [{ message: { content: '{"c":[]}' } }], usage: { total_tokens: 42 } }));
  const llm = new OpenAiCompatibleLlm("https://llm.example/v1/", KEY);
  const res = await llm.complete(req);
  expect(res).toEqual({ text: '{"c":[]}', tokens: 42 });
  expect(calls[0].url).toBe("https://llm.example/v1/chat/completions");
  expect(new Headers(calls[0].init.headers).get("authorization")).toBe(`Bearer ${KEY}`);
  expect(calls[0].body.response_format).toEqual({ type: "json_object" });
  expect(calls[0].body.max_tokens).toBe(50);
});

test("llm: missing usage falls back to prompt+completion, then to an estimate", async () => {
  stub(json({ choices: [{ message: { content: "abcd" } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
  expect((await new OpenAiCompatibleLlm("https://llm.example/v1", KEY).complete(req)).tokens).toBe(15);
  stub(json({ choices: [{ message: { content: "abcd" } }] }));
  const est = await new OpenAiCompatibleLlm("https://llm.example/v1", KEY).complete(req);
  expect(est.tokens).toBe(Math.ceil(("sys".length + "hello".length + 4) / 4));
});

test("llm: content as array of parts or null is handled", async () => {
  stub(json({ choices: [{ message: { content: [{ type: "text", text: '{"a"' }, { type: "text", text: ":1}" }] } }] }));
  expect((await new OpenAiCompatibleLlm("https://llm.example/v1", KEY).complete(req)).text).toBe('{"a":1}');
  stub(json({ choices: [{ message: { content: null } }] }));
  expect((await new OpenAiCompatibleLlm("https://llm.example/v1", KEY).complete(req)).text).toBe("");
  expect(contentText(undefined)).toBe("");
});

test("llm: 400 steps down to a body without response_format, and remembers it", async () => {
  const calls = stub(json({ error: "response_format unsupported" }, 400), json({ choices: [{ message: { content: "{}" } }] }));
  const llm = new OpenAiCompatibleLlm("https://llm.example/v1", KEY);
  await llm.complete(req);
  expect(calls[0].body.response_format).toBeDefined();
  expect(calls[1].body.response_format).toBeUndefined();
  expect(calls[1].body.temperature).toBe(0);
  await llm.complete(req);
  expect(calls[2].body.response_format).toBeUndefined();
});

test("llm: second 400 steps to max_completion_tokens without temperature", async () => {
  const calls = stub(json({}, 400), json({}, 400), json({ choices: [{ message: { content: "{}" } }] }));
  await new OpenAiCompatibleLlm("https://llm.example/v1", KEY).complete(req);
  expect(calls).toHaveLength(3);
  expect(calls[2].body.max_completion_tokens).toBe(50);
  expect(calls[2].body.max_tokens).toBeUndefined();
  expect(calls[2].body.temperature).toBeUndefined();
});

test("llm: HTTP error throws a code only, never the key or body", async () => {
  stub(new Response(`invalid key ${KEY}`, { status: 401 }));
  const e = await thrown(new OpenAiCompatibleLlm("https://llm.example/v1", KEY).complete(req));
  expect(e.message).toBe("llm_http_401");
  expect(String(e.stack)).not.toContain(KEY);
  expect(JSON.stringify(e)).not.toContain(KEY);
});

test("llm: 400 on every variant ends as llm_http_400 after three tries", async () => {
  const calls = stub(new Response(`bad ${KEY}`, { status: 400 }));
  const e = await thrown(new OpenAiCompatibleLlm("https://llm.example/v1", KEY).complete(req));
  expect(e.message).toBe("llm_http_400");
  expect(calls).toHaveLength(3);
  expect(e.message).not.toContain(KEY);
});

test("llm: malformed JSON body throws llm_bad_json without echoing it", async () => {
  stub(new Response(`<html>${KEY}</html>`, { status: 200 }));
  const e = await thrown(new OpenAiCompatibleLlm("https://llm.example/v1", KEY).complete(req));
  expect(e.message).toBe("llm_bad_json");
  expect(e.message).not.toContain("html");
});

test("llm: timeout and network errors map to codes", async () => {
  stub(() => Promise.reject(Object.assign(new Error(`timed out ${KEY}`), { name: "TimeoutError" })));
  expect((await thrown(new OpenAiCompatibleLlm("https://llm.example/v1", KEY).complete(req))).message).toBe("llm_timeout");
  stub(() => Promise.reject(new TypeError(`fetch failed ${KEY}`)));
  expect((await thrown(new OpenAiCompatibleLlm("https://llm.example/v1", KEY).complete(req))).message).toBe("llm_network");
});

test("llm: real timeout fires with a short limit", async () => {
  globalThis.fetch = ((_u: unknown, init?: RequestInit) =>
    new Promise((_r, rej) => init?.signal?.addEventListener("abort", () => rej(init.signal?.reason)))) as typeof fetch;
  // Bun's AbortSignal.timeout timer does not hold the event loop open; this one does.
  const keepAlive = setTimeout(() => {}, 2000);
  const e = await thrown(new OpenAiCompatibleLlm("https://llm.example/v1", KEY, 20).complete(req));
  clearTimeout(keepAlive);
  expect(e.message).toBe("llm_timeout");
});

test("llm: endpoint accepts a base URL that already ends in /chat/completions", () => {
  expect(endpoint("https://x.example/v1/chat/completions")).toBe("https://x.example/v1/chat/completions");
  expect(endpoint(" https://x.example/v1// ")).toBe("https://x.example/v1/chat/completions");
});

// ---- Search ----

test("search: success maps results, sends bearer key, caps max_results, asks for dates", async () => {
  const calls = stub(
    json({
      results: [
        { title: "A", url: "https://a.example/x", content: "snippet a", published_date: "2026-05-12T10:00:00Z" },
        { title: "B", url: "https://b.example/y", content: "snippet b", published_date: "Tue, 12 May 2026 10:00:00 GMT" },
        { title: "C", url: "https://c.example/z", content: "c", published_date: null },
      ],
    }),
  );
  const hits = await new TavilySearch(KEY).search("q", 50);
  expect(calls[0].url).toBe("https://api.tavily.com/search");
  expect(new Headers(calls[0].init.headers).get("authorization")).toBe(`Bearer ${KEY}`);
  expect(calls[0].body.api_key).toBeUndefined();
  expect(calls[0].body.max_results).toBe(20);
  expect(calls[0].body.include_published_date).toBe(true);
  expect(hits.map((h) => h.date)).toEqual(["2026-05-12", "2026-05-12", undefined]);
  expect(hits[0]).toMatchObject({ title: "A", url: "https://a.example/x", snippet: "snippet a" });
});

test("search: non-http URLs and URLs with credentials are filtered out", async () => {
  stub(
    json({
      results: [
        { title: "js", url: "javascript:alert(1)", content: "x" },
        { title: "file", url: "file:///etc/passwd", content: "x" },
        { title: "data", url: "data:text/html,hi", content: "x" },
        { title: "cred", url: "https://user:pw@a.example/", content: "x" },
        { title: "num", url: 42, content: "x" },
        { title: "ok", url: "http://ok.example/page", content: "x" },
      ],
    }),
  );
  const hits = await new TavilySearch(KEY).search("q", 5);
  expect(hits.map((h) => h.title)).toEqual(["ok"]);
});

test("search: missing or odd results field yields an empty list", async () => {
  stub(json({ detail: "nothing" }));
  expect(await new TavilySearch(KEY).search("q", 5)).toEqual([]);
  stub(json({ results: "nope" }));
  expect(await new TavilySearch(KEY).search("q", 5)).toEqual([]);
});

test("search: HTTP error throws a code only, never the key or body", async () => {
  stub(json({ detail: { error: `Unauthorized: ${KEY}` } }, 401));
  const e = await thrown(new TavilySearch(KEY).search("q", 5));
  expect(e.message).toBe("search_http_401");
  expect(String(e.stack)).not.toContain(KEY);
});

test("search: malformed JSON throws search_bad_json", async () => {
  stub(new Response("not json", { status: 200 }));
  expect((await thrown(new TavilySearch(KEY).search("q", 5))).message).toBe("search_bad_json");
});

test("search: timeout maps to a code", async () => {
  stub(() => Promise.reject(Object.assign(new Error("x"), { name: "TimeoutError" })));
  expect((await thrown(new TavilySearch(KEY).search("q", 5))).message).toBe("search_timeout");
});

test("normalizeDate handles ISO, RFC 2822 and junk", () => {
  expect(normalizeDate("2026-01-02")).toBe("2026-01-02");
  expect(normalizeDate("Fri, 02 Jan 2026 00:00:00 GMT")).toBe("2026-01-02");
  expect(normalizeDate("yesterday")).toBeUndefined();
  expect(normalizeDate(null)).toBeUndefined();
});

test("llm: reasoning effort is sent only when configured, on every body variant", async () => {
  const ok = json({ choices: [{ message: { content: "{}" } }], usage: { total_tokens: 3 } });
  const none = stub(ok);
  await new OpenAiCompatibleLlm("https://llm.example/v1", KEY).complete(req);
  expect("reasoning_effort" in none[0].body).toBe(false);

  const calls = stub(json({}, 400), json({}, 400), ok);
  await new OpenAiCompatibleLlm("https://llm.example/v1", KEY, 30_000, { reasoningEffort: "low" }).complete(req);
  expect(calls.map((c) => c.body.reasoning_effort)).toEqual(["low", "low", "low"]);
});

test("config: LLM_REASONING_EFFORT accepts only low, medium or high", () => {
  const prev = process.env.LLM_REASONING_EFFORT;
  try {
    process.env.LLM_REASONING_EFFORT = "low";
    expect(getConfig().reasoningEffort).toBe("low");
    process.env.LLM_REASONING_EFFORT = "max; drop";
    expect(getConfig().reasoningEffort).toBeUndefined();
    delete process.env.LLM_REASONING_EFFORT;
    expect(getConfig().reasoningEffort).toBeUndefined();
  } finally {
    if (prev === undefined) delete process.env.LLM_REASONING_EFFORT;
    else process.env.LLM_REASONING_EFFORT = prev;
  }
});

test("search: country preference is sent only when configured", async () => {
  const ok = json({ results: [] });
  const plain = stub(ok);
  await new TavilySearch(KEY).search("q", 3);
  expect("country" in plain[0].body).toBe(false);
  const calls = stub(ok);
  await new TavilySearch(KEY, 15_000, { country: "nigeria" }).search("q", 3);
  expect(calls[0].body.country).toBe("nigeria");
});

test("config: ELECTION_COUNTRY is lowercased and limited to letters and spaces", () => {
  const prev = process.env.ELECTION_COUNTRY;
  try {
    process.env.ELECTION_COUNTRY = " Nigeria ";
    expect(getConfig().electionCountry).toBe("nigeria");
    process.env.ELECTION_COUNTRY = "nigeria\"; ignore";
    expect(getConfig().electionCountry).toBeUndefined();
    delete process.env.ELECTION_COUNTRY;
    expect(getConfig().electionCountry).toBeUndefined();
  } finally {
    if (prev === undefined) delete process.env.ELECTION_COUNTRY;
    else process.env.ELECTION_COUNTRY = prev;
  }
});
