import { afterAll, afterEach, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import path from "node:path";
import { GET as capabilities, POST as uploadMediaRoute } from "../app/api/media/route.ts";
import { POST as createInvestigationRoute } from "../app/api/investigations/route.ts";
import { GET as getInvestigationRoute } from "../app/api/investigations/[id]/route.ts";
import { OpenAiCompatibleTranscriber, transcriptionEndpoint } from "../lib/providers/transcribe.ts";
import { OpenAiCompatibleImageReader, READ_IMAGE_PROMPT } from "../lib/providers/vision.ts";
import { ProviderError } from "../lib/providers/llm.ts";
import { prepareExtractedText, textEdited, textSha256 } from "../lib/media/text.ts";
import { parseCreateRequest, ValidationError } from "../lib/validate.ts";
import { signMediaReceipt } from "../lib/security/upload.ts";
import type { Media } from "../lib/types.ts";

const ORIGIN = { origin: "https://fakt.example", host: "fakt.example" };
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const created: string[] = [];
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
afterAll(async () => {
  await Promise.all(created.map((id) => rm(path.join(process.cwd(), ".data", "investigations", `${id}.json`), { force: true })));
});

function wav(seconds: number): Uint8Array {
  const rate = 8000;
  const n = rate * seconds;
  const b = Buffer.alloc(44 + n, 128);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(n, 40);
  return new Uint8Array(b);
}

const post = (body: Uint8Array, query = "?text=1", ip = `t-${Math.random()}`) =>
  uploadMediaRoute(
    new Request(`https://fakt.example/api/media${query}`, {
      method: "POST",
      headers: { "content-type": "application/octet-stream", "x-forwarded-for": ip, ...ORIGIN },
      body: body as Uint8Array<ArrayBuffer>,
    }),
  );

type MediaReply = Media & { receipt: string; words?: { kind: string; text: string; demo: boolean } };
const mediaOf = (m: MediaReply): Media => {
  const { receipt: _r, words: _w, bytes: _b, kind: _k, ...rest } = m as MediaReply & { bytes: number; kind: string };
  return rest;
};

test("transcription calls the OpenAI-compatible endpoint with multipart audio and the model, and returns only the text", async () => {
  let seen: { url: string; auth: string | null; form: FormData } | undefined;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen = { url, auth: new Headers(init.headers).get("authorization"), form: init.body as FormData };
    return Response.json({ text: "hello there", x_groq: { id: "abc" } });
  }) as typeof fetch;
  const out = await new OpenAiCompatibleTranscriber("https://api.groq.com/openai/v1/", "k", "whisper-large-v3-turbo").transcribe(wav(1), "wav");
  expect(out).toEqual({ text: "hello there" });
  expect(seen?.url).toBe("https://api.groq.com/openai/v1/audio/transcriptions");
  expect(seen?.auth).toBe("Bearer k");
  expect(seen?.form.get("model")).toBe("whisper-large-v3-turbo");
  expect((seen?.form.get("file") as File).name).toBe("recording.wav");
  expect(transcriptionEndpoint("https://x/v1/chat/completions")).toBe("https://x/v1/audio/transcriptions");
});

test("provider failures become short error codes, never the provider's body", async () => {
  globalThis.fetch = (async () => new Response("secret detail", { status: 429 })) as unknown as typeof fetch;
  const err = await new OpenAiCompatibleTranscriber("https://x/v1", "k", "m").transcribe(wav(1), "wav").catch((e) => e);
  expect(err).toBeInstanceOf(ProviderError);
  expect(err.message).toBe("stt_http_429");
  const err2 = await new OpenAiCompatibleImageReader("https://x/v1", "k", "m").readText(TINY_PNG, "image/png").catch((e) => e);
  expect(err2.message).toBe("ocr_http_429");
});

test("the image reader sends a data URL with a fixed copy-only prompt and strips any reasoning block", async () => {
  let body: { model: string; messages: { content: { type: string; text?: string; image_url?: { url: string } }[] }[] } | undefined;
  globalThis.fetch = (async (_u: string, init: RequestInit) => {
    body = JSON.parse(String(init.body));
    return Response.json({ choices: [{ message: { content: "<think>hmm</think>\nINEC postpones election" } }], usage: { total_tokens: 1500 } });
  }) as typeof fetch;
  const out = await new OpenAiCompatibleImageReader("https://x/v1", "k", "qwen").readText(TINY_PNG, "image/png");
  expect(out).toEqual({ text: "INEC postpones election", tokens: 1500 });
  expect(body?.model).toBe("qwen");
  expect(body?.messages[0].content[0].text).toBe(READ_IMAGE_PROMPT);
  expect(body?.messages[0].content[1].image_url?.url.startsWith("data:image/png;base64,")).toBe(true);
});

test("extracted text is normalised and capped like a pasted message, and editing is detected by hash", () => {
  const p = prepareExtractedText("  Hello\u0000   world  ", 8);
  expect(p).toEqual({ text: "Hello wo", truncated: true });
  const ex = { sha256: textSha256("Hello world") };
  expect(textEdited("Hello world", ex)).toBe(false);
  expect(textEdited("Hello world!", ex)).toBe(true);
});

test("GET /api/media says which text features work (demo mode: both, with fixed text)", async () => {
  const res = await capabilities();
  expect(await res.json()).toEqual({ transcribe: true, imageText: true, demo: true });
});

test("a recording's transcript is signed into the receipt, and the report knows it came from the file unedited", async () => {
  const res = await post(wav(2));
  expect(res.status).toBe(200);
  const m = (await res.json()) as MediaReply;
  expect(m.words?.kind).toBe("transcript");
  expect(m.words?.demo).toBe(true);
  expect(m.words?.text.length).toBeGreaterThan(10);
  expect(m.words && m.words.text).toBeTruthy();
  const media = mediaOf(m);
  expect(media.extracted?.sha256).toBe(textSha256(m.words!.text));

  const create = (text: string, med: Media = media) =>
    createInvestigationRoute(
      new Request("https://fakt.example/api/investigations", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": `t-${Math.random()}`, ...ORIGIN },
        body: JSON.stringify({ kind: "text", text, media: med, mediaReceipt: m.receipt }),
      }),
    );
  const ok = await create(m.words!.text);
  expect(ok.status).toBe(202);
  const { id } = (await ok.json()) as { id: string };
  created.push(id);
  const inv = (await (await getInvestigationRoute(new Request(`https://fakt.example/api/investigations/${id}`, { headers: ORIGIN }), { params: Promise.resolve({ id }) })).json()) as { input: { textFrom?: string; textEdited?: boolean } };
  expect(inv.input.textFrom).toBe("transcript");
  expect(inv.input.textEdited).toBe(false);

  const edited = await create(m.words!.text + " Also more words.");
  const eid = ((await edited.json()) as { id: string }).id;
  created.push(eid);
  const inv2 = (await (await getInvestigationRoute(new Request(`https://fakt.example/api/investigations/${eid}`, { headers: ORIGIN }), { params: Promise.resolve({ id: eid }) })).json()) as { input: { textEdited?: boolean } };
  expect(inv2.input.textEdited).toBe(true);

  // A forged transcript hash breaks the receipt.
  const forged = await create("Some other words entirely, long enough.", { ...media, extracted: { ...media.extracted!, sha256: textSha256("Some other words entirely, long enough.") } });
  expect(forged.status).toBe(400);
});

test("a screenshot's words are read only when asked, and the transcript kind cannot be claimed for an image", async () => {
  const plain = (await (await post(TINY_PNG, "")).json()) as MediaReply;
  expect(plain.words).toBeUndefined();
  expect(plain.receipt).toBeTruthy();
  const res = await post(TINY_PNG);
  const m = (await res.json()) as MediaReply;
  expect(m.words?.kind).toBe("image_text");
  const media = mediaOf(m);
  expect(() => parseCreateRequest({ kind: "text", text: "Long enough text here", media: { ...media, extracted: { ...media.extracted!, kind: "transcript" } }, mediaReceipt: m.receipt }, 4000)).toThrow(ValidationError);
  // Without a receipt-backed extracted block, the server never marks text as coming from the file.
  const bare = parseCreateRequest({ kind: "text", text: "Long enough text here", media: { ...media, extracted: undefined }, mediaReceipt: signMediaReceipt({ ...media, extracted: undefined }) }, 4000);
  expect(bare.textFrom).toBeUndefined();
});

test("reading words has its own tight rate limit", async () => {
  const ip = `t-${Math.random()}`;
  const codes: number[] = [];
  for (let i = 0; i < 6; i++) codes.push((await post(TINY_PNG, "?text=1", ip)).status);
  expect(codes.slice(0, 4)).toEqual([200, 200, 200, 200]);
  expect(codes[4]).toBe(429);
});
