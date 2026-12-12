import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ProvenanceCard } from "../components/ProvenanceCard.tsx";
import type { Provenance } from "../lib/types.ts";

const render = (p: Provenance) => renderToStaticMarkup(<ProvenanceCard provenance={p} id="t" />);

const ai: Provenance = {
  verdict: "ai_markers",
  externalStatus: "unavailable",
  findings: [{ id: "declared-trainedalgorithmicmedia", kind: "ai-declared", strength: "strong", text: "The file declares it was created by an AI model." }],
};
const clean: Provenance = { verdict: "none_found", findings: [], externalStatus: "off" };
const creds: Provenance = {
  verdict: "credentials_only",
  externalStatus: "done",
  externalModel: "ai-content-detection@001",
  findings: [{ id: "c2pa", kind: "credentials", strength: "info", text: "The file carries Content Credentials (C2PA). FAKT read that they are present but did not verify the signature." }],
};

test("each verdict gets a word, a glyph and a plain lead sentence", () => {
  const a = render(ai);
  expect(a).toContain("AI markers found");
  expect(a).toContain("Strong signal");
  expect(a).toContain("The file declares it was created by an AI model.");
  expect(a).toContain("<svg");
  expect(a).toContain("not set up on this server");
  expect(render(creds)).toContain("Content Credentials found");
  expect(render(creds)).toContain("ai-content-detection@001");
  expect(render(clean)).toContain("No AI markers found");
});

test("the card never calls a file genuine and always states the limits", () => {
  for (const p of [ai, clean, creds]) {
    const html = render(p);
    expect(html).toContain("finding none does not show a file is genuine");
    expect(html.toLowerCase()).not.toContain("authentic");
    expect(html.toLowerCase()).not.toContain("verified as real");
  }
});

test("finding text is rendered as text, not markup", () => {
  const html = render({ ...ai, findings: [{ id: "x", kind: "ai-tool", strength: "moderate", text: '<img src=x onerror="alert(1)">' }] });
  expect(html).not.toContain("<img");
  expect(html).toContain("&lt;img");
});

test("audio and video results link to Google's SynthID check and say FAKT cannot analyse the content", () => {
  for (const kind of ["video", "audio"] as const) {
    const html = renderToStaticMarkup(<ProvenanceCard provenance={clean} id="t" kind={kind} />);
    expect(html).toContain(`Unsure about this ${kind}?`);
    expect(html).toContain('href="https://support.google.com/gemini/answer/16722517"');
    expect(html).toContain('rel="noopener noreferrer"');
  }
  for (const kind of ["image", "document"] as const) {
    expect(renderToStaticMarkup(<ProvenanceCard provenance={clean} id="t" kind={kind} />)).not.toContain("SynthID");
  }
  expect(render(clean)).not.toContain("SynthID");
});
