import type { Metadata } from "next";
import { Footer, Header } from "../../components/Chrome.tsx";
import { VerifyForm } from "../../components/VerifyForm.tsx";

export const metadata: Metadata = { title: "Verify a file" };

const STEPS = [
  { title: "Open the report", body: "Reports that include an image show a SHA-256 fingerprint of the file you sent." },
  { title: "Choose the file", body: "Pick the file and the report. The file is read in your browser and is not uploaded." },
  { title: "Compare", body: "If the fingerprints match, the file is unchanged since the report. If not, it was changed or is a different file." },
];

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ report?: string }> }) {
  const { report } = await searchParams;
  return (
    <>
      <Header />
      <main id="main" className="page section">
        <div className="stack-lg">
          <div className="page-head">
            <div className="page-head-copy">
              <p className="kicker">Verify a file</p>
              <h1 className="t-title">Does this file match a report?</h1>
              <p className="t-secondary">
                Every report that includes an image shows its SHA-256 fingerprint. Choose a file and a report to see whether
                they match. This proves the file is unchanged. It does not say whether the picture is genuine.
              </p>
            </div>
          </div>
          <div className="split">
            <div className="panel">
              <VerifyForm initialReport={typeof report === "string" ? report.slice(0, 300) : ""} />
            </div>
            <aside className="stack" aria-label="How verification works">
              {STEPS.map((s, i) => (
                <div key={s.title} className="card">
                  <p className="card-index">{String(i + 1).padStart(2, "0")}</p>
                  <h2 className="t-card-title">{s.title}</h2>
                  <p className="t-secondary">{s.body}</p>
                </div>
              ))}
            </aside>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}