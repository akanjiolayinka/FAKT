"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LABELS, RECORDING_TYPES, type Claim, type ExtractedKind, type Media, type RecordingType, type Report, type Review, type Status, type Step } from "../lib/types.ts";
import { IconAlert, IconCheck, IconClose, IconDot, IconExternal, IconInfo, IconRing, LabelGlyph, StanceGlyph } from "./Icons.tsx";
import { getDeleteToken, isReportId, removeHistory, updateHistoryLabel } from "../lib/client/history.ts";
import { safeHref } from "../lib/client/href.ts";
import { retryHref } from "../lib/client/retry.ts";
import { ProvenanceCard } from "./ProvenanceCard.tsx";
import { deleteMediaDemoRecord, readMediaDemoReport, type MediaDemoRecord } from "../lib/client/media-demo.ts";
import { BalanceBar, GuaranteeNote, StrengthMeter, STRENGTH_WORD, TierTag } from "./Weighing.tsx";

type View = {
  id: string;
  createdAt: string;
  status: Status;
  step: Step;
  error?: string;
  input: {
    kind: "text" | "url";
    text?: string;
    url?: string;
    truncated: boolean;
    media?: Media;
    textFrom?: ExtractedKind;
    textEdited?: boolean;
  };
  sha256: string;
  claims: Claim[];
  report?: Report;
  tokens?: number; // only present when the server is running in dev mode
  review?: Review;
  mediaDemo?: MediaDemoRecord;
  demoNotice?: string;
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

function isRecordingMedia(media: Media): boolean {
  return RECORDING_TYPES.includes(media.type as RecordingType);
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  if (rem === 0) return `${mins} ${mins === 1 ? "minute" : "minutes"}`;
  return `${mins} min ${rem} s`;
}

function formatFileSize(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewEnabled, setReviewEnabled] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  // Read after mount, like HistoryList: the server render has no localStorage, so this
  // starts undefined and fills in client-side without causing a hydration mismatch.
  useEffect(() => {
    setDeleteToken(getDeleteToken(id));
  }, [id]);

  useEffect(() => {
    let alive = true;
    fetch("/api/health", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { features?: { review?: boolean } } | null) => {
        if (alive && data?.features?.review) setReviewEnabled(true);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const load = useCallback(async () => {
    // The id goes into API paths, so anything that is not a report id ("../stats") stops here.
    if (!isReportId(id)) {
      setProblem("We could not find that report.");
      return "stop";
    }
    if (id.startsWith("media-demo-")) {
      try {
        const demo = readMediaDemoReport(id);
        if (!demo) {
          setProblem("This local demo report is no longer available in this browser tab.");
          return "stop";
        }
        setView(demo);
        return "stop";
      } catch {
        setProblem("We could not read this local demo report. Return to Check and try again.");
        return "stop";
      }
    }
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
    if (view?.report) updateHistoryLabel(view.id, LABELS[view.report.label], view.report.strength);
  }, [view?.id, view?.report]);

  // Clears the live region first so a repeated announcement (e.g. copying twice in a row)
  // is still a DOM change screen readers pick up, not a no-op.
  function announce(message: string) {
    setNotice("");
    requestAnimationFrame(() => setNotice(message));
  }

  async function copySummary() {
    if (!view?.report) return;
    const strength = view.report.strength ? ` (${STRENGTH_WORD[view.report.strength].toLowerCase()})` : "";
    const prefix = view.mediaDemo ? "Demonstration (your file was not examined) — " : "";
    const attribution = view.mediaDemo ? "Simulated example by FAKT" : "Automated check by FAKT";
    const text = `${prefix}${LABELS[view.report.label]}${strength}: ${view.report.summary}\n${attribution}, not a guarantee. Sources: ${window.location.href}`;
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

  async function requestHumanReview() {
    if (!view || reviewBusy) return;
    setReviewBusy(true);
    setReviewError("");
    try {
      const res = await fetch(`/api/investigations/${id}/review`, {
        method: "POST",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const data = (await res.json().catch(() => ({}))) as { review?: Review; error?: string };
      if (!res.ok || !data.review) {
        setReviewError(data.error ?? "We could not request a human review right now.");
      } else {
        setView((prev) => (prev ? { ...prev, review: data.review } : prev));
        announce("Human review requested.");
      }
    } catch (e) {
      setReviewError(timeoutMessage(e, "We could not reach FAKT. Check your connection and try again."));
    }
    setReviewBusy(false);
  }

  function openDelete() {
    setDeleteError("");
    dialogRef.current?.showModal();
  }

  async function remove() {
    setDeleting(true);
    setDeleteError("");
    try {
      if (view?.mediaDemo) {
        deleteMediaDemoRecord(id);
        router.push("/check");
        return;
      }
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
      setDeleteError(
        view?.mediaDemo
          ? "We could not delete the demo report from this browser tab. Try again."
          : timeoutMessage(e, "We could not reach FAKT. Check your connection and try again."),
      );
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
          {/* Only the id travels in the URL; CheckForm reads the original text or link back from the API. */}
          <Link className="btn btn-primary" href={view.mediaDemo ? "/check" : retryHref(view.id)}>Try again</Link>
        </div>
      </div>
    );
  }

  const r = view.report;
  const claimText = new Map(view.claims.map((c) => [c.id, c.text]));
  const checkedOn = formatDate(r.checkedAt);

  const allEvidence = r.perClaim.flatMap((pc) => pc.evidence);
  const sites = new Set(allEvidence.map((e) => { try { return new URL(e.url).hostname; } catch { return e.url; } })).size;
  const references = allEvidence.filter((e) => e.reference).length;
  const ruled = r.perClaim.filter((pc) => pc.weighing?.adjusted).length;

  const mediaDemoNotice = view.mediaDemo ? view.demoNotice?.trim() ?? "" : "";
  const canShowVerdict = !view.mediaDemo || mediaDemoNotice.length > 0;

  return wrap(
    <article className="stack-lg">
      <header className="panel report-head" data-label={r.label}>
        <div className="row-between">
          <p className="kicker">{view.mediaDemo ? "Demonstration" : "Assessment"}</p>
          <p className="t-small">Checked <time dateTime={r.checkedAt}>{checkedOn}</time></p>
        </div>
        {view.mediaDemo ? (
          <div className="callout" role="note" data-media-demo-notice="true">
            <IconInfo />
            <p>{mediaDemoNotice || "Demonstration: your file was not examined."}</p>
          </div>
        ) : null}
        {canShowVerdict ? (
          <div className="row">
            <p className="verdict" data-label={r.label}>
              <LabelGlyph label={r.label} size={20} />
              <span>{LABELS[r.label]}</span>
            </p>
            {r.strength ? <StrengthMeter strength={r.strength} /> : null}
          </div>
        ) : null}
        <h1 className="t-title reading">{r.summary}</h1>
        <section className="stack reading" aria-labelledby="why">
          <h2 id="why" className="t-card-title">Why</h2>
          <p>{r.explanation}</p>
        </section>
        <ul className="report-stats" aria-label="What this report is based on">
          <li><span className="tile-num">{r.perClaim.length}</span><span className="t-small">{view.mediaDemo ? "sample claim" : r.perClaim.length === 1 ? "claim checked" : "claims checked"}</span></li>
          <li><span className="tile-num">{allEvidence.length}</span><span className="t-small">{view.mediaDemo ? "sample sources" : "verified sources"}</span></li>
          <li><span className="tile-num">{sites}</span><span className="t-small">{view.mediaDemo ? "sample sites" : sites === 1 ? "independent site" : "independent sites"}</span></li>
          <li><span className="tile-num">{references}</span><span className="t-small">{view.mediaDemo ? "sample reference facts" : references === 1 ? "reference fact" : "reference facts"}</span></li>
        </ul>
        {ruled ? (
          <p className="callout callout-rule" role="note">
            <IconInfo />
            <span>The rules changed the first AI assessment on {ruled === 1 ? "one claim" : `${ruled} claims`} after weighing the sources. See the evidence below.</span>
          </p>
        ) : null}
        {view.review?.status === "requested" ? (
          <div className="callout" role="note" data-review-status="requested">
            <LabelGlyph label="review" size={20} />
            <p>
              <strong>Under human review.</strong>{" "}
              {view.review.auto
                ? "Queued automatically because the evidence was thin or the rules adjusted the first label."
                : "A person has been asked to check this report."}{" "}
              Requested <time dateTime={view.review.requestedAt}>{formatDate(view.review.requestedAt)}</time>.
            </p>
          </div>
        ) : view.review?.status === "reviewed" ? (
          <div className="callout callout-rule" role="note" data-review-status="reviewed">
            <IconCheck size={20} />
            <div className="stack">
              <p>
                <strong>Reviewed by a person</strong>{" "}
                {view.review.reviewedAt ? <>on <time dateTime={view.review.reviewedAt}>{formatDate(view.review.reviewedAt)}</time></> : null}.{" "}
                {view.review.previousLabel
                  ? `Label changed from "${LABELS[view.review.previousLabel]}" to "${LABELS[r.label]}".`
                  : `Label confirmed as "${LABELS[r.label]}".`}
              </p>
              {view.review.note ? <p className="t-secondary">{view.review.note}</p> : null}
            </div>
          </div>
        ) : null}
        {view.mediaDemo ? (
          <p className="guarantee">
            <strong>This is not a real assessment.</strong> The prebuilt example is not evidence about the file you selected.
          </p>
        ) : (
          <GuaranteeNote />
        )}
        <div className="row" role="group" aria-label="Report actions">
          <button type="button" className="btn btn-primary" onClick={copySummary}>Copy summary</button>
          <Link className="btn btn-secondary" href="/check">Check another</Link>
          {reviewEnabled && !view.mediaDemo && !r.demo && !view.review ? (
            <button type="button" className="btn btn-secondary" disabled={reviewBusy} onClick={() => { void requestHumanReview(); }}>
              {reviewBusy ? "Requesting\u2026" : "Ask a person to review this"}
            </button>
          ) : null}
        </div>
        {reviewError ? <p className="error-text" role="alert"><IconAlert size={18} /> <span>{reviewError}</span></p> : null}
        <p className="t-small" role="status" aria-live="polite">{notice}</p>
      </header>

      {!view.mediaDemo && r.demo ? (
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
                <p className="t-small">{view.mediaDemo ? `Sample claim ${i + 1} (demonstration)` : `Claim ${i + 1}`}</p>
                <h3 className="t-card-title">{claimText.get(pc.claimId) ?? "Claim"}</h3>
                {canShowVerdict ? (
                  <p className="verdict verdict-sm" data-label={pc.label}>
                    <LabelGlyph label={pc.label} size={16} />
                    <span>{LABELS[pc.label]}</span>
                  </p>
                ) : null}
                <p className="t-secondary">{pc.note}</p>
                {pc.weighing ? (
                  <div className="weigh-box">
                    <div className="row-between">
                      <p className="t-small">How the sources weigh up</p>
                      <StrengthMeter strength={pc.weighing.strength} compact />
                    </div>
                    <BalanceBar support={pc.weighing.support} contradict={pc.weighing.contradict} />
                    {pc.weighing.adjusted ? (
                      <p className="rule-note">
                        <strong>Changed by the rules:</strong> the AI first said &ldquo;{LABELS[pc.weighing.adjusted.from]}&rdquo;. {pc.weighing.adjusted.reason}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {pc.evidence.length === 0 ? (
                  <p className="t-small">No verified sources for this claim.</p>
                ) : (
                  <ul className="list-divided">
                    {pc.evidence.map((e) => (
                      <li key={e.url} className="evidence">
                        <p className="evidence-head">
                          <span className="stance" data-stance={e.stance}><StanceGlyph stance={e.stance} /> {STANCE_WORD[e.stance]}</span>
                          <span>{e.source}</span>
                          {e.date ? <time dateTime={e.date}>{e.reference ? "reviewed " : ""}{formatDate(e.date)}</time> : null}
                        </p>
                        {e.tier ? (
                          <p className="evidence-weight">
                            <TierTag tier={e.tier} reference={e.reference} />
                            {typeof e.weight === "number" ? <span className="t-small">counts {e.weight.toFixed(2)}</span> : null}
                          </p>
                        ) : null}
                        <blockquote className="excerpt">{e.excerpt}</blockquote>
                        {safeHref(e.url) ? (
                          <a className="link link-action" href={safeHref(e.url)} target="_blank" rel="noopener noreferrer">
                            Open source<span className="sr-only">: {e.source} (opens in a new tab)</span> <IconExternal />
                          </a>
                        ) : null}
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
          {r.signals && r.signals.length ? (
            <section className="panel signals" aria-labelledby="signs">
              <h2 id="signs" className="t-card-title">Warning signs in the message</h2>
              <ul className="checklist checklist-warn">{r.signals.map((sg) => <li key={sg.id}>{sg.text}</li>)}</ul>
              <p className="t-small">Common in false messages, found by simple checks. They do not decide the result.</p>
            </section>
          ) : null}

          <section className="panel" aria-labelledby="sent">
            <h2 id="sent" className="t-card-title">What you sent</h2>
            {view.mediaDemo ? (
              <div className="stack">
                <p className="sent-text">{view.mediaDemo.fileName}</p>
                <p className="t-small">
                  {view.mediaDemo.kind[0].toUpperCase() + view.mediaDemo.kind.slice(1)} · {formatFileSize(view.mediaDemo.sizeBytes)} · Checked{" "}
                  <time dateTime={view.mediaDemo.checkedAt}>{formatDate(view.mediaDemo.checkedAt)}</time>
                </p>
                {view.mediaDemo.caption ? <p className="sent-text">{view.mediaDemo.caption}</p> : <p className="t-small">No optional caption was entered.</p>}
              </div>
            ) : (
              <div className="stack">
                {view.input.textFrom ? (
                  <p className="t-small" data-text-from={view.input.textFrom}>
                    {view.input.textFrom === "transcript"
                      ? "Automated transcript from the attached recording"
                      : "Text read automatically from the attached image"}
                    {view.input.textEdited ? " (edited before checking)." : "."}
                  </p>
                ) : null}
                <p className="sent-text">{view.input.kind === "url" ? view.input.url : view.input.text}</p>
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="meta">
            <h2 id="meta" className="t-card-title">Integrity</h2>
            <div className="stack">
              <p className="t-small">{view.mediaDemo ? "Local file fingerprint (SHA-256)" : "Fingerprint of what you sent (SHA-256)"}</p>
              <p className="t-mono">{view.sha256}</p>
              <div><button type="button" className="btn btn-secondary" onClick={copyHash}>Copy fingerprint</button></div>
            </div>
            {view.mediaDemo ? (
              <p className="t-secondary">
                The file itself was not uploaded or analyzed. Only its name, size, optional note, and fingerprint are kept in this browser tab.
              </p>
            ) : view.input.media ? (
              <div className="stack">
                {view.input.media.provenance ? (
                  <ProvenanceCard
                    provenance={view.input.media.provenance}
                    id="report-media"
                    heading={isRecordingMedia(view.input.media) ? "Origin tags in the attached recording" : "Origin tags in the attached image"}
                  />
                ) : null}
                {isRecordingMedia(view.input.media) ? (
                  <>
                    <p className="t-small">
                      Attached recording ({view.input.media.type.toUpperCase()}
                      {view.input.media.durationSeconds !== undefined ? `, ${formatDuration(view.input.media.durationSeconds)}` : ""}
                      {" · "}SHA-256, as received)
                    </p>
                    <p className="t-mono">{view.input.media.sha256}</p>
                    <p className="t-secondary">
                      Tags checked, fingerprinted and discarded; the sound and picture were not examined. The recording was not stored, played, or analysed. FAKT checked the words you pasted, not the recording, and makes no claim about whether it is genuine.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="t-small">Attached image (SHA-256, as received)</p>
                    <p className="t-mono">{view.input.media.sha256}</p>
                    <p className="t-secondary">
                      {view.input.media.removed.length
                        ? `Hidden data removed: ${view.input.media.removed.join(", ").toLowerCase()}.`
                        : "No hidden data was found."}{" "}
                      The image was not stored. FAKT checked the words you pasted, not the picture, and makes no claim about whether the image is genuine.
                    </p>
                  </>
                )}
                <div><Link className="btn btn-secondary" href={`/verify?report=${encodeURIComponent(id)}`}>Verify a file against this report</Link></div>
              </div>
            ) : null}
          </section>

          <section className="band band-card" aria-labelledby="about">
            <p className="kicker">{view.mediaDemo ? "Demonstration" : "Automated result"}</p>
            <h2 id="about" className="t-card-title">An investigative aid, not an authority</h2>
            <p className="t-secondary">
              {view.mediaDemo
                ? "This is a demonstration report built from sample fixtures. It does not reflect an analysis of your submission."
                : "AI reads the claims and says which way each source points. Code then weighs each source by who published it, how recent it is and whether it is independent. Citations we could not find were dropped."}
            </p>
            <Link className="link link-action" href="/method">How we weigh evidence</Link>
            {!view.mediaDemo && view.tokens !== undefined ? (
              <p className="t-small" data-dev-tokens="true">
                Dev mode:{" "}
                {view.tokens === 0
                  ? "0 tokens used (cached or demo)."
                  : `${view.tokens.toLocaleString("en-GB")} ${view.tokens === 1 ? "token" : "tokens"} used for this check.`}
              </p>
            ) : null}
          </section>

          {deleteToken || view.mediaDemo ? <div><button type="button" className="btn btn-secondary" onClick={openDelete}>Delete report</button></div> : null}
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
        <p className="t-secondary">
          {view.mediaDemo
            ? "This removes the report details saved in this browser tab. It cannot be undone."
            : "This removes the report and what you sent from our server. It cannot be undone."}
        </p>
        {deleteError ? <p className="error-text" role="alert"><IconAlert size={18} /> <span>{deleteError}</span></p> : null}
        <div className="row">
          <button type="button" className="btn btn-secondary" onClick={() => dialogRef.current?.close()} disabled={deleting}>Cancel</button>
          <button type="button" className="btn btn-danger" onClick={remove} disabled={deleting}>{deleting ? "Deleting…" : "Delete report"}</button>
        </div>
      </dialog>
    </article>
  );
}

