import type { FileKind, Provenance, ProvenanceVerdict } from "../lib/types.ts";
import { IconInfo, IconPartial, IconQuestion } from "./Icons.tsx";

const HEADLINE: Record<ProvenanceVerdict, string> = {
  ai_markers: "AI markers found",
  credentials_only: "Content Credentials found",
  none_found: "No AI markers found",
};

const LEAD: Record<ProvenanceVerdict, string> = {
  ai_markers: "This file carries tags or signals that point to AI generation or editing. Read them as clues, not proof.",
  credentials_only: "This file carries Content Credentials but no tag that says AI made it. Check who signed it before you rely on it.",
  none_found: "We found no tags in this file that point to AI.",
};

export const SYNTHID_HELP = "https://support.google.com/gemini/answer/16722517";

const STRENGTH = { strong: "Strong signal", moderate: "Possible signal", info: "For context" } as const;

const EXTERNAL_LINE: Record<Provenance["externalStatus"], string> = {
  off: "",
  done: "Google's AI-image detector also checked this file.",
  failed: "Google's detector could not be reached, so only the tags above were read.",
  unsupported: "Google's detector checks images only, so only the tags above were read.",
  unavailable: "Google's detector is not set up on this server, so only the tags above were read.",
};

function Glyph({ verdict }: { verdict: ProvenanceVerdict }) {
  if (verdict === "ai_markers") return <IconPartial size={26} />;
  if (verdict === "credentials_only") return <IconInfo size={26} />;
  return <IconQuestion size={26} />;
}

/**
 * Shows what a file's own tags say about how it was made. It never says a file is genuine: a missing
 * tag proves nothing, and a present tag only shows what a tool wrote into the file.
 */
export function ProvenanceCard({ provenance, id, heading = "Origin tags", kind }: { provenance: Provenance; id: string; heading?: string; kind?: FileKind }) {
  const titleId = `${id}-title`;
  const external = EXTERNAL_LINE[provenance.externalStatus];
  return (
    <section className="stack" aria-labelledby={titleId} data-provenance={provenance.verdict}>
      <h2 id={titleId} className="t-card-title">{heading}</h2>
      <p className="signal" data-signal={provenance.verdict}>
        <Glyph verdict={provenance.verdict} />
        <span>{HEADLINE[provenance.verdict]}</span>
      </p>
      <p>{LEAD[provenance.verdict]}</p>
      {provenance.findings.length > 0 ? (
        <ul className="signal-list">
          {provenance.findings.map((f) => (
            <li key={f.id} className="signal-item">
              <span className="t-small">{STRENGTH[f.strength]}</span>
              <span>{f.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {external ? <p className="t-small">{external}{provenance.externalModel ? ` (${provenance.externalModel})` : ""}</p> : null}
      {kind === "video" || kind === "audio" ? (
        <p className="t-secondary">
          Unsure about this {kind}? FAKT cannot analyse {kind} content, only the tags inside the file.{" "}
          <a className="link" href={SYNTHID_HELP} target="_blank" rel="noopener noreferrer">
            Check it for a SynthID watermark with Google<span className="sr-only"> (opens in a new tab)</span>
          </a>
          . It finds the watermark in media made with Google AI tools only.
        </p>
      ) : null}
      <p className="t-secondary">
        Tags are easy to remove. Screenshots, messaging apps and re-uploads strip them, and not every AI tool adds them, so
        finding none does not show a file is genuine. Finding one does not make what it shows false.
      </p>
    </section>
  );
}
