import { expect, test } from "bun:test";
import { detectFile, FILE_KIND } from "../lib/security/filetype.ts";
import { canonicalProvenance, computeVerdict, parseProvenance, scanProvenance, withExternal } from "../lib/security/provenance.ts";
import { externalFindings, parseDetectResponse, parseServiceAccount, signServiceJwt, GoogleVerifyAi } from "../lib/providers/verifyai.ts";
import { signMediaReceipt, verifyMediaReceipt } from "../lib/security/upload.ts";
import type { Media } from "../lib/types.ts";

const enc = (s: string) => new TextEncoder().encode(s);
const cat = (...parts: (Uint8Array | number[])[]) => {
  const arrs = parts.map((p) => (p instanceof Uint8Array ? p : new Uint8Array(p)));
  const out = new Uint8Array(arrs.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of arrs) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const xmp = (inner: string) => `<?xpacket begin=""?><x:xmpmeta xmlns:x="adobe:ns:meta/">${inner}</x:xmpmeta><?xpacket end="w"?>`;

test("detects file types by content and groups them by kind", () => {
  expect(detectFile(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
  expect(detectFile(cat(PNG_SIG))).toBe("png");
  expect(detectFile(enc("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
  expect(detectFile(enc("RIFF\0\0\0\0WAVEfmt "))).toBe("wav");
  expect(detectFile(enc("%PDF-1.7\n"))).toBe("pdf");
  expect(detectFile(cat([0, 0, 0, 0x18], enc("ftypisom\0\0\0\0")))).toBe("mp4");
  expect(detectFile(cat([0, 0, 0, 0x18], enc("ftypM4A \0\0\0\0")))).toBe("m4a");
  expect(detectFile(enc("ID3\u0004\0\0\0"))).toBe("mp3");
  expect(detectFile(enc("OggS\0\0\0\0"))).toBe("ogg");
  expect(detectFile(enc("fLaC\0\0\0\0"))).toBe("flac");
  expect(detectFile(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]))).toBe("webm");
  expect(detectFile(enc("<html><script>alert(1)</script>"))).toBeNull();
  expect(detectFile(enc("MZ\u0090\0\u0003\0\0\0"))).toBeNull();
  expect(FILE_KIND.mp4).toBe("video");
  expect(FILE_KIND.flac).toBe("audio");
  expect(FILE_KIND.pdf).toBe("document");
});

test("flags a file that declares itself AI-generated in its XMP", () => {
  const png = cat(PNG_SIG, enc(xmp('<Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType>')));
  const p = scanProvenance(png, "png");
  expect(p.verdict).toBe("ai_markers");
  expect(p.findings[0].strength).toBe("strong");
  expect(p.findings.some((f) => f.id === "declared-trainedalgorithmicmedia")).toBe(true);
  expect(p.externalStatus).toBe("off");
});

test("flags AI editing and algorithmic media at the right strength", () => {
  const edited = scanProvenance(enc(xmp("http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia")), "jpeg");
  expect(edited.findings[0].strength).toBe("strong");
  const algo = scanProvenance(enc(xmp("http://cv.iptc.org/newscodes/digitalsourcetype/algorithmicMedia")), "jpeg");
  expect(algo.verdict).toBe("ai_markers");
  expect(algo.findings[0].strength).toBe("moderate");
});

test("a camera capture claim alone is not an AI marker and is not proof", () => {
  const p = scanProvenance(enc(xmp("http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture")), "jpeg");
  expect(p.verdict).toBe("none_found");
  expect(p.findings[0].kind).toBe("camera");
  expect(p.findings[0].text).toContain("not proof");
});

test("reads Content Credentials presence without claiming they are verified", () => {
  const jpeg = cat([0xff, 0xd8, 0xff, 0xeb], enc("JP\0\0jumb\0\0\0\u0001c2pa\0manifest"));
  const p = scanProvenance(jpeg, "jpeg");
  expect(p.verdict).toBe("credentials_only");
  expect(p.findings[0].id).toBe("c2pa");
  expect(p.findings[0].text).toContain("did not verify");
  const png = scanProvenance(cat(PNG_SIG, [0, 0, 0, 4], enc("caBX"), [1, 2, 3, 4, 0, 0, 0, 0]), "png");
  expect(png.verdict).toBe("credentials_only");
});

test("AI declared inside Content Credentials makes the verdict ai_markers", () => {
  const f = cat([0xff, 0xd8], enc("jumb c2pa digitalSourceType http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"));
  const p = scanProvenance(f, "jpeg");
  expect(p.verdict).toBe("ai_markers");
  expect(p.findings.map((x) => x.id)).toContain("c2pa");
});

test("finds the C2PA digital source type URI used by the C2PA specification", () => {
  const p = scanProvenance(enc(xmp("http://c2pa.org/digitalsourcetype/trainedAlgorithmicMedia")), "mp4");
  expect(p.verdict).toBe("ai_markers");
});

test("finds Stable Diffusion and ComfyUI settings stored in a PNG", () => {
  const a = scanProvenance(cat(PNG_SIG, enc("tEXtparameters\0a cat\nSteps: 20, Sampler: Euler a, CFG scale: 7")), "png");
  expect(a.findings.map((f) => f.id)).toContain("settings-diffusion");
  const b = scanProvenance(cat(PNG_SIG, enc('tEXtprompt\0{"3":{"class_type":"KSampler","inputs":{"seed":1}}}')), "png");
  expect(b.findings.map((f) => f.id)).toContain("settings-workflow");
});

test("names AI tools found in metadata", () => {
  const a = scanProvenance(enc(xmp("<xmp:CreatorTool>Midjourney Bot</xmp:CreatorTool>")), "jpeg");
  expect(a.findings.some((f) => f.id === "tool-midjourney")).toBe(true);
  expect(a.verdict).toBe("ai_markers");
  const b = scanProvenance(enc(xmp("<xmp:CreatorTool>Adobe Firefly</xmp:CreatorTool>")), "png");
  expect(b.findings.some((f) => f.id === "tool-adobe-firefly")).toBe(true);
  const audio = scanProvenance(cat(enc("ID3\u0004\0\0\0\0\0\0TSSE\0\0\0\u0010\0\0\0Made with ElevenLabs")), "mp3");
  expect(audio.findings.some((f) => f.id === "tool-elevenlabs")).toBe(true);
});

test("short tool names only count in plain-text metadata or next to a label", () => {
  const labelled = scanProvenance(cat(enc("ftypisom"), enc("....Software\0Sora Video Engine....")), "mp4");
  expect(labelled.findings.some((f) => f.id === "tool-sora")).toBe(true);
  const stray = scanProvenance(cat(new Uint8Array(2000).fill(0x33), enc("xsorax veo pika luma"), new Uint8Array(2000).fill(0x44)), "mp4");
  expect(stray.findings.length).toBe(0);
});

test("a PDF only reports its own Producer and Creator, not words in its text", () => {
  const body = scanProvenance(enc("%PDF-1.7\n(An article about Midjourney and DALL-E and Stable Diffusion)"), "pdf");
  expect(body.findings.length).toBe(0);
  const info = scanProvenance(enc("%PDF-1.7\n<< /Producer (Adobe Firefly) /Creator (Writer) >>"), "pdf");
  expect(info.findings.some((f) => f.id === "tool-adobe-firefly")).toBe(true);
});

test("a clean file reports none_found and says nothing more", () => {
  const p = scanProvenance(cat(PNG_SIG, new Uint8Array(500)), "png");
  expect(p.verdict).toBe("none_found");
  expect(p.findings).toEqual([]);
});

test("verdict logic: any non-info finding is an AI marker; credentials alone are not", () => {
  expect(computeVerdict([])).toBe("none_found");
  expect(computeVerdict([{ id: "c2pa", kind: "credentials", strength: "info", text: "x" }])).toBe("credentials_only");
  expect(computeVerdict([{ id: "t", kind: "ai-tool", strength: "moderate", text: "x" }])).toBe("ai_markers");
});

test("provenance from a browser is parsed strictly", () => {
  const good = scanProvenance(enc(xmp("http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia")), "jpeg");
  expect(parseProvenance(JSON.parse(JSON.stringify(good)))).toEqual(canonicalProvenance(good));
  const bad = (v: unknown) => expect(parseProvenance(v)).toBeNull();
  bad(null);
  bad([]);
  bad({ ...good, extra: 1 });
  bad({ ...good, verdict: "authentic" });
  bad({ ...good, externalStatus: "maybe" });
  bad({ ...good, findings: [{ id: "A B", kind: "ai-tool", strength: "strong", text: "x" }] });
  bad({ ...good, findings: [{ id: "ok", kind: "verified", strength: "strong", text: "x" }] });
  bad({ ...good, findings: [{ id: "ok", kind: "ai-tool", strength: "strong", text: "bad\u0000text" }] });
  bad({ ...good, findings: Array.from({ length: 13 }, (_, i) => ({ id: `f${i}`, kind: "ai-tool", strength: "info", text: "x" })) });
});

test("the signed receipt covers provenance, so a forged all-clear is rejected", () => {
  const h = "a".repeat(64);
  const ai = scanProvenance(enc(xmp("http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia")), "png");
  const media: Media = { type: "png", sha256: h, cleanedSha256: h, removed: [], provenance: ai };
  const receipt = signMediaReceipt(media, 1000);
  expect(verifyMediaReceipt(media, receipt, 2000)).toBe(true);
  const forged: Media = { ...media, provenance: { verdict: "none_found", findings: [], externalStatus: "off" } };
  expect(verifyMediaReceipt(forged, receipt, 2000)).toBe(false);
  const dropped: Media = { type: "png", sha256: h, cleanedSha256: h, removed: [] };
  expect(verifyMediaReceipt(dropped, receipt, 2000)).toBe(false);
  // Same content with different key order still signs the same way.
  const reordered = { ...media, provenance: { externalStatus: ai.externalStatus, findings: ai.findings, verdict: ai.verdict } } as Media;
  expect(verifyMediaReceipt(reordered, receipt, 2000)).toBe(true);
});

const SAMPLE_RESPONSE = {
  aiGeneratedLikelihood: "HIGH",
  c2pa: [
    {
      outcome: "VALID_MANIFEST",
      manifest: {
        creationTypes: ["PARTLY_GENAI_CREATION"],
        actions: ["EDITED_USING_GENAI_TOOLS"],
        signerOrganization: "Example Org",
        signerCommonName: "Example Signer",
        claimGenerator: "ExampleGenerator/1.0",
        signTime: "2026-08-20T14:22:18Z",
      },
    },
  ],
  responseId: "resp-123",
  modelVersion: "ai-content-detection@001",
};

test("parses Google's Verify AI response into plain-language findings", () => {
  const r = parseDetectResponse(SAMPLE_RESPONSE);
  expect(r.likelihood).toBe("HIGH");
  expect(r.model).toBe("ai-content-detection@001");
  const f = externalFindings(r);
  expect(f.find((x) => x.id === "ext-likelihood")?.strength).toBe("strong");
  expect(f.find((x) => x.id === "ext-c2pa-0")?.text).toContain("Example Org");
  const merged = withExternal(scanProvenance(cat(PNG_SIG, new Uint8Array(10)), "png"), "done", f, r.model);
  expect(merged.verdict).toBe("ai_markers");
  expect(merged.externalStatus).toBe("done");
  expect(merged.externalModel).toBe("ai-content-detection@001");
});

test("a low AI rating is never presented as proof the image is genuine", () => {
  const r = parseDetectResponse({ aiGeneratedLikelihood: "VERY_LOW", c2pa: [{ outcome: "NOT_DETECTED" }], modelVersion: "m@1" });
  const f = externalFindings(r);
  expect(f).toHaveLength(1);
  expect(f[0].strength).toBe("info");
  expect(f[0].text).toContain("does not prove");
  expect(withExternal({ verdict: "none_found", findings: [], externalStatus: "off" }, "done", f).verdict).toBe("none_found");
});

test("Content Credentials results: real capture, invalid and unknown cases", () => {
  const real = externalFindings(parseDetectResponse({ aiGeneratedLikelihood: "VERY_LOW", c2pa: [{ outcome: "VALID_MANIFEST", manifest: { creationTypes: ["REAL_LIFE_CAPTURE"], actions: [], signerOrganization: "Leica Camera AG" } }] }));
  const c2pa = real.find((x) => x.id === "ext-c2pa-0")!;
  expect(c2pa.strength).toBe("info");
  expect(c2pa.text).toContain("not proof");
  const invalid = externalFindings(parseDetectResponse({ aiGeneratedLikelihood: "LOW", c2pa: [{ outcome: "INVALID_MANIFEST" }] }));
  expect(invalid.find((x) => x.id === "ext-c2pa-0")?.strength).toBe("moderate");
  const maybe = externalFindings(parseDetectResponse({ aiGeneratedLikelihood: "LOW", c2pa: [{ outcome: "VALID_MANIFEST", manifest: { creationTypes: ["MEDIA_OF_UNKNOWN_PROVENANCE"], actions: ["CROPPED_USING_TOOLS_POSSIBLY_POWERED_BY_GENAI"] } }] }));
  expect(maybe.find((x) => x.id === "ext-c2pa-0")?.strength).toBe("moderate");
});

test("an odd detector response is bounded and cannot inject text", () => {
  const r = parseDetectResponse({
    aiGeneratedLikelihood: "<script>",
    modelVersion: "x".repeat(500) + "<b>",
    c2pa: [{ outcome: "VALID_MANIFEST<", manifest: { creationTypes: ["bad value", "FULLY_GENAI_CREATION"], actions: [1, "OK_ACTION", "bad action"], signerOrganization: "A\u0000B".repeat(100) } }],
  });
  expect(r.likelihood).toBe("UNSPECIFIED");
  expect(r.model.length).toBeLessThanOrEqual(60);
  expect(r.c2pa[0].outcome).toBe("UNKNOWN");
  expect(r.c2pa[0].creationTypes).toEqual(["FULLY_GENAI_CREATION"]);
  expect(r.c2pa[0].actions).toEqual(["OK_ACTION"]);
  expect(r.c2pa[0].signer!.length).toBeLessThanOrEqual(80);
  expect(r.c2pa[0].signer).not.toMatch(/\u0000/);
  expect(() => parseDetectResponse("nope")).toThrow();
});

test("service account JSON is accepted raw or base64 and rejected when incomplete", () => {
  const json = JSON.stringify({ client_email: "svc@p.iam.gserviceaccount.com", private_key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n" });
  expect(parseServiceAccount(json)?.clientEmail).toBe("svc@p.iam.gserviceaccount.com");
  expect(parseServiceAccount(Buffer.from(json).toString("base64"))?.clientEmail).toBe("svc@p.iam.gserviceaccount.com");
  expect(parseServiceAccount("")).toBeNull();
  expect(parseServiceAccount("{}")).toBeNull();
  expect(parseServiceAccount(JSON.stringify({ client_email: "a", private_key: "not a key" }))).toBeNull();
  expect(parseServiceAccount("not json")).toBeNull();
});

test("the detector signs a real JWT, calls the right URL with the token, and retries a busy response once", async () => {
  const { generateKeyPairSync } = await import("node:crypto");
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const account = { clientEmail: "svc@p.iam.gserviceaccount.com", privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };
  const jwt = signServiceJwt(account, 1_700_000_000);
  expect(jwt.split(".")).toHaveLength(3);
  expect(JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()).scope).toBe("https://www.googleapis.com/auth/cloud-platform");

  const calls: { url: string; auth?: string; project?: string; body?: string }[] = [];
  let detectCalls = 0;
  const fake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url, auth: headers.authorization, project: headers["x-goog-user-project"], body: typeof init?.body === "string" ? init.body : undefined });
    if (url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "tok", expires_in: 3600 });
    detectCalls += 1;
    if (detectCalls === 1) return new Response("busy", { status: 503 });
    return Response.json(SAMPLE_RESPONSE);
  }) as typeof fetch;

  const detector = new GoogleVerifyAi("my-project", account, 5000, fake);
  const result = await detector.detect(new Uint8Array([1, 2, 3]), "image/png");
  expect(result.likelihood).toBe("HIGH");
  const detect = calls.filter((c) => c.url.includes("detectContent"));
  expect(detect).toHaveLength(2);
  expect(detect[0].url).toBe("https://aiplatform.googleapis.com/v1/projects/my-project/locations/global/publishers/google/models/ai-content-detection:detectContent");
  expect(detect[0].auth).toBe("Bearer tok");
  expect(detect[0].project).toBe("my-project");
  expect(JSON.parse(detect[0].body!).content.parts[0].inlineData.mimeType).toBe("image/png");
  expect(calls.filter((c) => c.url.includes("oauth2"))).toHaveLength(1); // token reused
});

test("the detector reports failure instead of guessing when Google rejects the request", async () => {
  const { generateKeyPairSync } = await import("node:crypto");
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const account = { clientEmail: "svc@p.iam.gserviceaccount.com", privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };
  const fake = (async (input: RequestInfo | URL) =>
    String(input).includes("oauth2") ? Response.json({ access_token: "t", expires_in: 3600 }) : new Response("no", { status: 403 })) as typeof fetch;
  await expect(new GoogleVerifyAi("p", account, 5000, fake).detect(new Uint8Array([1]), "image/png")).rejects.toThrow("verify_ai_http_403");
});

import { makeZip } from "./helpers-zip.ts";

const CT = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>';
const docx = (app: string, extra: Record<string, string> = {}) =>
  makeZip({ "[Content_Types].xml": CT, "word/document.xml": "<w:document/>", "docProps/app.xml": `<Properties>${app}</Properties>`, ...extra });

test("recognises Office files by their parts, and refuses other zips", () => {
  expect(detectFile(docx("<Application>Microsoft Office Word</Application>"))).toBe("office");
  expect(detectFile(makeZip({ "notes.txt": "hello" }))).toBeNull();
  expect(detectFile(makeZip({ "[Content_Types].xml": CT, "readme.txt": "x" }))).toBeNull();
  expect(FILE_KIND.office).toBe("document");
});

test("an Office file naming an AI tool as its application is flagged, a Word one is not", () => {
  const ai = scanProvenance(docx("<Application>Adobe Firefly</Application>"), "office");
  expect(ai.verdict).toBe("ai_markers");
  expect(ai.findings.map((f) => f.id)).toContain("tool-adobe-firefly");
  const plain = scanProvenance(docx("<Application>Microsoft Office Word</Application>"), "office");
  expect(plain.verdict).toBe("none_found");
});

test("an Office file's author or body text never counts as a tool name", () => {
  const core = '<cp:coreProperties><dc:creator>Luma</dc:creator><dc:title>Midjourney and Sora</dc:title></cp:coreProperties>';
  const p = scanProvenance(docx("<Application>Microsoft Office Word</Application>", { "docProps/core.xml": core, "word/document.xml": "<w:t>Midjourney</w:t>" }), "office");
  expect(p.verdict).toBe("none_found");
});

test("an AI source-type declaration in custom properties is read from a compressed Office file", () => {
  const custom = '<Properties><property name="src"><vt:lpwstr>http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</vt:lpwstr></property></Properties>';
  const p = scanProvenance(docx("<Application>Word</Application>", { "docProps/custom.xml": custom }), "office");
  expect(p.verdict).toBe("ai_markers");
});

test("stored (uncompressed) entries are read, and an oversized entry cannot blow up memory", () => {
  const stored = makeZip({ "[Content_Types].xml": CT, "xl/workbook.xml": "<w/>", "docProps/app.xml": "<Properties><Application>Runway</Application></Properties>" }, false);
  expect(scanProvenance(stored, "office").verdict).toBe("ai_markers");
  const bomb = makeZip({ "[Content_Types].xml": CT, "word/document.xml": "<w/>", "docProps/app.xml": "A".repeat(5_000_000) });
  expect(() => scanProvenance(bomb, "office")).not.toThrow();
});
