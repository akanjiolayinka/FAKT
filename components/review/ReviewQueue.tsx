"use client";

import { useCallback, useEffect, useState } from "react";
import { LABELS, type Label, type Report, type Review } from "../../lib/types.ts";
import { IconAlert, IconCheck, IconExternal, LabelGlyph } from "../Icons.tsx";

const STORAGE_KEY = "fakt:review-token";
const REVIEW_LABELS: readonly Label[] = ["supported", "contradicted", "misleading", "inconclusive"];
const REQUEST_TIMEOUT_MS = 15_000;

type QueueItem = {
  id: string;
  createdAt: string;
  input: { kind: "text" | "url"; text?: string; url?: string };
  report?: Report;
  review?: Review;
};

type Draft = { label: Label; note: string; busy: boolean; error: string };

function formatDate(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function ReviewQueue() {
  const [tokenInput, setTokenInput] = useState("");
  const [token, setToken] = useState("");
  const [items, setItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});

  const loadQueue = useCallback(async (activeToken: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/review", {
        cache: "no-store",
        headers: { Authorization: `Bearer ${activeToken}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const data = (await res.json().catch(() => ({}))) as { items?: QueueItem[]; error?: string };
      if (!res.ok) {
        if (res.status === 401) {
          sessionStorage.removeItem(STORAGE_KEY);
          setToken("");
        }
        setItems([]);
        setError(data.error ?? "We could not load the review queue.");
      } else {
        const list = data.items ?? [];
        setToken(activeToken);
        sessionStorage.setItem(STORAGE_KEY, activeToken);
        setItems(list);
        setDrafts((prev) => {
          const next: Record<string, Draft> = {};
          for (const item of list) {
            const existing = prev[item.id];
            const initialLabel = item.report?.label && REVIEW_LABELS.includes(item.report.label) ? item.report.label : "inconclusive";
            next[item.id] = existing ?? { label: initialLabel, note: "", busy: false, error: "" };
          }
          return next;
        });
      }
    } catch {
      setError("We could not reach FAKT. Check your connection and try again.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) void loadQueue(saved);
    } catch {
      // sessionStorage unavailable
    }
  }, [loadQueue]);

  function signIn(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (!cleaned) {
      setError("Enter the reviewer key to open the queue.");
      return;
    }
    setTokenInput("");
    void loadQueue(cleaned);
  }

  function signOut() {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setToken("");
    setItems([]);
    setDrafts({});
    setError("");
    setNotice("Signed out.");
  }

  function updateDraft(id: string, patch: Partial<Draft>) {
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? { label: "inconclusive", note: "", busy: false, error: "" }), ...patch },
    }));
  }

  async function submitDecision(item: QueueItem, e: React.FormEvent) {
    e.preventDefault();
    const draft = drafts[item.id];
    if (!draft || draft.busy) return;
    const note = draft.note.trim();
    if (note.length < 10) {
      updateDraft(item.id, { error: "Add a short note saying what you checked (at least 10 characters)." });
      return;
    }
    updateDraft(item.id, { busy: true, error: "" });
    try {
      const res = await fetch(`/api/review/${item.id}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ label: draft.label, note }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        updateDraft(item.id, { busy: false, error: data.error ?? "We could not save that decision." });
        return;
      }
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      setNotice(`Decision saved for report ${item.id.slice(0, 8)}.`);
    } catch {
      updateDraft(item.id, { busy: false, error: "We could not reach FAKT. Please try again." });
    }
  }

  if (!token) {
    return (
      <form className="panel reading stack-lg" onSubmit={signIn} noValidate>
        <div className="field">
          <label className="label" htmlFor="review-token">Reviewer key</label>
          <input
            id="review-token"
            className="input"
            type="password"
            autoComplete="off"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            aria-describedby="review-token-help review-token-error"
          />
          <p id="review-token-help" className="help">
            Kept in this browser tab only (sessionStorage) and cleared when you sign out or close the tab.
          </p>
          <div id="review-token-error" role="alert">
            {error ? <p className="error-text"><IconAlert size={18} /> <span>{error}</span></p> : null}
          </div>
        </div>
        <div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? "Opening queue\u2026" : "Open review queue"}
          </button>
        </div>
        <p className="t-small" role="status" aria-live="polite">{notice}</p>
      </form>
    );
  }

  return (
    <div className="stack-lg">
      <div className="row-between">
        <p className="t-secondary">
          {loading ? "Loading queue\u2026" : `${items.length} ${items.length === 1 ? "report" : "reports"} waiting for review.`}
        </p>
        <div className="row">
          <button type="button" className="btn btn-secondary" disabled={loading} onClick={() => { void loadQueue(token); }}>
            Refresh
          </button>
          <button type="button" className="btn btn-secondary" onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>

      <p className="t-small" role="status" aria-live="polite">{notice}</p>
      {error ? <div className="callout" role="alert"><IconAlert /> <p>{error}</p></div> : null}

      {!loading && items.length === 0 ? (
        <div className="panel reading stack">
          <p className="t-card-title">Nothing waiting right now</p>
          <p className="t-secondary">All requested and auto-flagged reports have been reviewed.</p>
        </div>
      ) : (
        <ul className="stack-lg">
          {items.map((item) => {
            const draft = drafts[item.id] ?? { label: "inconclusive" as Label, note: "", busy: false, error: "" };
            const currentLabel = item.report?.label ?? "inconclusive";
            return (
              <li key={item.id} className="card stack">
                <div className="row-between">
                  <p className="t-small">
                    {item.review?.auto ? "Queued automatically" : "Requested by a reader"}
                    {item.review?.requestedAt ? <> · <time dateTime={item.review.requestedAt}>{formatDate(item.review.requestedAt)}</time></> : null}
                  </p>
                  <a className="link link-action" href={`/report/${item.id}`} target="_blank" rel="noopener noreferrer">
                    Open full report <IconExternal />
                  </a>
                </div>
                <p className="verdict verdict-sm" data-label={currentLabel}>
                  <LabelGlyph label={currentLabel} size={16} />
                  <span>{LABELS[currentLabel]}</span>
                </p>
                <p className="t-card-title">{item.report?.summary ?? "Finished report"}</p>
                <p className="sent-text">{item.input.kind === "url" ? item.input.url : item.input.text}</p>

                <form className="stack" onSubmit={(e) => { void submitDecision(item, e); }} noValidate>
                  <div className="field">
                    <label className="label" htmlFor={`label-${item.id}`}>Reviewer label</label>
                    <select
                      id={`label-${item.id}`}
                      className="input"
                      value={draft.label}
                      disabled={draft.busy}
                      onChange={(e) => updateDraft(item.id, { label: e.target.value as Label })}
                    >
                      {REVIEW_LABELS.map((l) => (
                        <option key={l} value={l}>{LABELS[l]}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor={`note-${item.id}`}>What did you check?</label>
                    <textarea
                      id={`note-${item.id}`}
                      className="textarea"
                      value={draft.note}
                      maxLength={500}
                      disabled={draft.busy}
                      placeholder="Explain what you verified and why the label stands or changed (10 to 500 characters)"
                      onChange={(e) => updateDraft(item.id, { note: e.target.value, error: "" })}
                    />
                  </div>
                  {draft.error ? (
                    <p className="error-text" role="alert"><IconAlert size={18} /> <span>{draft.error}</span></p>
                  ) : null}
                  <div>
                    <button type="submit" className="btn btn-primary" disabled={draft.busy}>
                      <IconCheck size={18} /> {draft.busy ? "Saving\u2026" : "Save decision"}
                    </button>
                  </div>
                </form>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
