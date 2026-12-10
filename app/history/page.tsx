import type { Metadata } from "next";
import { Footer, Header } from "../../components/Chrome.tsx";
import { Dashboard } from "../../components/Dashboard.tsx";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <>
      <Header />
      <main id="main" className="page section dash">
        <Dashboard />
      </main>
      <Footer />
    </>
  );
}
