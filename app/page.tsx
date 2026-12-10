import Link from "next/link";
import { Footer, Header } from "../components/Chrome.tsx";
import { LabelGlyph, StanceGlyph } from "../components/Icons.tsx";
import { LABELS, type Label } from "../lib/types.ts";
import { GuaranteeNote } from "../components/Weighing.tsx";
import { TIERS } from "../lib/pipeline/weigh.ts";

const WEIGHTS = TIERS.filter((t) => ["official", "electoral", "news", "social"].includes(t.tier))
  .map((t) => `${t.name.split(" ")[0]} ${t.weight.toFixed(2)}`)
  .join(", ");

const FACTS = [
  { num: "5", title: "Plain labels", body: "Every answer is one of five labels, shown as a word and a shape." },
  { num: "0", title: "Outside scripts", body: "No trackers, ads or third-party code. Check it on the security page." },
  { num: "2", title: "AI calls at most", body: "Weighing and the final checks are ordinary code you can read on the method page." },
];

const STEPS = [
  { title: "Paste or link", body: "Add the message, post or web page you are unsure about. You can attach a screenshot too." },
  { title: "We find sources", body: "FAKT pulls out the claims and looks for official and credible public sources." },
  { title: "You read the evidence", body: "See what supports the claim, what contradicts it, and what is missing, with links and dates." },
];

const CONTEXT = [
  { big: "127", body: "claims were fact-checked across the 2023 elections by the Nigeria Fact-checkers\u2019 Coalition, a collaboration of 12 organisations, in a country with 93 million registered voters." },
  { big: "Hours", body: "before polls opened, an audio recording of former Vice President Atiku Abubakar appearing to discuss rigging went viral. TheCable\u2019s fact-check found it was a deepfake." },
  { big: "27m\u219236m", body: "was the rise in active social media users between the 2019 and 2023 elections, according to the Centre for Democracy and Development." },
  { big: "WhatsApp", body: "was the most used digital tool of the election, and the EU Election Observation Mission documented information migrating rapidly between platforms." },
];

const OUTCOMES: { label: Label; claim: string; why: string }[] = [
  { label: "supported", claim: "Voter registration closes on 30 June at 5pm.", why: "An official notice gives the same deadline, and a second report repeats it." },
  { label: "contradicted", claim: "Polling day has been moved to Friday.", why: "The official calendar keeps the original date. No notice of a change exists." },
  { label: "inconclusive", claim: "A candidate secretly owns twelve printing companies.", why: "We found nothing that confirms or denies it, and we say so instead of guessing." },
];

const SAFE = [
  { title: "Nothing runs from other sites", body: "Fonts and images come from us. A compromised third party cannot run code here." },
  { title: "Links and files are checked first", body: "Private addresses are blocked, and files lose their hidden location data." },
  { title: "Every source is real", body: "A source only appears if we actually retrieved it. Invented citations are dropped." },
];

export default function Home() {
  return (
    <>
      <Header />
      <main id="main">
        <div className="hero-stage">
          <section className="page hero" aria-labelledby="hero-title">
            <div className="hero-grid">
              <div className="hero-copy">
                <p className="eyebrow"><span className="pulse" aria-hidden="true" /> AI4Elections Hackathon 2026</p>
                <h1 id="hero-title" className="t-hero">Check the claim.<br />See the evidence.</h1>
                <p className="t-secondary">
                  FAKT reads a message or link about an election, finds public sources, and shows you what supports it,
                  what contradicts it, and what is missing.
                </p>
                <div className="hero-actions">
                  <Link className="btn btn-primary" href="/check">Check a claim</Link>
                  <a className="btn btn-secondary" href="#how">How it works</a>
                </div>
              </div>

              <aside className="demo" aria-label="Example of a FAKT check">
                <div className="demo-head"><span>Example check</span><span>Sample sources</span></div>
                <p className="demo-claim">&ldquo;Polling day has been moved to Friday. Share with everyone.&rdquo;</p>
                <ol className="demo-steps">
                  <li>Reading the message</li>
                  <li>Finding sources</li>
                  <li>Comparing what they say</li>
                </ol>
                <div className="demo-result">
                  <p className="verdict" data-label="contradicted"><LabelGlyph label="contradicted" /> {LABELS.contradicted}</p>
                  <p>The official calendar keeps the original polling date. No notice of a change was issued.</p>
                  <div className="demo-source">
                    <p className="t-small"><span className="stance" data-stance="contradicts"><StanceGlyph stance="contradicts" /> contradicts</span> <span>Official election calendar</span> <span>12 May</span></p>
                    <p className="excerpt">&ldquo;Polling day remains Saturday 12 September. There has been no change.&rdquo;</p>
                  </div>
                </div>
                <p className="demo-foot">Illustrative report, not a real case. Made-up sources. Real reports link to the pages we actually read.</p>
              </aside>
            </div>
          </section>
        </div>

        <section className="page" aria-label="What FAKT promises">
          <div className="facts">
            {FACTS.map((f) => (
              <div key={f.title} className="fact">
                <p className="fact-num">{f.num}</p>
                <h2 className="t-card-title">{f.title}</h2>
                <p className="t-secondary">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="how" className="band" aria-labelledby="how-title">
          <div className="page section">
            <div className="stack-lg">
              <div className="section-head">
                <p className="kicker">How it works</p>
                <h2 id="how-title" className="t-title">Three steps from a suspicious message to checkable evidence.</h2>
              </div>
              <ol className="band-steps">
                {STEPS.map((s, i) => (
                  <li key={s.title} className="band-step">
                    <span className="band-num t-card-title">{String(i + 1).padStart(2, "0")}</span>
                    <h3 className="t-heading">{s.title}</h3>
                    <p className="t-secondary">{s.body}</p>
                  </li>
                ))}
              </ol>
              <ul className="tags" aria-label="Safeguards">
                <li className="tag">Sources must be retrieved</li>
                <li className="tag">Citations verified</li>
                <li className="tag">SHA-256 fingerprint</li>
                <li className="tag">Metadata removed</li>
                <li className="tag">Never says &ldquo;fake&rdquo; from one signal</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="page section" aria-labelledby="ng-title">
          <div className="stack-lg">
            <div className="section-head">
              <p className="kicker">Why this matters</p>
              <h2 id="ng-title" className="t-title">Nigeria has already seen the consequences.</h2>
            </div>
            <ul className="outcomes outcomes-4">
              {CONTEXT.map((c) => (
                <li key={c.big} className="card">
                  <p className="fact-num">{c.big}</p>
                  <p className="t-secondary">{c.body}</p>
                </li>
              ))}
            </ul>
            <p className="t-small">Sources: Nigeria Fact-checkers&rsquo; Coalition / Dubawa, 2023. TheCable Fact Check, 24 February 2023. Centre for Democracy and Development, Online Operations, 2023. EU Election Observation Mission Nigeria 2023 Final Report.</p>
          </div>
        </section>

        <section className="page section" aria-labelledby="out-title">
          <div className="stack-lg">
            <div className="section-head">
              <p className="kicker">The result</p>
              <h2 id="out-title" className="t-title">Every assessment has evidence behind it.</h2>
              <p className="t-secondary reading">Three examples of what a result looks like. &ldquo;Inconclusive&rdquo; is a real answer, not a failure.</p>
            </div>
            <ul className="outcomes">
              {OUTCOMES.map((o) => (
                <li key={o.label} className="card">
                  <p className="verdict verdict-sm" data-label={o.label}><LabelGlyph label={o.label} size={22} /> {LABELS[o.label]}</p>
                  <p className="t-card-title">{o.claim}</p>
                  <p className="t-secondary">{o.why}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="page section" aria-labelledby="weigh-title">
          <div className="stack-lg">
            <div className="section-head">
              <p className="kicker">Not AI alone</p>
              <h2 id="weigh-title" className="t-title">The AI reads. Published rules decide.</h2>
              <p className="t-secondary reading">
                Each source counts by who published it, how recent it is and whether it is independent. If the weighed evidence is
                too thin for the AI&rsquo;s answer, the rules change it, and the report shows you that they did.
              </p>
            </div>
            <ol className="pipe">
              <li className="pipe-step" data-who="AI"><span className="pipe-who">01 &middot; AI</span><h3 className="t-card-title">Find the claims</h3><p className="t-secondary">Up to three checkable claims per message.</p></li>
              <li className="pipe-step" data-who="Code"><span className="pipe-who">02 &middot; Code</span><h3 className="t-card-title">Collect sources</h3><p className="t-secondary">Web search plus curated reference facts from official publications.</p></li>
              <li className="pipe-step" data-who="AI"><span className="pipe-who">03 &middot; AI</span><h3 className="t-card-title">Read the sources</h3><p className="t-secondary">Which way does each one point? It cannot add sources of its own.</p></li>
              <li className="pipe-step" data-who="Code"><span className="pipe-who">04 &middot; Code</span><h3 className="t-card-title">Weigh and decide</h3><p className="t-secondary">{WEIGHTS}, and more.</p></li>
            </ol>
            <GuaranteeNote className="reading" />
            <div><Link className="btn btn-secondary" href="/method">See every rule and weight</Link></div>
          </div>
        </section>

        <section className="page section" aria-labelledby="safe-title">
          <div className="stack-lg">
            <div className="section-head"><p className="kicker">Security</p><h2 id="safe-title" className="t-title">Built to be safe to use</h2></div>
            <ul className="steps">
              {SAFE.map((s) => (
                <li key={s.title} className="step-card">
                  <h3 className="t-card-title">{s.title}</h3>
                  <p className="t-secondary">{s.body}</p>
                </li>
              ))}
            </ul>
            <div><Link className="btn btn-secondary" href="/security">See how we protect you</Link></div>
          </div>
        </section>

        <section className="page section" aria-labelledby="cta-title">
          <div className="cta-band">
            <h2 id="cta-title" className="t-title">Got a message you are not sure about?</h2>
            <p className="t-secondary">Check it before you share it. It takes a few seconds and needs no account.</p>
            <Link className="btn btn-primary" href="/check">Check a claim</Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
