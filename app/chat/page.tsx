import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Header } from "../../components/Chrome.tsx";
import { ChatChannels } from "./ChatChannels.tsx";

export const metadata: Metadata = { title: "Check by chat" };

const STEPS = [
  {
    title: "Forward a message or voice note",
    body: "Send suspicious election text, a link, or a short voice note (up to 3 minutes) straight from your chat app.",
  },
  {
    title: "Same evidence and weighing rules",
    body: "FAKT runs the same search, official-fact matching, citation verification, and published weighing rules as the website.",
  },
  {
    title: "Read the reply and open the report",
    body: "You get the assessment label, a plain one-line explanation, and a private link to inspect every source and gap yourself.",
  },
];

export default function ChatPage() {
  return (
    <>
      <Header />
      <main id="main">
        <section className="page section" aria-labelledby="chat-title">
          <div className="stack-lg">
            <div className="page-head">
              <div className="page-head-copy">
                <p className="kicker">Messaging</p>
                <h1 id="chat-title" className="t-title">Check a message in Telegram or WhatsApp</h1>
                <p className="t-secondary">
                  Stop rumours where they spread. Send a forwarded claim or short voice note to FAKT and get an evidence-linked reply in seconds.
                </p>
              </div>
              <ul className="pillnotes" aria-label="At a glance">
                <li className="pillnote">Text and voice notes</li>
                <li className="pillnote">Full report link</li>
                <li className="pillnote">Same published rules</li>
              </ul>
            </div>

            <ChatChannels />
          </div>
        </section>

        <section className="band" aria-labelledby="chat-how">
          <div className="page section">
            <div className="stack-lg">
              <div className="section-head">
                <p className="kicker">How it works</p>
                <h2 id="chat-how" className="t-title">Three steps from a forwarded message to checkable evidence.</h2>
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
              <div className="row">
                <Link className="btn btn-secondary" href="/security">How we protect your data</Link>
                <Link className="btn btn-secondary" href="/method">How we weigh evidence</Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
