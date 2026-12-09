import type { Metadata } from "next";
import { Footer, Header } from "../../components/Chrome.tsx";
import { VerifyForm } from "../../components/VerifyForm.tsx";

export const metadata: Metadata = { title: "Verify a file" };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ report?: string }> }) {
  const { report } = await searchParams;
  return (
    <>
      <Header />
      <main id="main" className="page reading section">
        <div className="stack-lg">
          <div className="stack">
            <h1 className="t-title">Does this file match a report?</h1>
            <p className="t-secondary">
              Every report that includes an image shows its SHA-256 fingerprint. Choose a file and a report to see whether
              they match. This proves the file is unchanged. It does not say whether the picture is genuine.
            </p>
          </div>
          <VerifyForm initialReport={typeof report === "string" ? report.slice(0, 300) : ""} />
        </div>
      </main>
      <Footer />
    </>
  );
}
