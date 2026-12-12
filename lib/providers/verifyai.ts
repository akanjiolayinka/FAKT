import { createSign } from "node:crypto";
import type { Finding } from "../types.ts";

/**
 * Google Verify AI (images only): an AI-likelihood rating plus a verified read of C2PA Content Credentials.
 * Called with plain fetch. The image leaves our server, so the caller only runs this when the person asks.
 * Access is by Google allowlist. https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/ai-content-detection
 */

export type Likelihood = "VERY_LOW" | "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH" | "UNSPECIFIED";
export type C2paEntry = {
  outcome: string;
  creationTypes: string[];
  actions: string[];
  signer?: string;
  claimGenerator?: string;
  signTime?: string;
};
export type ExternalResult = { likelihood: Likelihood; c2pa: C2paEntry[]; model: string };

const LIKELIHOODS = new Set(["VERY_LOW", "LOW", "MEDIUM", "HIGH", "VERY_HIGH"]);
const ENUM_RE = /^[A-Z0-9_]{1,80}$/;
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/cloud-platform";

function enums(v: unknown, max: number): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && ENUM_RE.test(x)).slice(0, max) : [];
}

function text(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  // eslint-disable-next-line no-control-regex
  const clean = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return clean || undefined;
}

/** Keeps only the fields we use, with every string bounded, so a strange response cannot reach the page. */
export function parseDetectResponse(json: unknown): ExternalResult {
  if (typeof json !== "object" || json === null || Array.isArray(json)) throw new Error("verify_ai_bad_response");
  const o = json as Record<string, unknown>;
  const likelihood = typeof o.aiGeneratedLikelihood === "string" && LIKELIHOODS.has(o.aiGeneratedLikelihood)
    ? (o.aiGeneratedLikelihood as Likelihood)
    : "UNSPECIFIED";
  const c2pa: C2paEntry[] = [];
  if (Array.isArray(o.c2pa)) {
    for (const raw of o.c2pa.slice(0, 4)) {
      if (typeof raw !== "object" || raw === null) continue;
      const e = raw as Record<string, unknown>;
      const outcome = typeof e.outcome === "string" && ENUM_RE.test(e.outcome) ? e.outcome : "UNKNOWN";
      const m = typeof e.manifest === "object" && e.manifest !== null ? (e.manifest as Record<string, unknown>) : {};
      c2pa.push({
        outcome,
        creationTypes: enums(m.creationTypes, 8),
        actions: enums(m.actions, 24),
        signer: text(m.signerOrganization, 80) ?? text(m.signerCommonName, 80),
        claimGenerator: text(m.claimGenerator, 80),
        signTime: text(m.signTime, 40),
      });
    }
  }
  return { likelihood, c2pa, model: text(o.modelVersion, 60)?.replace(/[^A-Za-z0-9@._-]/g, "") || "ai-content-detection" };
}

const GENAI_CREATION = new Set(["FULLY_GENAI_CREATION", "PARTLY_GENAI_CREATION"]);
const MAYBE_GENAI_CREATION = new Set([
  "COMPOSITION_WHICH_MAY_CONTAIN_GENAI_CONTENT",
  "DIGITAL_ART_WHICH_MAY_CONTAIN_GENAI_CONTENT",
  "SCREEN_CAPTURE_WHICH_MAY_CONTAIN_GENAI_CONTENT",
]);
const REAL_CAPTURE = new Set([
  "REAL_LIFE_CAPTURE",
  "REAL_LIFE_CAPTURE_WITH_IN_LINE_NON_GENAI_ENHANCEMENTS",
  "REAL_LIFE_STITCHED_CAPTURE",
]);

/** Turns the detector's answer into plain-language findings. A low rating is never presented as proof of authenticity. */
export function externalFindings(r: ExternalResult): Finding[] {
  const out: Finding[] = [];
  if (r.likelihood === "VERY_HIGH" || r.likelihood === "HIGH") {
    out.push({ id: "ext-likelihood", kind: "external", strength: "strong", text: "Google's detector finds strong signs this image was made or edited by AI." });
  } else if (r.likelihood === "MEDIUM") {
    out.push({ id: "ext-likelihood", kind: "external", strength: "moderate", text: "Google's detector finds mixed signs. The image may be partly AI-edited or heavily styled." });
  } else if (r.likelihood === "LOW" || r.likelihood === "VERY_LOW") {
    out.push({ id: "ext-likelihood", kind: "external", strength: "info", text: "Google's detector found few signs of AI generation. That does not prove the image is genuine." });
  }
  r.c2pa.forEach((e, i) => {
    const id = `ext-c2pa-${i}`;
    const who = e.signer ? ` signed by ${e.signer}` : "";
    if (e.outcome === "INVALID_MANIFEST") {
      out.push({ id, kind: "external", strength: "moderate", text: "Content Credentials were found but failed verification. Treat them as untrusted." });
    } else if (e.outcome === "VALID_MANIFEST") {
      const genAiAction = e.actions.some((a) => /(^|_)USING_GENAI_(TOOLS|FILTERS)$/.test(a));
      const maybeAction = e.actions.some((a) => a.endsWith("POSSIBLY_POWERED_BY_GENAI"));
      if (e.creationTypes.some((c) => GENAI_CREATION.has(c)) || genAiAction) {
        out.push({ id, kind: "external", strength: "strong", text: `Verified Content Credentials${who} say AI was used to make or edit this image.` });
      } else if (e.creationTypes.some((c) => MAYBE_GENAI_CREATION.has(c)) || maybeAction) {
        out.push({ id, kind: "external", strength: "moderate", text: `Verified Content Credentials${who} say this image may contain AI content.` });
      } else if (e.creationTypes.length > 0 && e.creationTypes.every((c) => REAL_CAPTURE.has(c))) {
        out.push({ id, kind: "external", strength: "info", text: `Verified Content Credentials${who} describe a real-life capture. That is what the signer asserts, not proof of the scene.` });
      } else {
        out.push({ id, kind: "external", strength: "info", text: `Verified Content Credentials found${who}. They do not say whether AI was used.` });
      }
    }
  });
  return out;
}

export type ServiceAccount = { clientEmail: string; privateKey: string };

/** Accepts the service account JSON as-is or base64 encoded (easier to hold in one environment variable). */
export function parseServiceAccount(raw: string): ServiceAccount | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let jsonText = trimmed;
  if (!trimmed.startsWith("{")) {
    try {
      jsonText = Buffer.from(trimmed, "base64").toString("utf8");
    } catch {
      return null;
    }
  }
  try {
    const o = JSON.parse(jsonText) as Record<string, unknown>;
    if (typeof o.client_email !== "string" || typeof o.private_key !== "string") return null;
    if (!o.private_key.includes("BEGIN PRIVATE KEY")) return null;
    return { clientEmail: o.client_email, privateKey: o.private_key };
  } catch {
    return null;
  }
}

const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");

export function signServiceJwt(sa: ServiceAccount, nowSeconds: number): string {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: sa.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat: nowSeconds, exp: nowSeconds + 3600 }));
  const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(sa.privateKey);
  return `${header}.${claims}.${b64url(signature)}`;
}

export class GoogleVerifyAi {
  private token = "";
  private tokenExpires = 0;

  constructor(
    private projectId: string,
    private account: ServiceAccount,
    private timeoutMs = 20_000,
    private fetchFn: typeof fetch = fetch,
  ) {}

  private async accessToken(): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    if (this.token && this.tokenExpires - 60 > now) return this.token;
    const res = await this.fetchFn(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signServiceJwt(this.account, now) }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) throw new Error(`verify_ai_auth_${res.status}`);
    const data = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
    if (typeof data.access_token !== "string") throw new Error("verify_ai_auth_bad");
    this.token = data.access_token;
    this.tokenExpires = now + (typeof data.expires_in === "number" ? data.expires_in : 3000);
    return this.token;
  }

  async detect(bytes: Uint8Array, mimeType: string): Promise<ExternalResult> {
    const project = encodeURIComponent(this.projectId);
    const url = `https://aiplatform.googleapis.com/v1/projects/${project}/locations/global/publishers/google/models/ai-content-detection:detectContent`;
    const body = JSON.stringify({ content: { parts: [{ inlineData: { mimeType, data: Buffer.from(bytes).toString("base64") } }] } });
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await this.accessToken();
      const res = await this.fetchFn(url, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "x-goog-user-project": this.projectId, "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (res.ok) return parseDetectResponse(await res.json());
      if (attempt === 0 && (res.status === 429 || res.status === 503 || res.status === 504)) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      throw new Error(`verify_ai_http_${res.status}`);
    }
    throw new Error("verify_ai_failed");
  }
}
