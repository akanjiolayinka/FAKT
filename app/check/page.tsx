import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Header } from "../../components/Chrome.tsx";
import { CheckForm } from "../../components/CheckForm.tsx";
import { IconCheck } from "../../components/Icons.tsx";
import { getConfig } from "../../lib/config.ts";

export const metadata: Metadata = { title: "Check a claim" };

export default function CheckPage() {
  const config = getConfig();
  return (
    <>
      <Header />
      <main id="main" className="page section section-task">
        <div className="stack-lg">
          <div className="page-head">
            <div className="page-head-copy">
              <p className="kicker">Check a claim</p>
              <h1 className="t-title">What do you want to check?</h1>
              <p className="t-secondary">Paste a message or a link. You will get an answer, the reasons, and the sources.</p>
            </div>
            {/* Hidden on a phone so the form starts above the fold; the cards below say the same things */}
            <ul className="pillnotes wide-only" aria-label="What to expect">
              <li className="pillnote"><IconCheck size={14} />No account</li>
              <li className="pillnote"><IconCheck size={14} />Sources you can open</li>
              <li className="pillnote"><IconCheck size={14} />Delete any time</li>
            </ul>
          </div>
          <div className="split">
            <div className="panel"><CheckForm maxChars={config.maxInputChars} maxUploadBytes={config.maxUploadBytes} /></div>
            <aside className="stack" aria-label="What happens next">
              <div className="card">
                <h2 className="t-card-title">What you will get</h2>
                <ul className="checklist">
                  <li>One plain answer, with the reasons.</li>
                  <li>Sources with dates and short quotes you can open.</li>
                  <li>What FAKT could not check.</li>
                </ul>
              </div>
              <div className="card">
                <h2 className="t-card-title">What we do with it</h2>
                <p className="t-secondary">
                  No account. Links are checked before we open them, images lose hidden location data, and you can delete a
                  report at any time.
                </p>
                <Link className="link link-action" href="/security">How we protect you</Link>
              </div>
              <div className="card">
                <h2 className="t-card-title">Have a file instead?</h2>
                <p className="t-secondary">
                  Audio, video, PDF and Office files can be checked for AI tags and Content Credentials.
                </p>
                <Link className="link link-action" href="/authenticity">Check a file for AI marks</Link>
              </div>
            </aside>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}