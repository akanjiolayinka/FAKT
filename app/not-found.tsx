import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Header } from "../components/Chrome.tsx";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <>
      <Header />
      <main id="main" className="page reading section">
        <div className="stack-lg">
          <div className="stack">
            <h1 className="t-title">We could not find that page</h1>
            <p className="t-secondary">The page you are looking for does not exist, or the address is incomplete.</p>
          </div>
          <div className="row">
            <Link className="btn btn-primary" href="/check">Check a claim</Link>
            <Link className="btn btn-secondary" href="/">Go to the homepage</Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
