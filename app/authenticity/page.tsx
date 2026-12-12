import type { Metadata } from "next";
import { Footer, Header } from "../../components/Chrome.tsx";
import { FileCheck } from "../../components/FileCheck.tsx";
import { IconInfo, IconPartial, IconQuestion } from "../../components/Icons.tsx";
import { SYNTHID_HELP } from "../../components/ProvenanceCard.tsx";

export const metadata: Metadata = { title: "Check a file for AI marks" };

const KINDS = [
  { num: "01", title: "Images", body: "JPEG, PNG, WebP. Google\u2019s AI-image detector is optional." },
  { num: "02", title: "Audio", body: "MP3, WAV, M4A, OGG, FLAC. Tags only." },
  { num: "03", title: "Video", body: "MP4, WebM. Tags only, with a link to Google\u2019s SynthID check." },
  { num: "04", title: "Documents", body: "PDF, DOCX, XLSX, PPTX. Creating app and properties." },
];

const LIMITS = [
  { title: "Tags are clues, not proof", body: "A tag shows what a tool wrote into the file. Anyone can add or remove one." },
  { title: "No tag does not mean real", body: "Screenshots, messaging apps and social platforms strip tags, and not every AI tool adds them." },
  { title: "A tag does not make a claim false", body: "AI is also used to tidy real photos and recordings. FAKT checks the claim against sources separately." },
];

export default function AuthenticityPage() {
  return (
    <>
      <Header />
      <main id="main">
        <div className="hero-stage">
          <section className="page hero" aria-labelledby="file-title">
            <div className="hero-grid">
              <div className="stack-lg">
                <div className="stack">
                  <p className="eyebrow"><span className="pulse" aria-hidden="true" /> File check</p>
                  <h1 id="file-title" className="t-title">Does this file carry AI marks?</h1>
                  <p className="t-secondary">
                    FAKT looks inside an image, recording, video or document for tags and Content Credentials that say it was
                    made or edited with AI, and reports what it finds in plain words.
                  </p>
                </div>
                <div className="panel">
                  <FileCheck />
                </div>
              </div>

              <aside className="demo" aria-label="Example of a file check result">
                <div className="demo-head"><span>Example result</span><span>Made-up file</span></div>
                <p className="t-mono">sample-voice-note.mp3</p>
                <p className="signal" data-signal="ai_markers">
                  <IconPartial size={26} />
                  <span>AI markers found</span>
                </p>
                <ul className="signal-list">
                  <li className="signal-item">
                    <span className="t-small">Possible signal</span>
                    <span>The file&rsquo;s metadata names an AI tool: ElevenLabs.</span>
                  </li>
                  <li className="signal-item">
                    <span className="t-small">For context</span>
                    <span>No Content Credentials were found in this file.</span>
                  </li>
                </ul>
                <p className="demo-foot">Illustrative result, not a real file. A tag is a clue, and a missing tag proves nothing.</p>
              </aside>
            </div>
          </section>
        </div>

        <section className="page section" aria-labelledby="reads-title">
          <div className="stack-lg">
            <div className="section-head">
              <p className="kicker">What it reads</p>
              <h2 id="reads-title" className="t-title">Four kinds of file, checked by what is inside them.</h2>
            </div>
            <ul className="tiles">
              {KINDS.map((k) => (
                <li key={k.title} className="tile tile-start">
                  <span className="t-small">{k.num}</span>
                  <span className="t-card-title">{k.title}</span>
                  <span className="t-secondary">{k.body}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="band" aria-labelledby="limits-title">
          <div className="page section">
            <div className="stack-lg">
              <div className="section-head">
                <p className="kicker">Read it carefully</p>
                <h2 id="limits-title" className="t-title">What this can and cannot tell you.</h2>
              </div>
              <ol className="band-steps">
                {LIMITS.map((l, i) => (
                  <li key={l.title} className="band-step">
                    <span className="band-num t-card-title">{String(i + 1).padStart(2, "0")}</span>
                    <h3 className="t-heading">{l.title}</h3>
                    <p className="t-secondary">{l.body}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section className="page section" aria-labelledby="synthid-title">
          <div className="panel">
            <p className="signal" data-signal="credentials_only">
              <IconInfo size={26} />
              <span id="synthid-title">Watermarks such as SynthID</span>
            </p>
            <p className="t-secondary">
              SynthID is an invisible watermark in Google AI images, audio and video. FAKT can ask Google&rsquo;s detector about
              images when the server is set up for it. FAKT cannot analyse audio or video content, so for those, use Google&rsquo;s
              own checker in the Gemini app.
            </p>
            <p>
              <a className="btn btn-secondary" href={SYNTHID_HELP} target="_blank" rel="noopener noreferrer">
                <IconQuestion size={18} /> Unsure about a video? Check it with SynthID<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
