import type { Metadata } from "next";
import { Footer, Header } from "../../components/Chrome.tsx";
import { HistoryList } from "../../components/HistoryList.tsx";

export const metadata: Metadata = { title: "History" };

export default function HistoryPage() {
  return (
    <>
      <Header />
      <main id="main" className="page section">
        <div className="stack-lg reading">
          <div className="stack">
            <h1 className="t-title">Your checks</h1>
            <p className="t-secondary">Saved in this browser only. Clearing it does not delete the reports from our server; delete a report from its own page.</p>
          </div>
          <HistoryList />
        </div>
      </main>
      <Footer />
    </>
  );
}
