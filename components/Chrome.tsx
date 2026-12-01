import Link from "next/link";

export function Header() {
  return (
    <header className="page bar">
      <Link className="brand" href="/" aria-label="FAKT home">FAKT</Link>
      <nav className="bar-links" aria-label="Main">
        <Link className="bar-link" href="/history">History</Link>
        <Link className="bar-link" href="/security">Security</Link>
        <Link className="btn btn-primary" href="/check">Check a claim</Link>
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="page footer">
      <p className="reading">
        FAKT is an investigative aid, not an authority. It shows the evidence it found so you can judge for yourself. It is
        an independent project and not an official product of any election authority.
      </p>
    </footer>
  );
}
