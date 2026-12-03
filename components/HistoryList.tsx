"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { clearHistory, readHistory, type HistoryItem } from "../lib/client/history.ts";

export function HistoryList() {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [cleared, setCleared] = useState(false);
  const emptyRef = useRef<HTMLParagraphElement>(null);

  // The clear button disappears with the list, so move focus to the message that replaces it.
  useEffect(() => {
    if (cleared) emptyRef.current?.focus();
  }, [cleared]);

  useEffect(() => {
    setItems(readHistory());
  }, []);

  if (items === null) return <p className="t-secondary" aria-busy="true">Loading</p>;

  if (items.length === 0) {
    return (
      <div className="stack-lg">
        <p ref={emptyRef} tabIndex={-1} className="t-secondary">{cleared ? "History cleared. " : ""}Nothing here yet. Your checks will appear here, on this device only.</p>
        <div><Link className="btn btn-primary" href="/check">Check a claim</Link></div>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <ul className="stack">
        {items.map((it) => (
          <li key={it.id}>
            <Link className="card card-link" href={`/report/${it.id}`}>
              <span className="t-card-title">{it.snippet}</span>
              <span className="t-small">
                {it.label ? `${it.label} \u00b7 ` : ""}
                <time dateTime={it.createdAt}>
                  {new Date(it.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                </time>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div>
        <button type="button" className="btn btn-secondary" onClick={() => { clearHistory(); setItems([]); setCleared(true); }}>
          Clear history on this device
        </button>
      </div>
    </div>
  );
}
