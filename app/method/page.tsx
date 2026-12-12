import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Header } from "../../components/Chrome.tsx";
import { GuaranteeNote } from "../../components/Weighing.tsx";
import { FUTURE_FACTOR, RECENCY, REPEAT_SITE_FACTOR, RULES, TIERS, UNDATED_FACTOR } from "../../lib/pipeline/weigh.ts";
import { REFERENCE_FACTS } from "../../lib/facts/registry.ts";
import { getConfig } from "../../lib/config.ts";

export const metadata: Metadata = { title: "How we weigh evidence" };

const PIPELINE = [
  { who: "AI", title: "Find the claims", body: "A small model pulls out up to three checkable claims and a search query for each." },
  { who: "Code", title: "Collect sources", body: "Web search plus curated reference facts. Links are opened safely and only short excerpts are kept." },
  { who: "AI", title: "Read the sources", body: "The model says whether each source supports, contradicts or only adds context. It cannot add sources." },
  { who: "Code", title: "Weigh and decide", body: "Each source gets a weight. The rules check whether the evidence is strong enough for the label." },
];

export default function MethodPage() {
  const demo = getConfig().mode === "fake";
  const refs = REFERENCE_FACTS.filter((f) => f.demo === demo);
  return (
    <>
      <Header />
      <main id="main" className="page section">
        <div className="stack-lg">
          <div className="page-head">
            <div className="page-head-copy">
              <p className="kicker">Method</p>
              <h1 className="t-title">How FAKT weighs evidence</h1>
              <p className="t-secondary">
                AI alone does not decide a result. The model reads language. Plain, published rules decide how much each source
                counts and whether the evidence is enough. The numbers on this page are the ones the code uses.
              </p>
            </div>
            <ul className="pillnotes" aria-label="At a glance">
              <li className="pillnote">2 steps by AI</li>
              <li className="pillnote">2 steps by code</li>
              <li className="pillnote">Every weight published</li>
            </ul>
          </div>

          <ol className="pipe" aria-label="How a check runs">
            {PIPELINE.map((p, i) => (
              <li key={p.title} className="pipe-step" data-who={p.who}>
                <span className="pipe-who">{String(i + 1).padStart(2, "0")} &middot; {p.who}</span>
                <h2 className="t-card-title">{p.title}</h2>
                <p className="t-secondary">{p.body}</p>
              </li>
            ))}
          </ol>

          <section className="panel" aria-labelledby="tiers">
            <h2 id="tiers" className="t-heading">1. Who published it</h2>
            <p className="t-secondary">The site&rsquo;s address decides its tier. Look-alike addresses on social or blog platforms always count as social.</p>
            <table className="table">
              <thead><tr><th scope="col">Tier</th><th scope="col">Examples</th><th scope="col">Weight</th></tr></thead>
              <tbody>
                {TIERS.map((t) => (
                  <tr key={t.tier}><td><span className="tier" data-tier={t.tier}>{t.name}</span></td><td>{t.examples}</td><td className="num">{t.weight.toFixed(2)}</td></tr>
                ))}
              </tbody>
            </table>
          </section>

          <div className="outcomes outcomes-4">
            <section className="panel" aria-labelledby="recency">
              <h2 id="recency" className="t-heading">2. How recent it is</h2>
              <table className="table">
                <tbody>
                  {RECENCY.map((r) => <tr key={r.text}><td>{r.text}</td><td className="num">&times; {r.factor.toFixed(2)}</td></tr>)}
                  <tr><td>No date</td><td className="num">&times; {UNDATED_FACTOR.toFixed(2)}</td></tr>
                  <tr><td>Dated in the future</td><td className="num">&times; {FUTURE_FACTOR.toFixed(2)}</td></tr>
                </tbody>
              </table>
            </section>
            <section className="panel" aria-labelledby="indep">
              <h2 id="indep" className="t-heading">3. Is it independent</h2>
              <p className="t-secondary">Ten pages from one site are one voice. The second and later pages from the same site count &times; {REPEAT_SITE_FACTOR.toFixed(2)}.</p>
              <p className="t-secondary">A source&rsquo;s weight is tier &times; recency &times; independence.</p>
            </section>
          </div>

          <section className="band band-card" aria-labelledby="rules">
            <p className="kicker">The rules</p>
            <h2 id="rules" className="t-heading">4. Is it enough for the label</h2>
            <ul className="checklist">
              <li><span>
                <strong>Strong:</strong> weight of at least {RULES.strong.min} on one side, the other side at most {Math.round(RULES.strong.maxOpposing * 100)}% of that,
                from {RULES.strong.independent} or more independent sites, one of them an election body, fact-checker or official source.
              </span></li>
              <li><span>
                <strong>Moderate:</strong> weight of at least {RULES.moderate.min}, the other side at most {Math.round(RULES.moderate.maxOpposing * 100)}%, with at
                least one established newsroom or better.
              </span></li>
              <li><span><strong>Limited:</strong> anything less. &ldquo;Supported&rdquo; or &ldquo;Contradicted&rdquo; on limited evidence becomes Inconclusive.</span></li>
              <li>If sources of similar weight point both ways, the result becomes Misleading / Missing Context.</li>
              <li>Every change the rules make to the AI&rsquo;s first answer is shown on the report.</li>
            </ul>
          </section>

          <section className="panel" aria-labelledby="refs">
            <h2 id="refs" className="t-heading">Reference facts</h2>
            <p className="t-secondary reading">
              Short statements copied from official publications, with the link and the date a person last checked them. They are
              matched to claims by keywords, not by AI, and count as official sources.
              {demo ? " This server is in demo mode, so the entries below are made-up examples on .example addresses." : ""}
            </p>
            {refs.length ? (
              <ul className="refs-grid">
                {refs.map((f) => (
                  <li key={f.id} className="card">
                    <p className="t-small">{f.issuer} &middot; reviewed {f.reviewed}</p>
                    <p>{f.statement}</p>
                    <a className="link link-action" href={f.url} target="_blank" rel="noopener noreferrer">Open source<span className="sr-only"> (opens in a new tab)</span></a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="t-secondary">No reference facts are loaded yet. Web sources are still weighed by the rules above.</p>
            )}
          </section>

          <section className="panel" aria-labelledby="signals">
            <h2 id="signals" className="t-heading">Warning signs</h2>
            <p className="t-secondary reading">
              FAKT also flags patterns common in false messages, such as pressure to share, capitals, urgent words and unnamed sources.
              They are shown next to the result as context and never change the label.
            </p>
          </section>

          <section className="stack reading" aria-labelledby="limits">
            <h2 id="limits" className="t-heading">What this cannot do</h2>
            <GuaranteeNote />
            <ul className="checklist">
              <li>A tier is a starting point, not proof. Official sources can be wrong or out of date.</li>
              <li>Search can miss the page that settles a claim. &ldquo;Inconclusive&rdquo; often means exactly that.</li>
              <li>FAKT does not judge whether an image, audio or video is genuine.</li>
            </ul>
            <div className="row">
              <Link className="btn btn-primary" href="/check">Check a claim</Link>
              <Link className="btn btn-secondary" href="/security">Security</Link>
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
