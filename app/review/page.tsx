import type { Metadata } from "next";
import { Footer, Header } from "../../components/Chrome.tsx";
import { ReviewQueue } from "../../components/review/ReviewQueue.tsx";

export const metadata: Metadata = {
  title: "Human review queue",
  robots: { index: false, follow: false },
};

export default function ReviewPage() {
  return (
    <>
      <Header />
      <main id="main" className="page section">
        <div className="stack-lg">
          <div className="page-head">
            <div className="page-head-copy">
              <p className="kicker">Human review</p>
              <h1 className="t-title">Review queue</h1>
              <p className="t-secondary">
                Reports where a reader asked for a person to check, or where the weighing rules flagged thin or adjusted evidence.
              </p>
            </div>
          </div>
          <ReviewQueue />
        </div>
      </main>
      <Footer />
    </>
  );
}
