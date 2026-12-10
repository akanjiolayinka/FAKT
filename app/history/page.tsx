import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Header } from "../../components/Chrome.tsx";
import { Dashboard } from "../../components/Dashboard.tsx";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <>
      <Header />
      <main id="main" className="page section dash">
        <div className="stack-lg">
          <div className="row-between dash-head">
            <div className="app-head">
              <p className="kicker">Dashboard</p>
              <h1 className="t-title">Your checks</h1>
              <p className="t-secondary reading">Check something new, re-open a report, or see how results add up. Your list is saved in this browser only.</p>
            </div>
            <Link className="btn btn-secondary" href="/check">Full check with link or screenshot</Link>
          </div>
          <Dashboard />
        </div>
      </main>
      <Footer />
    </>
  );
}
