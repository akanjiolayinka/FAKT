"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconShield } from "./Icons.tsx";

function current(pathname: string | null, href: string): "page" | undefined {
  return pathname === href ? "page" : undefined;
}

export function Header() {
  const pathname = usePathname();
  return (
    <header className="page bar">
      <Link className="brand" href="/" aria-label="FAKT home"><span className="brand-mark"><IconShield size={28} />FAKT</span></Link>
      <nav className="bar-links" aria-label="Main">
        <Link className="bar-link" href="/history" aria-current={current(pathname, "/history")}>Dashboard</Link>
        <Link className="bar-link" href="/authenticity" aria-current={current(pathname, "/authenticity")}>File check</Link>
        <Link className="bar-link" href="/method" aria-current={current(pathname, "/method")}>Method</Link>
        <Link className="bar-link" href="/security" aria-current={current(pathname, "/security")}>Security</Link>
        {/* The check page already has its own primary submit button, so the header CTA would be redundant there. */}
        {pathname !== "/check" ? <Link className="btn btn-primary" href="/check">Check a claim</Link> : null}
      </nav>
    </header>
  );
}

export function Footer() {
  const pathname = usePathname();
  return (
    <footer className="page footer">
      {/* History and Security are hidden from the top bar on a phone, so they stay reachable here */}
      <nav aria-label="More">
        <ul className="footer-links">
          <li><Link href="/check" aria-current={current(pathname, "/check")}>Check a claim</Link></li>
          <li><Link href="/history" aria-current={current(pathname, "/history")}>Dashboard</Link></li>
          <li><Link href="/authenticity" aria-current={current(pathname, "/authenticity")}>Check a file for AI marks</Link></li>
          <li><Link href="/verify" aria-current={current(pathname, "/verify")}>Verify a file</Link></li>
          <li><Link href="/method" aria-current={current(pathname, "/method")}>How we weigh evidence</Link></li>
          <li><Link href="/security" aria-current={current(pathname, "/security")}>Security</Link></li>
        </ul>
      </nav>
      <p className="reading">
        FAKT is an investigative aid, not an authority, and no result is a guarantee. It shows the evidence it found and how it was weighed, so you can judge for yourself. It is
        an independent project and not an official product of any election authority.
      </p>
    </footer>
  );
}
