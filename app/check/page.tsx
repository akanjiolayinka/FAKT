import type { Metadata } from "next";
import { Footer, Header } from "../../components/Chrome.tsx";
import { CheckForm } from "../../components/CheckForm.tsx";
import { getConfig } from "../../lib/config.ts";

export const metadata: Metadata = { title: "Check a claim" };

export default function CheckPage() {
  const maxChars = getConfig().maxInputChars;
  return (
    <>
      <Header />
      <main id="main" className="page reading section">
        <div className="stack-lg">
          <div className="stack">
            <h1 className="t-title">What do you want to check?</h1>
            <p className="t-secondary">Paste a message or a link. You will get an answer, the reasons, and the sources.</p>
          </div>
          <CheckForm maxChars={maxChars} />
        </div>
      </main>
      <Footer />
    </>
  );
}

