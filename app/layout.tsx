import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "../design/tokens.css";
import "../design/kit.css";

// Pages render per request so every response carries its own CSP nonce.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "FAKT: check the claim, see the evidence", template: "%s | FAKT" },
  description: "FAKT checks electoral claims against public sources and shows you the evidence, so you can decide before you share.",
  referrer: "no-referrer",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f7f5",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preload" href="/fonts/inter-latin-wght.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/space-grotesk-latin-wght.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        {children}
      </body>
    </html>
  );
}
