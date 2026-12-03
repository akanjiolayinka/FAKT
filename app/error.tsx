"use client";

import Link from "next/link";
import { Footer, Header } from "../components/Chrome.tsx";
import { IconAlert } from "../components/Icons.tsx";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <>
      <Header />
      <main id="main" className="page reading section">
        <div className="stack-lg">
          <h1 className="t-title">Something went wrong</h1>
          <div className="callout" role="alert">
            <IconAlert />
            <p>An unexpected error happened on this page. Nothing you submitted was lost on our server; you can try again.</p>
          </div>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={reset}>Try again</button>
            <Link className="btn btn-secondary" href="/">Go to the homepage</Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
