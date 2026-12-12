import { officeProperties } from "./zip.ts";
import type { ExternalStatus, FileType, Finding, FindingKind, FindingStrength, Provenance, ProvenanceVerdict } from "../types.ts";

/**
 * Reads the tags a file carries about how it was made. This looks for clues; it proves nothing.
 * A missing tag says nothing (screenshots, chat apps and re-uploads remove tags), and a present
 * tag only says what the file claims about itself. Nothing here leaves the server.
 */

const HEAD_TAIL_BYTES = 131_072;
const MAX_FINDINGS = 12;

type Declared = { kind: FindingKind; strength: FindingStrength; text: string };

/** IPTC and C2PA "digital source type" values, as written in XMP and in Content Credentials. */
const DECLARED: Record<string, Declared> = {
  trainedAlgorithmicMedia: { kind: "ai-declared", strength: "strong", text: "The file declares it was created by an AI model." },
  trainedAlgorithmicData: { kind: "ai-declared", strength: "strong", text: "The file declares it was created from AI-trained data." },
  compositeWithTrainedAlgorithmicMedia: { kind: "ai-declared", strength: "strong", text: "The file declares it was edited or combined using an AI model." },
  compositeSynthetic: { kind: "ai-declared", strength: "moderate", text: "The file declares it contains synthetic elements." },
  algorithmicMedia: { kind: "ai-declared", strength: "moderate", text: "The file declares it was made by an algorithm, not captured by a camera." },
  dataDrivenMedia: { kind: "ai-declared", strength: "moderate", text: "The file declares it was generated from data." },
  digitalCapture: { kind: "camera", strength: "info", text: "The file declares a camera capture. That is a claim inside the file, not proof." },
  computationalCapture: { kind: "camera", strength: "info", text: "The file declares a computational camera capture. That is a claim inside the file, not proof." },
};

const DECLARED_RE = /(?:cv\.iptc\.org\/newscodes|c2pa\.org)\/digitalsourcetype\/([A-Za-z]{3,60})/g;

/** Tool names long enough to be safe to find anywhere in a file's metadata. */
const LONG_TOOLS: [string, RegExp][] = [
  ["Midjourney", /midjourney/i],
  ["DALL\u00b7E", /\bdall[-_ ]?e\b|dall\u00c2?\u00b7e\b/i],
  ["OpenAI", /openai|chatgpt/i],
  ["Stable Diffusion", /stable[ _-]?diffusion|stability\.ai/i],
  ["Adobe Firefly", /adobe[ _-]?firefly/i],
  ["Google AI", /made with google ai|edited with google ai/i],
  ["ComfyUI", /comfyui/i],
  ["AUTOMATIC1111", /automatic1111/i],
  ["NovelAI", /novelai/i],
  ["Ideogram", /ideogram/i],
  ["Leonardo.Ai", /leonardo\.ai/i],
  ["ElevenLabs", /elevenlabs/i],
  ["HeyGen", /heygen/i],
  ["Synthesia", /synthesia/i],
];

/** Short or common names, only trusted where metadata is clearly text, or next to a label such as "Software". */
const SHORT_TOOLS: [string, string][] = [
  ["Sora", "sora"],
  ["Runway", "runway(?:ml)?"],
  ["Kling", "kling"],
  ["Pika", "pika"],
  ["Luma", "luma(?: dream machine| ai)?"],
  ["Flux", "flux(?:\\.1)?|black forest labs"],
  ["Imagen", "imagen"],
  ["Gemini", "gemini"],
  ["Veo", "veo"],
  ["Suno", "suno"],
  ["Udio", "udio"],
  ["D-ID", "d-id"],
];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function latin1(b: Uint8Array): string {
  return Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString("latin1");
}

function xmpBlock(s: string): string {
  const a = s.indexOf("<x:xmpmeta");
  if (a < 0) return "";
  const z = s.indexOf("</x:xmpmeta>", a);
  return s.slice(a, z < 0 ? a + 300_000 : Math.min(z + 12, a + 300_000));
}

function pdfInfo(s: string): string {
  const out: string[] = [];
  for (const m of s.matchAll(/\/(Producer|Creator|CreatorTool)\s*\(([^)\\]{0,200})\)/g)) out.push(`${m[1]}: ${m[2]}`);
  return out.join("\n");
}

/** Only the creating application and custom properties. Author names and titles are left out on purpose, so a person called "Luma" is not read as a tool. */
function officeInfo(props: string): string {
  const out: string[] = [];
  for (const m of props.matchAll(/<(?:Application|Generator)>([^<]{1,200})<\/(?:Application|Generator)>/g)) out.push(`Software: ${m[1]}`);
  for (const m of props.matchAll(/<vt:lpwstr>([^<]{1,200})<\/vt:lpwstr>/g)) out.push(`Custom: ${m[1]}`);
  for (const m of props.matchAll(/<property [^>]*name="([^"]{1,80})"/g)) out.push(`Custom: ${m[1]}`);
  return out.join("\n");
}

const strengthRank: Record<FindingStrength, number> = { strong: 0, moderate: 1, info: 2 };

export function computeVerdict(findings: Finding[]): ProvenanceVerdict {
  if (findings.some((f) => f.strength !== "info")) return "ai_markers";
  if (findings.some((f) => f.kind === "credentials" || f.id.startsWith("ext-c2pa"))) return "credentials_only";
  return "none_found";
}

export function scanProvenance(bytes: Uint8Array, type: FileType): Provenance {
  const isOffice = type === "office";
  const props = isOffice ? officeProperties(bytes) : "";
  const s = isOffice ? props : latin1(bytes);
  const isPdf = type === "pdf";
  const textOnly = isPdf || isOffice;
  const findings: Finding[] = [];
  const add = (f: Finding) => {
    if (findings.length < MAX_FINDINGS && !findings.some((x) => x.id === f.id)) findings.push(f);
  };

  const c2paAt = s.indexOf("c2pa");
  const hasCredentials = !isOffice && (c2paAt >= 0 && s.includes("jumb")) || (type === "png" && s.includes("caBX"));
  if (hasCredentials) {
    add({
      id: "c2pa",
      kind: "credentials",
      strength: "info",
      text: "The file carries Content Credentials (C2PA). FAKT read that they are present but did not verify the signature.",
    });
  }

  for (const m of s.matchAll(DECLARED_RE)) {
    const d = DECLARED[m[1]];
    if (d) add({ id: `declared-${slug(m[1])}`, kind: d.kind, strength: d.strength, text: d.text });
  }

  const xmp = xmpBlock(s);
  const credSlice = c2paAt >= 0 && hasCredentials ? s.slice(Math.max(0, c2paAt - 2_000), c2paAt + 100_000) : "";
  const info = isPdf ? pdfInfo(s) : isOffice ? officeInfo(props) : "";
  const head = textOnly ? "" : s.slice(0, HEAD_TAIL_BYTES);
  const tail = textOnly ? "" : s.slice(-HEAD_TAIL_BYTES);
  // Plain text metadata only. Binary data would trigger short names by chance.
  const textual = [xmp, info].join("\n");
  const anywhere = [textual, credSlice, head, tail].join("\n");

  for (const [name, re] of LONG_TOOLS) {
    if (re.test(anywhere)) add({ id: `tool-${slug(name)}`, kind: "ai-tool", strength: "moderate", text: `The file's metadata names an AI tool: ${name}.` });
  }
  for (const [name, pattern] of SHORT_TOOLS) {
    const bare = new RegExp(`(?:^|[^a-z0-9])(?:${pattern})(?:[^a-z0-9]|$)`, "i");
    const labelled = new RegExp(`(?:software|creatortool|producer|encoder|generator|tool|artist|made with|created (?:by|with)|generated (?:by|with))[^\\n\\r]{0,30}(?:^|[^a-z0-9])(?:${pattern})(?:[^a-z0-9]|$)`, "i");
    if (bare.test(textual) || labelled.test(anywhere)) {
      add({ id: `tool-${slug(name)}`, kind: "ai-tool", strength: "moderate", text: `The file's metadata names an AI tool: ${name}.` });
    }
  }

  if (!textOnly) {
    const settings = `${head}\n${tail}`;
    if (/Steps:\s*\d+,\s*Sampler:/.test(settings)) {
      add({ id: "settings-diffusion", kind: "settings", strength: "strong", text: "The file stores image-generation settings (steps and sampler), which AI image tools write." });
    }
    if (/"class_type"\s*:/.test(settings) && /"inputs"\s*:/.test(settings)) {
      add({ id: "settings-workflow", kind: "settings", strength: "strong", text: "The file stores an AI image workflow, as written by tools like ComfyUI." });
    }
  }

  findings.sort((a, b) => strengthRank[a.strength] - strengthRank[b.strength]);
  return { verdict: computeVerdict(findings), findings, externalStatus: "off" };
}

/** Adds the external detector's findings, or records why it did not run. */
export function withExternal(p: Provenance, status: ExternalStatus, extra: Finding[] = [], model?: string): Provenance {
  const findings = [...p.findings];
  for (const f of extra) if (findings.length < MAX_FINDINGS && !findings.some((x) => x.id === f.id)) findings.push(f);
  findings.sort((a, b) => strengthRank[a.strength] - strengthRank[b.strength]);
  const out: Provenance = { verdict: computeVerdict(findings), findings, externalStatus: status };
  if (model) out.externalModel = model;
  return out;
}

const KINDS = new Set<FindingKind>(["credentials", "ai-declared", "ai-tool", "settings", "camera", "external"]);
const STRENGTHS = new Set<FindingStrength>(["strong", "moderate", "info"]);
const VERDICTS = new Set<ProvenanceVerdict>(["ai_markers", "credentials_only", "none_found"]);
const STATUSES = new Set<ExternalStatus>(["off", "done", "failed", "unsupported", "unavailable"]);
const ID_RE = /^[a-z0-9._-]{1,60}$/;
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

/** Fixed key order, so the same result always signs to the same receipt. */
export function canonicalProvenance(p: Provenance): Provenance {
  const out: Provenance = {
    verdict: p.verdict,
    findings: p.findings.map((f) => ({ id: f.id, kind: f.kind, strength: f.strength, text: f.text })),
    externalStatus: p.externalStatus,
  };
  if (p.externalModel) out.externalModel = p.externalModel;
  return out;
}

/** Strict shape check for provenance sent back by a browser. Returns null for anything unexpected. */
export function parseProvenance(v: unknown): Provenance | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (!Object.keys(o).every((k) => ["verdict", "findings", "externalStatus", "externalModel"].includes(k))) return null;
  if (!VERDICTS.has(o.verdict as ProvenanceVerdict) || !STATUSES.has(o.externalStatus as ExternalStatus)) return null;
  if (!Array.isArray(o.findings) || o.findings.length > MAX_FINDINGS) return null;
  const findings: Finding[] = [];
  for (const raw of o.findings) {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
    const f = raw as Record<string, unknown>;
    if (!Object.keys(f).every((k) => ["id", "kind", "strength", "text"].includes(k))) return null;
    if (typeof f.id !== "string" || !ID_RE.test(f.id)) return null;
    if (!KINDS.has(f.kind as FindingKind) || !STRENGTHS.has(f.strength as FindingStrength)) return null;
    if (typeof f.text !== "string" || f.text.length < 1 || f.text.length > 300 || CONTROL_RE.test(f.text)) return null;
    findings.push({ id: f.id, kind: f.kind as FindingKind, strength: f.strength as FindingStrength, text: f.text });
  }
  const out: Provenance = { verdict: o.verdict as ProvenanceVerdict, findings, externalStatus: o.externalStatus as ExternalStatus };
  if (o.externalModel !== undefined) {
    if (typeof o.externalModel !== "string" || !/^[A-Za-z0-9@._-]{1,60}$/.test(o.externalModel)) return null;
    out.externalModel = o.externalModel;
  }
  return out;
}
