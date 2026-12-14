import type { Metadata } from "next";
import { headers } from "next/headers";
import { Footer, Header } from "../../components/Chrome.tsx";
import { getConfig } from "../../lib/config.ts";
import { buildSecurityHeaders } from "../../lib/security/headers.ts";

export const metadata: Metadata = { title: "Security" };

const PRACTICES = [
  { title: "Nothing loads from other sites", body: "No trackers, ads, analytics or outside fonts. Our content security policy blocks every outside origin, so a compromised third party cannot run code here." },
  { title: "Links are checked before we open them", body: "We only open public web pages, using standard web ports only. Private, internal and cloud-metadata addresses are blocked, redirects are re-checked, and downloads are limited in size and time." },
  { title: "Files are checked, fingerprinted and not kept", body: "Uploads are identified by their content, not their name. Images have hidden data such as GPS location removed. Short recordings are fingerprinted and their length read; by default the sound and picture are not examined. Every submission gets a SHA-256 fingerprint so a report can be matched to the exact file later, and the file itself is never saved." },
  { title: "Reading words from a file is opt-in", body: "Only when you press the button to get the words from a file are recordings or screenshots sent to our speech-to-text and image-reading provider (currently Groq, set by the operator). Recordings are sent as they are, including any hidden location details, while screenshots are cleaned of hidden details first. The provider is asked not to keep them under its API terms, and FAKT stores only the text you check, like any message." },
  { title: "AI marks are read, not guessed", body: "Files are scanned in memory for AI tags and Content Credentials, then discarded. Tags are clues, never proof, and a file only goes to Google's AI-image detector if the server is set up for it and you tick the box." },
  { title: "Every source is real", body: "A source only appears in a report if we actually retrieved it. If the AI cites something we did not find, it is dropped. Pages we read are treated as data, never as instructions." },
  { title: "Reports are private by default", body: "Report links are long and random. You can delete a report at any time and it is removed from our server." },
  { title: "We keep very little", body: "No account is needed. Logs hold timings and error codes, never what you submitted." },
];

export default async function SecurityPage() {
  const h = await headers();
  const live = h.get("content-security-policy") ?? "";
  const shown = buildSecurityHeaders({ nonce: "NONCE", dev: false });
  const csp = (live || shown["Content-Security-Policy"]).replace(/'nonce-[^']+'/g, "'nonce-\u2026'");
  const rest = Object.entries(shown).filter(([k]) => k !== "Content-Security-Policy");
  const days = getConfig().retentionDays;

  return (
    <>
      <Header />
      <main id="main" className="page section">
        <div className="stack-lg">
          <div className="page-head">
            <div className="page-head-copy">
              <p className="kicker">Security</p>
              <h1 className="t-title">How FAKT keeps you safe</h1>
              <p className="t-secondary">
                A tool for checking sensitive election claims should be safe to use. This is what we do, and you can verify
                the headers below in your browser tools.
              </p>
            </div>
            <ul className="pillnotes" aria-label="At a glance">
              <li className="pillnote">0 outside scripts</li>
              <li className="pillnote">Kept for {days} days at most</li>
              <li className="pillnote">Delete any time</li>
            </ul>
          </div>

          <ul className="outcomes-wide">
            {PRACTICES.map((p, i) => (
              <li key={p.title} className="card">
                <p className="card-index">{String(i + 1).padStart(2, "0")}</p>
                <h2 className="t-card-title">{p.title}</h2>
                <p className="t-secondary">{p.body}</p>
              </li>
            ))}
            <li className="card">
              <p className="card-index">{String(PRACTICES.length + 1).padStart(2, "0")}</p>
              <h2 className="t-card-title">How long we keep things</h2>
              <p className="t-secondary">
                Reports and what you submitted are deleted automatically after {days} days, or sooner if you delete them. Your
                history list is stored only in this browser.
              </p>
            </li>
          </ul>

          <section className="band band-card" aria-labelledby="headers">
            <h2 id="headers" className="t-heading">What your browser received</h2>
            <p className="t-secondary">
              {live
                ? "The content security policy below is read live from this request, with the one-time nonce hidden. All other headers show the configured values from our server settings."
                : "All headers below show the configured values from our server settings."}
            </p>
            <dl className="kv">
              <div className="kv-wide">
                <dt className="t-small">Content security policy for this page</dt>
                <dd className="t-mono">{csp}</dd>
              </div>
              {rest.map(([k, v]) => (
                <div key={k}>
                  <dt className="t-small">{k}</dt>
                  <dd className="t-mono">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
