import type { Metadata } from "next";
import { Footer, Header } from "../../../components/Chrome.tsx";
import { ReportView } from "../../../components/ReportView.tsx";

export const metadata: Metadata = { title: "Report", robots: { index: false, follow: false } };

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <>
      <Header />
      <main id="main" className="page section">
        <ReportView id={id} />
      </main>
      <Footer />
    </>
  );
}
