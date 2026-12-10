"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LABELS, type Claim, type Media, type Report, type Status, type Step } from "../lib/types.ts";
import { IconAlert, IconCheck, IconClose, IconDot, IconExternal, IconInfo, IconRing, LabelGlyph, StanceGlyph } from "./Icons.tsx";
import { getDeleteToken, removeHistory, updateHistoryLabel } from "../lib/client/history.ts";

type View = {
  id: string;
  createdAt: string;
  status: Status;
  step: Step;
  error?: string;
  input: { kind: "text" | "url"; text?: string; url?: string; truncated: boolean; media?: Media };
  sha256: string;
  claims: Claim[];
  report?: Report;
  tokens?: number; // only present when the server is running in dev mode
};

const STEPS: { key: Step; text: string }[] = [
  { key: "reading", text: "Reading what you sent" },
  { key: "sources", text: "Finding public sources" },
  { key: "comparing", text: "Comparing the claims with the evidence" },
];

const STANCE_WORD = { supports: "Supports", contradicts: "Contradicts", context: "Adds context" } as const;
const POLL_INTERVAL_MS = 1500;
const POLL_TIMEOUT_MS = 90_000;
const REQUEST_TIMEOUT_MS = 15_000;

function timeoutMessage(e: unknown, fallback: string): string {
  return e instanceof DOMException && e.name === "TimeoutError" ? "That took too long. Please try again." : fallback;
}

function formatDate(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function ReportView({ id }: { id: string }) {
  const router = useRouter();
  const [view, setView] = useState<View | null>(null);
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");
  const [timedOut, setTimedOut] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleteToken, setDeleteToken] = useState<string | undefined>(undefined);
  const dialogRef = useRef<HTMLDialogElement>(null);

  // Read after mount, like HistoryList: the server render has no localStorage, so this
  // starts undefined and fills in client-side without causing a hydration mismatch.
  useEffect(() => {
    setDeleteToken(getDeleteToken(id));
  }, [id]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/investigations/${id}`, { cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      const data = (await res.json()) as View & { error?: string };
      if (!res.ok) {
        setProblem(data.error ?? "We could not load that report.");
        return "stop";
      }
      setView(data);
      return data.status === "running" ? "continue" : "stop";
    } catch (e) {
      setProblem(timeoutMessage(e, "We could not reach FAKT. Check your connection."));
      return "stop";
    }
  }, [id]);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const deadline = Date.now() + POLL_TIMEOUT_MS;
    const tick = async () => {
      const next = await load();
      if (!alive) return;
      if (next === "continue") {
        if (Date.now() >= deadline) {
          setTimedOut(true);
          return;
        }
        timer = setTimeout(tick, POLL_INTERVAL_MS);
      }
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [load]);

  useEffect(() => {
    if (view?.report) updateHistoryLabel(view.id, LABELS[view.report.label]);
  }, [view?.id, view?.report]);

  // Clears the live region first so a repeated announcement (e.g. copying twice in a row)
  // is still a DOM change screen readers pick up, not a no-op.
  function announce(message: string) {
    setNotice("");
    requestAnimationFrame(() => setNotice(message));
  }

  async function copySummary() {
    if (!view?.report) return;
    const text = `${LABELS[view.report.label]}: ${view.report.summary}\n${window.location.href}`;
    try {
      await navigator.clipboard.writeText(text);
      announce("Summary copied.");
    } catch {
      announce("Copy is not available here. Copy the page address instead.");
    }
  }

  async function copyHash() {
    if (!view) return;
    try {
      await navigator.clipboard.writeText(view.sha256);
      announce("Fingerprint copied.");
    } catch {
      announce("Copy is not available here.");
    }
  }

  function openDelete() {
    setDeleteError("");
    dialogRef.current?.showModal();
  }

  async function remove() {
    setDeleting(true);
    setDeleteError("");
    try {
      const res = await fetch(`/api/investigations/${id}`, {
        method: "DELETE",
        headers: deleteToken ? { "X-Delete-Token": deleteToken } : {},
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (res.ok) {
        removeHistory(id);
        router.push("/check");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setDeleteError(data.error ?? "We could not delete that report. Please try again.");
    } catch (e) {
      setDeleteError(timeoutMessage(e, "We could not reach FAKT. Check your connection and try again."));
    } finally {
      setDeleting(false);
    }
  }

  // One polite region that survives every state below, so a screen reader hears when the check ends.
  const announcement = problem
    ? ""
    : view?.status === "running" || !view
      ? ""
      : view.report
        ? `Report ready. ${LABELS[view.report.label]}.`
        : "The check could not finish.";
  const live = <p className="sr-only" role="status" aria-live="polite">{announcement}</p>;
  // Same position in every state, so React keeps the one live node instead of remounting it.
  const wrap = (node: React.ReactNode) => <>{node}{live}</>;

  if (problem) {
    return wrap(
      <div className="stack-lg reading">
        <h1 className="t-title">We could not show this report</h1>
        <div className="callout" role="alert"><IconAlert /> <p>{problem}</p></div>
        <div><Link className="btn btn-primary" href="/check">Check something else</Link></div>
      </div>
    );
  }

  if (!view) {
    return wrap(
      <div className="panel reading running" aria-busy="true">
        <p className="kicker"><span className="pulse" aria-hidden="true" /> Working</p>
        <h1 className="t-title">Loading your report</h1>
      </div>
    );
  }

  if (view.status === "running" && timedOut) {
    return wrap(
      <div className="stack-lg reading">
        <h1 className="t-title">This is taking longer than expected</h1>
        <p className="t-secondary">Your check is still running. It is taking longer than usual, so something may be stuck.</p>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button>
          <Link className="btn btn-secondary" href="/check">Check something else</Link>
        </div>
      </div>
    );
  }

  if (view.status === "running") {
    const activeIndex = STEPS.findIndex((s) => s.key === view.step);
    return wrap(
      <div className="panel reading running">
        <p className="kicker"><span className="pulse" aria-hidden="true" /> Checking now</p>
        <h1 className="t-title">Checking your message</h1>
        <p className="t-secondary">This usually takes less than a minute. You can leave this page open.</p>
        <ol className="progress" aria-live="polite" aria-label="Progress">
          {STEPS.map((s, i) => {
            const state = i < activeIndex ? "done" : i === activeIndex ? "active" : "waiting";
            return (
              <li key={s.key} data-state={state}>
                {state === "done" ? <IconCheck size={20} /> : state === "active" ? <IconDot /> : <IconRing />}
                <span>{s.text}{state === "done" ? " (done)" : state === "active" ? " (in progress)" : ""}</span>
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  if (view.status === "error" || !view.report) {
    return wrap(
      <div className="stack-lg reading">
        <h1 className="t-title">We could not finish this check</h1>
        <div className="callout" role="alert"><IconAlert /> <p>{view.error ?? "Something went wrong. Please try again."}</p></div>
        <div className="row">
          <Link className="btn btn-primary" href="/check">Try again</Link>
        </div>
      </div>
    );
  }

  const r = view.report;
  const claimText = new Map(view.claims.map((c) => [c.id, c.text]));
  const checkedOn = formatDate(r.checkedAt);

  const allEvidence = r.perClaim.flatMap((pc) => pc.evidence);
  const nSupport = allEvidence.filter((e) => e.stance === "supports").length;
  const nContra = allEvidence.filter((e) => e.stance === "contradicts").length;

  return wrap(
    <article className="stack-lg">
      <header className="panel report-head" data-label={r.label}>
        <div className="row-between">
          <p className="kicker">Assessment</p>
          <p className="t-small">Checked <time dateTime={r.checkedAt}>{checkedOn}</time></p>
        </div>
        <p className="verdict" data-label={r.label}>
          <LabelGlyph label={r.label} size={20} />
          <span>{LABELS[r.label]}</span>
        </p>
        <h1 className="t-title reading">{r.summary}</h1>
        <section className="stack reading" aria-labelledby="why">
          <h2 id="why" className="t-card-title">Why</h2>
          <p>{r.explanation}</p>
        </section>
        <ul className="report-stats" aria-label="What this report is based on">
          <li><span className="tile-num">{r.perClaim.length}</span><span className="t-small">{r.perClaim.length === 1 ? "claim checked" : "claims checked"}</span></li>
          <li><span className="tile-num">{allEvidence.length}</span><span className="t-small">verified sources</span></li>
          <li data-stance="supports"><span className="tile-num">{nSupport}</span><span className="t-small">support it</span></li>
          <li data-stance="contradicts"><span className="tile-num">{nContra}</span><span className="t-small">contradict it</span></li>
        </ul>
        <div className="row" role="group" aria-label="Report actions">
          <button type="button" className="btn btn-primary" onClick={copySummary}>Copy summary</button>
          <Link className="btn btn-secondary" href="/check">Check another</Link>
        </div>
        <p className="t-small" role="status" aria-live="polite">{notice}</p>
      </header>

      {r.demo ? (
        <div className="callout" role="note">
          <IconInfo />
          <p>Demo result. The sources below are made-up examples used to show how FAKT works, not real institutions.</p>
        </div>
      ) : null}

      <div className="dash-grid">
        <div className="stack-lg">
          <section className="stack" aria-labelledby="evidence">
            <h2 id="evidence" className="t-heading">Evidence</h2>
            {r.perClaim.map((pc, i) => (
              <div className="card claim-card" data-label={pc.label} key={pc.claimId}>
                <p className="t-small">Claim {i + 1}</p>
                <h3 className="t-card-title">{claimText.get(pc.claimId) ?? "Claim"}</h3>
                <p className="verdict verdict-sm" data-label={pc.label}>
                  <LabelGlyph label={pc.label} size={16} />
                  <span>{LABELS[pc.label]}</span>
                </p>
                <p className="t-secondary">{pc.note}</p>
                {pc.evidence.length === 0 ? (
                  <p className="t-small">No verified sources for this claim.</p>
                ) : (
                  <ul className="list-divided">
                    {pc.evidence.map((e) => (
                      <li key={e.url} className="evidence">
                        <p className="evidence-head">
                          <span className="stance" data-stance={e.stance}><StanceGlyph stance={e.stance} /> {STANCE_WORD[e.stance]}</span>
                          <span>{e.source}</span>
                          {e.date ? <time dateTime={e.date}>{formatDate(e.date)}</time> : null}
                        </p>
                        <blockquote className="excerpt">{e.excerpt}</blockquote>
                        <a className="link link-action" href={e.url} target="_blank" rel="noopener noreferrer">
                          Open source<span className="sr-only">: {e.source} (opens in a new tab)</span> <IconExternal />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </section>

          <section className="panel" aria-labelledby="limits">
            <h2 id="limits" className="t-heading">What we could not check</h2>
            {r.gaps.length ? (
              <ul className="checklist">{r.gaps.map((g) => <li key={g}>{g}</li>)}</ul>
            ) : (
              <p className="t-secondary">Nothing was flagged, but sources can be incomplete or out of date.</p>
            )}
            {view.input.truncated ? <p className="t-secondary">Your message was long, so we checked the first part only.</p> : null}
          </section>
        </div>

        <aside className="stack" aria-label="About this result">
          <section className="panel" aria-labelledby="sent">
            <h2 id="sent" className="t-card-title">What you sent</h2>
            <p className="sent-text">{view.input.kind === "url" ? view.input.url : view.input.text}</p>
          </section>

          <section className="panel" aria-labelledby="meta">
            <h2 id="meta" className="t-card-title">Integrity</h2>
            <div className="stack">
              <p className="t-small">Fingerprint of what you sent (SHA-256)</p>
              <p className="t-mono">{view.sha256}</p>
              <div><button type="button" className="btn btn-secondary" onClick={copyHash}>Copy fingerprint</button></div>
            </div>
            {view.input.media ? (
              <div className="stack">
                <p className="t-small">Attached image (SHA-256, as received)</p>
                <p className="t-mono">{view.input.media.sha256}</p>
                <p className="t-secondary">
                  {view.input.media.removed.length
                    ? `Hidden data removed: ${view.input.media.removed.join(", ").toLowerCase()}.`
                    : "No hidden data was found."}{" "}
                  The image was not stored. FAKT checked the words you pasted, not the picture, and makes no claim about whether the image is genuine.
                </p>
                <div><Link className="btn btn-secondary" href={`/verify?report=${encodeURIComponent(id)}`}>Verify a file against this report</Link></div>
              </div>
            ) : null}
          </section>

          <section className="band band-card" aria-labelledby="about">
            <p className="kicker">Automated result</p>
            <h2 id="about" className="t-card-title">An investigative aid, not an authority</h2>
            <p className="t-secondary">Open each source and judge for yourself. Every source shown was retrieved by FAKT; citations we could not find were dropped.</p>
            {view.tokens !== undefined ? <p className="t-small">Dev mode: {view.tokens} tokens used for this check.</p> : null}
          </section>

          {deleteToken ? <div><button type="button" className="btn btn-secondary" onClick={openDelete}>Delete report</button></div> : null}
        </aside>
      </div>

      <dialog
        ref={dialogRef}
        className="sheet"
        aria-labelledby="del-title"
        onClick={(e) => { if (!deleting && e.target === dialogRef.current) dialogRef.current?.close(); }}
        onCancel={(e) => { if (deleting) e.preventDefault(); }}
      >
        <div className="row-between">
          <h2 id="del-title" className="t-heading">Delete this report?</h2>
          <button type="button" className="btn btn-icon" aria-label="Close" onClick={() => dialogRef.current?.close()} disabled={deleting}><IconClose /></button>
        </div>
        <p className="t-secondary">This removes the report and what you sent from our server. It cannot be undone.</p>
        {deleteError ? <p className="error-text" role="alert"><IconAlert size={18} /> <span>{deleteError}</span></p> : null}
        <div className="row">
          <button type="button" className="btn btn-secondary" onClick={() => dialogRef.current?.close()} disabled={deleting}>Cancel</button>
          <button type="button" className="btn btn-danger" onClick={remove} disabled={deleting}>{deleting ? "Deleting…" : "Delete report"}</button>
        </div>
      </dialog>
    </article>
  );
}

