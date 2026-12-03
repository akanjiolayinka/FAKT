import Link from "next/link";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { Footer, Header } from "../components/Chrome.tsx";

const STEPS = [
  { title: "Paste or link", body: "Add the message, post or web page you are unsure about." },
  { title: "We find sources", body: "FAKT pulls out the claims and looks for official and credible public sources." },
  { title: "You read the evidence", body: "See what supports the claim, what contradicts it, and what is missing, with links." },
];

const SAFE = [
  { title: "Nothing runs from other sites", body: "No trackers, no ads, no outside scripts. Fonts and images come from us." },
  { title: "Links and files are checked first", body: "Private addresses are blocked, and files lose their hidden location data." },
  { title: "Every source is real", body: "A source only appears if we actually retrieved it. Invented citations are dropped." },
];

function heroCredit(): string {
  try {
    return readFileSync(path.join(process.cwd(), "public", "images", "CREDIT.txt"), "utf8").trim();
  } catch {
    return "";
  }
}

export default function Home() {
  const hasPhoto = existsSync(path.join(process.cwd(), "public", "images", "hero.jpg"));
  const credit = hasPhoto ? heroCredit() : "";
  return (
    <>
      <Header />
      <main id="main">
        <section className="page hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <h1 id="hero-title" className="t-hero">Check the claim.<br />See the evidence.</h1>
            <p className="t-secondary">
              FAKT reads a message or link about an election, finds public sources, and shows you what supports it, what
              contradicts it, and what is missing.
            </p>
            <div className="hero-actions">
              <Link className="btn btn-primary" href="/check">Check a claim</Link>
              <a className="btn btn-secondary" href="#how">How it works</a>
            </div>
          </div>
          {hasPhoto ? (
            <figure className="photo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/hero.jpg" alt="People queuing to vote at a polling station" width={1600} height={900} />
              {credit ? <figcaption className="credit">{credit}</figcaption> : null}
            </figure>
          ) : null}
        </section>

        <section id="how" className="page section" aria-labelledby="how-title">
          <div className="section-head"><h2 id="how-title" className="t-title">How it works</h2></div>
          <ol className="steps">
            {STEPS.map((s) => (
              <li key={s.title} className="item">
                <h3 className="t-heading">{s.title}</h3>
                <p className="t-secondary">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="page section" aria-labelledby="safe-title">
          <div className="stack-lg">
            <div className="section-head"><h2 id="safe-title" className="t-title">Built to be safe to use</h2></div>
            <ul className="steps">
              {SAFE.map((s) => (
                <li key={s.title} className="item">
                  <h3 className="t-heading">{s.title}</h3>
                  <p className="t-secondary">{s.body}</p>
                </li>
              ))}
            </ul>
            <div><Link className="btn btn-secondary" href="/security">See how we protect you</Link></div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

