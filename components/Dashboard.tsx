"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { clearHistory, readHistory, updateHistoryLabel, type HistoryItem } from "../lib/client/history.ts";
import { startTextCheck } from "../lib/client/start.ts";
import { IconAlert, IconClock, IconShield, LabelGlyph } from "./Icons.tsx";
import { GuaranteeNote, StrengthMeter, TIER_SHORT } from "./Weighing.tsx";
import { LABELS, type Label, type Strength, type Tier } from "../lib/types.ts";

const ORDER: Label[] = ["supported", "contradicted", "misleading", "inconclusive", "review"];
const TIER_ORDER: Tier[] = ["official", "electoral", "news", "outlet", "other", "social"];
const STRENGTHS: Strength[] = ["strong", "moderate", "limited", "none"];
const SHORT: Record<Label, string> = {
  supported: "Supported",
  contradicted: "Contradicted",
  misleading: "Missing context",
  inconclusive: "Inconclusive",
  review: "Under review",
};
const KEY_BY_TEXT = new Map<string, Label>(ORDER.map((k) => [LABELS[k], k]));
const REFRESH_MS = 15_000;

const SAMPLES = [
  { tag: "Expect: supported", text: "Voter registration closes on 30 June at 5pm. Share with everyone!" },
  { tag: "Expect: contradicted", text: "URGENT: Polling day has been moved to Friday. Tell your family." },
  { tag: "Expect: AI overruled", text: "Official results will be announced on WhatsApp, join the group." },
  { tag: "Expect: inconclusive", text: "A candidate secretly owns twelve printing companies." },
];

const PIPE = [
  { who: "AI", text: "Finds the claims" },
  { who: "Code", text: "Collects sources and reference facts" },
  { who: "AI", text: "Reads which way each source points" },
  { who: "Code", text: "Weighs sources and checks the label" },
];

type Stats = {
  total: number;
  last24h: number;
  byLabel: Record<Label, number>;
  byStrength: Record<Strength, number>;
  byTier: Record<Tier, number>;
  adjusted: number;
  references: number;
  perDay: number[];
  lastAt?: string;
  retentionDays: number;
  mode: "fake" | "live";
};
type Row = HistoryItem & { key?: Label; running?: boolean };

function emptyCounts(): Record<Label, number> {
  return { supported: 0, contradicted: 0, misleading: 0, inconclusive: 0, review: 0 };
}

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const isStrength = (v: unknown): v is Strength => typeof v === "string" && (STRENGTHS as string[]).includes(v);

/** A stacked bar drawn in SVG, so it needs no inline styles under the strict CSP. */
function Breakdown({ counts, title }: { counts: Record<Label, number>; title: string }) {
  const total = ORDER.reduce((n, k) => n + counts[k], 0);
  let x = 0;
  return (
    <div className="stack">
      <svg className="breakdown" viewBox="0 0 100 4" preserveAspectRatio="none" role="img" aria-label={`${title}: ${ORDER.map((k) => `${SHORT[k]} ${counts[k]}`).join(", ")}`}>
        {total === 0 ? (
          <rect className="seg-empty" x="0" y="0" width="100" height="4" />
        ) : (
          ORDER.filter((k) => counts[k] > 0).map((k) => {
            const w = (counts[k] / total) * 100;
            const r = <rect key={k} className={`seg-${k}`} x={x} y="0" width={w} height="4" />;
            x += w;
            return r;
          })
        )}
      </svg>
      <ul className="legend">
        {ORDER.map((k) => (
          <li key={k} data-label={k}>
            <LabelGlyph label={k} size={16} />
            <span>{SHORT[k]}</span>
            <span className="legend-num">{counts[k]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Checks per day for the last week, as SVG columns. */
function Activity({ perDay }: { perDay: number[] }) {
  const max = Math.max(1, ...perDay);
  const days = perDay.map((_, i) => {
    const d = new Date(Date.now() - (perDay.length - 1 - i) * 86_400_000);
    return d.toLocaleDateString("en-GB", { weekday: "short" });
  });
  return (
    <figure className="activity">
      <svg viewBox="0 0 70 30" preserveAspectRatio="none" role="img" aria-label={`Checks per day, last 7 days: ${perDay.join(", ")}`}>
        {perDay.map((n, i) => {
          const h = n === 0 ? 0.8 : Math.max(2, (n / max) * 28);
          return <rect key={i} className={n === 0 ? "col-empty" : i === perDay.length - 1 ? "col-today" : "col"} x={i * 10 + 1.5} y={30 - h} width="7" height={h} rx="1" />;
        })}
      </svg>
      <figcaption className="activity-days">{days.map((d, i) => <span key={i}>{d}</span>)}</figcaption>
    </figure>
  );
}

/** Sources weighed, by tier: shows that most weight comes from sources people can trust. */
function TierBars({ byTier }: { byTier: Record<Tier, number> }) {
  const max = Math.max(1, ...TIER_ORDER.map((t) => byTier[t]));
  return (
    <ul className="tier-bars">
      {TIER_ORDER.map((t) => (
        <li key={t}>
          <span className="tier-name">{TIER_SHORT[t]}</span>
          <svg viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
            <rect className="seg-empty" x="0" y="0" width="100" height="4" />
            <rect className={`tier-fill`} data-tier={t} x="0" y="0" width={(byTier[t] / max) * 100} height="4" />
          </svg>
          <span className="legend-num">{byTier[t]}</span>
        </li>
      ))}
    </ul>
  );
}

export function Dashboard() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [statsError, setStatsError] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [cleared, setCleared] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const emptyRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (cleared) emptyRef.current?.focus();
  }, [cleared]);

  useEffect(() => {
    const items = readHistory();
    setRows(items.map((it) => ({ ...it, key: it.label ? KEY_BY_TEXT.get(it.label) : undefined })));

    // Fill in results the browser has not seen yet, so the list is current without opening each report.
    const missing = items.filter((it) => !it.label || !it.strength).slice(0, 8);
    void Promise.all(
      missing.map(async (it) => {
        try {
          const res = await fetch(`/api/investigations/${it.id}`, { signal: AbortSignal.timeout(8000) });
          if (!res.ok) return;
          const inv = (await res.json()) as { status: string; report?: { label: Label; strength?: Strength } };
          setRows((prev) =>
            (prev ?? []).map((r) => {
              if (r.id !== it.id) return r;
              if (inv.report) {
                updateHistoryLabel(it.id, LABELS[inv.report.label], inv.report.strength);
                return { ...r, key: inv.report.label, strength: inv.report.strength, running: false };
              }
              return { ...r, running: inv.status === "running" };
            }),
          );
        } catch {
          /* leave the row as it is */
        }
      }),
    );

    let alive = true;
    const loadStats = () => {
      if (document.visibilityState === "hidden") return;
      fetch("/api/stats", { signal: AbortSignal.timeout(8000), cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((s: Stats) => {
          if (alive) {
            setStats(s);
            setStatsError(false);
          }
        })
        .catch(() => alive && setStatsError(true));
    };
    loadStats();
    const timer = setInterval(loadStats, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  async function run(value: string, source: string) {
    const v = value.trim();
    if (!v) {
      setError("Type or paste a message to check.");
      inputRef.current?.focus();
      return;
    }
    setError("");
    setBusy(source);
    const out = await startTextCheck(v);
    if ("id" in out) {
      router.push(`/report/${out.id}`);
      return;
    }
    setError(out.error);
    setBusy(null);
  }

  const mine = emptyCounts();
  for (const r of rows ?? []) if (r.key) mine[r.key]++;
  const total = rows?.length ?? 0;
  const tiles: { label: Label | "all"; num: number; text: string }[] = [
    { label: "all", num: total, text: "Checks you ran" },
    { label: "supported", num: mine.supported, text: "Supported" },
    { label: "contradicted", num: mine.contradicted, text: "Contradicted" },
    { label: "misleading", num: mine.misleading + mine.inconclusive + mine.review, text: "Needs context or inconclusive" },
  ];
  const weighedSources = stats ? TIER_ORDER.reduce((n, t) => n + stats.byTier[t], 0) : 0;
  const highTier = stats ? stats.byTier.official + stats.byTier.electoral + stats.byTier.news : 0;

  return (
    <div className="stack-lg">
      <section className="band status-strip" aria-label="Verifier status">
        <p className="status-item status-live"><span className="pulse" aria-hidden="true" /> Verifier online</p>
        <p className="status-item">{stats ? (stats.mode === "fake" ? "Demo mode, sample sources" : "Live web sources") : "Checking status"}</p>
        <p className="status-item">{stats?.lastAt ? `Last check ${ago(stats.lastAt)}` : "No checks yet today"}</p>
        <p className="status-item"><IconShield size={16} /> Strict security headers, no outside scripts</p>
        <p className="status-item">{stats ? `AI overruled by the rules ${stats.adjusted} ${stats.adjusted === 1 ? "time" : "times"}` : "\u2013"}</p>
      </section>

      <section className="panel quick" aria-labelledby="quick-title">
        <div className="row-between">
          <h2 id="quick-title" className="t-heading">Quick check</h2>
          <Link className="link link-action" href="/check">Use a link or screenshot</Link>
        </div>
        <form
          className="quick-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(text, "form");
          }}
          noValidate
        >
          <label className="sr-only" htmlFor="quick">Message to check</label>
          <input
            id="quick"
            ref={inputRef}
            className="input"
            value={text}
            maxLength={4000}
            autoComplete="off"
            placeholder="Paste a message you saw in a group chat"
            aria-describedby="quick-error"
            aria-invalid={error ? true : undefined}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={busy !== null}>{busy === "form" ? "Starting\u2026" : "Check"}</button>
        </form>
        <div id="quick-error" role="alert">
          {error ? <p className="error-text"><IconAlert size={18} /> <span>{error}</span></p> : null}
        </div>
        <div className="stack">
          <p className="t-small">Or run a sample. Each one shows a different way a result is reached.</p>
          <ul className="samples">
            {SAMPLES.map((s, i) => (
              <li key={s.text}>
                <button type="button" className="sample" disabled={busy !== null} onClick={() => void run(s.text, `s${i}`)}>
                  <span className="t-small">{s.tag}</span>
                  <span>{busy === `s${i}` ? "Starting\u2026" : s.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <ul className="tiles" aria-label="Summary of your checks">
        {tiles.map((t) => (
          <li key={t.text} className="tile" data-label={t.label}>
            <span className="tile-num">{rows === null ? "\u2013" : t.num}</span>
            <span className="t-small">{t.text}</span>
          </li>
        ))}
      </ul>

      <div className="dash-grid">
        <div className="stack-lg">
          <section className="stack" aria-labelledby="recent">
            <div className="row-between">
              <h2 id="recent" className="t-heading">Recent checks</h2>
              {total ? <span className="t-small">{total} saved on this device</span> : null}
            </div>
            {rows === null ? (
              <p className="t-secondary" aria-busy="true">Loading</p>
            ) : rows.length === 0 ? (
              <div className="card empty">
                <p ref={emptyRef} tabIndex={-1} className="t-card-title">{cleared ? "History cleared." : "No checks yet."}</p>
                <p className="t-secondary">Run a sample above to see a full report, with every source and how much it counted.</p>
              </div>
            ) : (
              <ul className="report-list">
                {rows.map((r) => (
                  <li key={r.id}>
                    <Link className="report-row" href={`/report/${r.id}`}>
                      <span className="report-row-head">
                        {r.key ? (
                          <span className="verdict verdict-sm" data-label={r.key}><LabelGlyph label={r.key} size={16} /> {SHORT[r.key]}</span>
                        ) : (
                          <span className="pending"><IconClock size={16} /> {r.running ? "Checking now" : "Open to see result"}</span>
                        )}
                        <time className="t-small" dateTime={r.createdAt}>{ago(r.createdAt)}</time>
                      </span>
                      <span className="t-card-title">{r.snippet}</span>
                      {isStrength(r.strength) ? <StrengthMeter strength={r.strength} compact /> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {total ? (
              <div>
                <button type="button" className="btn btn-secondary" onClick={() => { clearHistory(); setRows([]); setCleared(true); }}>
                  Clear history on this device
                </button>
              </div>
            ) : null}
          </section>

          <section className="panel" aria-labelledby="decide">
            <div className="row-between">
              <h2 id="decide" className="t-heading">How a result is decided</h2>
              <Link className="link link-action" href="/method">See the rules</Link>
            </div>
            <ol className="pipe pipe-compact">
              {PIPE.map((p, i) => (
                <li key={p.text} className="pipe-step" data-who={p.who}>
                  <span className="pipe-who">{String(i + 1).padStart(2, "0")} &middot; {p.who}</span>
                  <span>{p.text}</span>
                </li>
              ))}
            </ol>
            <p className="t-secondary">
              The AI never has the last word. Each source counts by who published it, how recent it is and whether it is independent.
              If the weighed evidence is too thin for the AI&rsquo;s label, the rules change it and the report says so.
            </p>
          </section>
        </div>

        <aside className="stack" aria-label="Overview">
          <section className="panel" aria-labelledby="across">
            <div className="row-between">
              <h2 id="across" className="t-card-title">Across FAKT</h2>
              {stats ? <span className="t-small">last {stats.retentionDays} days, updates every 15 s</span> : null}
            </div>
            {stats ? (
              <>
                <div className="mini-stats">
                  <p><span className="tile-num">{stats.last24h}</span><span className="t-small">checks today</span></p>
                  <p><span className="tile-num">{weighedSources}</span><span className="t-small">sources weighed</span></p>
                </div>
                <Activity perDay={stats.perDay} />
                <Breakdown counts={stats.byLabel} title="Results across FAKT" />
              </>
            ) : (
              <p className="t-secondary">{statsError ? "Totals are not available right now." : "Loading totals"}</p>
            )}
          </section>

          {stats ? (
            <section className="panel" aria-labelledby="weighed">
              <h2 id="weighed" className="t-card-title">Where the evidence came from</h2>
              <p className="t-secondary">
                {weighedSources
                  ? `${Math.round((highTier / weighedSources) * 100)}% of sources were official, election bodies, fact-checkers or established newsrooms. ${stats.references} came from curated reference facts.`
                  : "No sources weighed yet."}
              </p>
              <TierBars byTier={stats.byTier} />
              <ul className="legend">
                {STRENGTHS.map((s) => (
                  <li key={s}><StrengthMeter strength={s} compact /><span className="legend-num">{stats.byStrength[s]}</span></li>
                ))}
              </ul>
              <p className="t-small">Counts only. We never show what other people submitted.</p>
            </section>
          ) : null}

          <section className="panel" aria-labelledby="yours">
            <h2 id="yours" className="t-card-title">Your results</h2>
            <Breakdown counts={mine} title="Your results" />
          </section>

          <section className="band band-card" aria-labelledby="trust">
            <p className="kicker"><IconShield size={16} /> Safeguards on</p>
            <h2 id="trust" className="t-card-title">Every report is checkable</h2>
            <ul className="checklist">
              <li>Sources only appear if we retrieved them</li>
              <li>Weights and rules are published</li>
              <li>SHA-256 fingerprint on every submission</li>
              <li>No outside scripts or trackers</li>
            </ul>
            <div className="row">
              <Link className="link link-action" href="/method">Method</Link>
              <Link className="link link-action" href="/verify">Verify a file</Link>
              <Link className="link link-action" href="/security">Security</Link>
            </div>
          </section>
        </aside>
      </div>

      <GuaranteeNote className="reading" />
    </div>
  );
}
