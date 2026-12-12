import type { Metadata } from "next";
import { Footer, Header } from "../../components/Chrome.tsx";
import { FileCheck } from "../../components/FileCheck.tsx";

export const metadata: Metadata = { title: "Check a file for AI marks" };

const LIMITS = [
  { title: "Tags are clues, not proof", body: "A tag shows what a tool wrote into the file. Anyone can add or remove one." },
  { title: "No tag does not mean real", body: "Screenshots, messaging apps and social platforms strip tags, and not every AI tool adds them." },
  { title: "A tag does not make a claim false", body: "AI is also used to tidy real photos and recordings. FAKT checks the claim against sources separately." },
];

export default function AuthenticityPage() {
  return (
    <>
      <Header />
      <main id="main" className="page reading section">
        <div className="stack-lg">
          <div className="stack">
            <h1 className="t-title">Check a file for AI marks</h1>
            <p className="t-secondary">
              Look inside an image, audio clip, video, PDF or Office document (DOCX, XLSX, PPTX) for tags and Content Credentials that say it was made or edited
              with AI. FAKT reads the tags it finds and reports them plainly.
            </p>
          </div>

          <FileCheck />

          <section className="stack-lg" aria-labelledby="limits-title">
            <h2 id="limits-title" className="t-heading">What this can and cannot tell you</h2>
            <ul className="stack-lg">
              {LIMITS.map((l) => (
                <li key={l.title} className="item">
                  <h3 className="t-card-title">{l.title}</h3>
                  <p className="t-secondary">{l.body}</p>
                </li>
              ))}
              <li className="item">
                <h3 className="t-card-title">Watermarks such as SynthID</h3>
                <p className="t-secondary">
                  SynthID is an invisible watermark in Google AI images, audio and video. FAKT can ask Google&rsquo;s detector about
                  images when the server is set up for it. For audio and video, use Google&rsquo;s own checker in the Gemini app
                  (<a className="link" href="https://support.google.com/gemini/answer/16722517" target="_blank" rel="noopener noreferrer">how to verify AI-generated media<span className="sr-only"> (opens in a new tab)</span></a>).
                </p>
              </li>
            </ul>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
