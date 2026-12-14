"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { clearHistory, readHistory, updateHistoryLabel, type HistoryItem } from "../lib/client/history.ts";
import { startTextCheck } from "../lib/client/start.ts";
import { IconAlert, IconClock, LabelGlyph } from "./Icons.tsx";
import { GuaranteeNote, StrengthMeter, TIER_SHORT, TierTag } from "./Weighing.tsx";
import { LABELS, type Evidence, type Label, type Report, type Strength, type Tier } from "../lib/types.ts";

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
/** Same thresholds as lib/pipeline/weigh.ts RULES; shown as marks on the scale. */
const MODERATE = 0.9;
const STRONG = 1.6;

const SAMPLES = [
  { tag: "supported", text: "Voter registration closes on 30 June at 5pm. Share with everyone!" },
  { tag: "contradicted", text: "URGENT: Polling day has been moved to Friday. Tell your family." },
  { tag: "AI overruled", text: "Official results will be announced on WhatsApp, join the group." },
  { tag: "inconclusive", text: "A candidate secretly owns twelve printing companies." },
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
type Latest = { id: string; snippet: string; createdAt: string; report: Report };

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const w2 = (n: number) => n.toFixed(2);
const isStrength = (v: unknown): v is Strength => typeof v === "string" && (STRENGTHS as string[]).includes(v);

/**
 * The scale: every verified source is a block as long as its weight, coloured by tier.
 * Dashed marks show where the evidence becomes Moderate and Strong.
 */
function Scale({ evidence }: { evidence: Evidence[] }) {
  const rows: { key: "supports" | "contradicts"; name: string; items: Evidence[] }[] = [
    { key: "supports", name: "For", items: evidence.filter((e) => e.stance === "supports") },
    { key: "contradicts", name: "Against", items: evidence.filter((e) => e.stance === "contradicts") },
  ];
  const sum = (items: Evidence[]) => items.reduce((n, e) => n + (e.weight ?? 0), 0);
  const max = Math.max(2.2, ...rows.map((r) => sum(r.items))) * 1.08;
  const x = (v: number) => (v / max) * 100;
  return (
    <div className="scale">
      {rows.map((r) => {
        let at = 0;
        const total = sum(r.items);
        return (
          <div className="scale-row" key={r.key} data-side={r.key}>
            <span className="scale-name">{r.name}</span>
            <svg className="scale-bar" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label={`Weight ${r.name.toLowerCase()} the claim: ${w2(total)} from ${r.items.length} ${r.items.length === 1 ? "source" : "sources"}`}>
              <rect className="scale-track" x="0" y="0" width="100" height="10" />
              {r.items.map((e, i) => {
                const width = Math.max(0.6, x(e.weight ?? 0) - 0.4);
                const rect = <rect key={i} className="scale-block" data-tier={e.tier ?? "other"} x={at} y="0" width={width} height="10" />;
                at += x(e.weight ?? 0);
                return rect;
              })}
              {[MODERATE, STRONG].map((t) => (
                <line key={t} className="scale-mark" x1={x(t)} x2={x(t)} y1="-2" y2="12" vectorEffect="non-scaling-stroke" />
              ))}
            </svg>
            <span className="ledger">{w2(total)}</span>
          </div>
        );
      })}
      <p className="scale-legend t-small">
        <span><span className="mark-key" aria-hidden="true" /> Moderate at <span className="ledger">{w2(MODERATE)}</span></span>
        <span><span className="mark-key" aria-hidden="true" /> Strong at <span className="ledger">{w2(STRONG)}</span></span>
      </p>
    </div>
  );
}

function LatestCheck({ latest, loading, onSample, busy }: { latest: Latest | null; loading: boolean; onSample: () => void; busy: boolean }) {
  if (loading) {
    return (
      <section className="panel latest" aria-labelledby="latest-title" aria-busy="true">
        <h2 id="latest-title" className="t-heading">Latest check</h2>
        <p className="t-secondary">Loading</p>
      </section>
    );
  }
  if (!latest) {
    return (
      <section className="panel latest" aria-labelledby="latest-title">
        <div className="row-between">
          <h2 id="latest-title" className="t-heading">Latest check</h2>
        </div>
        <p className="t-secondary reading">
          Your most recent report appears here, with every source drawn on a scale by how much it counted.
        </p>
        <Scale evidence={[]} />
        <div><button type="button" className="btn btn-primary" onClick={onSample} disabled={busy}>{busy ? "Starting\u2026" : "Run a sample check"}</button></div>
      </section>
    );
  }
  const r = latest.report;
  const pc = r.perClaim[0];
  const evidence = r.perClaim.flatMap((p) => p.evidence);
  const adjusted = r.perClaim.find((p) => p.weighing?.adjusted)?.weighing?.adjusted;
  const ranked = [...evidence].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0)).slice(0, 4);
  return (
    <section className="panel latest" aria-labelledby="latest-title">
      <div className="row-between">
        <h2 id="latest-title" className="t-heading">Latest check</h2>
        <time className="t-small" dateTime={latest.createdAt}>{ago(latest.createdAt)}</time>
      </div>
      <p className="latest-claim">{latest.snippet}</p>
      <div className="row">
        <span className="verdict" data-label={r.label}><LabelGlyph label={r.label} size={18} /> {LABELS[r.label]}</span>
        {r.strength ? <StrengthMeter strength={r.strength} /> : null}
      </div>
      <p className="t-secondary reading">{r.summary}</p>

      <Scale evidence={evidence} />

      {adjusted ? (
        <p className="rule-note">
          <strong>Changed by the rules:</strong> the AI first said &ldquo;{LABELS[adjusted.from]}&rdquo;. {adjusted.reason}
        </p>
      ) : null}

      {ranked.length ? (
        <ul className="ledger-list" aria-label="Sources by weight">
          {ranked.map((e) => (
            <li key={e.url}>
              <span className="ledger-src">{e.source}</span>
              {e.tier ? <TierTag tier={e.tier} reference={e.reference} /> : <span />}
              <span className="ledger">{w2(e.weight ?? 0)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="t-small">{pc ? "No verified sources pointed either way." : "No claim was found to check."}</p>
      )}

      <div className="latest-foot">
        <Link className="btn btn-secondary" href={`/report/${latest.id}`}>Open full report</Link>
        <p className="t-small">No result is a guarantee. Open each source and judge for yourself.</p>
      </div>
    </section>
  );
}

/** Checks per day as one line, today marked. Round dots come from zero-length lines so they stay round when stretched. */
function Activity({ perDay }: { perDay: number[] }) {
  const max = Math.max(1, ...perDay);
  const W = 100;
  const H = 40;
  const px = (i: number) => (i / (perDay.length - 1)) * W;
  const py = (n: number) => H - 3 - (n / max) * (H - 8);
  const points = perDay.map((n, i) => `${px(i)},${py(n)}`).join(" ");
  const days = perDay.map((_, i) => new Date(Date.now() - (perDay.length - 1 - i) * 86_400_000).toLocaleDateString("en-GB", { weekday: "short" }));
  const last = perDay.length - 1;
  return (
    <figure className="activity">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Checks per day, last 7 days: ${perDay.join(", ")}`}>
        {[0.25, 0.5, 0.75].map((g) => <line key={g} className="grid" x1="0" x2={W} y1={H * g} y2={H * g} vectorEffect="non-scaling-stroke" />)}
        <polygon className="area" points={`0,${H} ${points} ${W},${H}`} />
        <polyline className="trend" points={points} vectorEffect="non-scaling-stroke" />
        <line className="today" x1={px(last)} x2={px(last)} y1={py(perDay[last])} y2={py(perDay[last])} vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="activity-days">{days.map((d, i) => <span key={i} data-today={i === last ? "true" : undefined}>{d}</span>)}</figcaption>
    </figure>
  );
}

export function Dashboard() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [latest, setLatest] = useState<Latest | null>(null);
  const [latestLoading, setLatestLoading] = useState(true);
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

    const fetchOne = async (it: HistoryItem) => {
      try {
        const res = await fetch(`/api/investigations/${encodeURIComponent(it.id)}`, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) return null;
        return (await res.json()) as { status: string; report?: Report };
      } catch {
        return null;
      }
    };

    void (async () => {
      // The newest report that still exists becomes the main panel.
      for (const it of items.slice(0, 3)) {
        const inv = await fetchOne(it);
        if (inv?.report) {
          setLatest({ id: it.id, snippet: it.snippet, createdAt: it.createdAt, report: inv.report });
          break;
        }
      }
      setLatestLoading(false);
    })();

    // Fill in results the browser has not seen yet, so the list is current without opening each report.
    const missing = items.filter((it) => !it.label || !it.strength).slice(0, 8);
    void Promise.all(
      missing.map(async (it) => {
        const inv = await fetchOne(it);
        if (!inv) return;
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
      setError("Type or paste a message to check");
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

  const mine: Record<Label, number> = { supported: 0, contradicted: 0, misleading: 0, inconclusive: 0, review: 0 };
  for (const r of rows ?? []) if (r.key) mine[r.key]++;
  const total = rows?.length ?? 0;
  const weighed = stats ? TIER_ORDER.reduce((n, t) => n + stats.byTier[t], 0) : 0;
  const highTier = stats ? stats.byTier.official + stats.byTier.electoral + stats.byTier.news : 0;
  const today = stats?.perDay.at(-1) ?? 0;
  const yesterday = stats?.perDay.at(-2) ?? 0;
  const diff = today - yesterday;
  const maxTier = stats ? Math.max(1, ...TIER_ORDER.map((t) => stats.byTier[t])) : 1;

  return (
    <div className="stack-lg">
      <div className="dash-top">
        <div className="app-head">
          <p className="kicker">Dashboard</p>
          <h1 className="t-title">Your checks</h1>
        </div>
        <p className="status-line" role="status">
          <span className="pulse" aria-hidden="true" />
          <span>Online</span>
          <span aria-hidden="true">&middot;</span>
          <span>{stats ? (stats.mode === "fake" ? "Demo sources" : "Live web sources") : "Connecting"}</span>
          {stats?.lastAt ? <><span aria-hidden="true">&middot;</span><span>Last check {ago(stats.lastAt)}</span></> : null}
          <span aria-hidden="true">&middot;</span>
          <span>Refreshes every 15 s</span>
        </p>
      </div>

      <div className="dash-hero">
        <LatestCheck latest={latest} loading={latestLoading} onSample={() => void run(SAMPLES[1].text, "s1")} busy={busy !== null} />

        <section className="panel" aria-labelledby="quick-title">
          <h2 id="quick-title" className="t-heading">Check a message</h2>
          <form
            className="stack"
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
              placeholder="Paste a message from a group chat"
              aria-describedby="quick-error"
              aria-invalid={error ? true : undefined}
              onChange={(e) => setText(e.target.value)}
            />
            <div id="quick-error" role="alert">
              {error ? <p className="error-text"><IconAlert size={18} /> <span>{error}</span></p> : null}
            </div>
            <button type="submit" className="btn btn-primary btn-block" disabled={busy !== null}>{busy === "form" ? "Starting\u2026" : "Check"}</button>
          </form>
          <Link className="link link-action" href="/check">Check a link or screenshot instead</Link>
          <div className="stack">
            <p className="t-small">Samples, one for each way a result is reached</p>
            <ul className="sample-list">
              {SAMPLES.map((s, i) => (
                <li key={s.text}>
                  <button type="button" className="sample-row" disabled={busy !== null} onClick={() => void run(s.text, `s${i}`)}>
                    <span>{busy === `s${i}` ? "Starting\u2026" : s.text}</span>
                    <span className="t-small">{s.tag}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      <dl className="figures" aria-label="Figures">
        <div className="figure">
          <dt className="t-small">Checks today, all of FAKT</dt>
          <dd><span className="tile-num">{stats ? today : "\u2013"}</span></dd>
          <dd className="t-small">{stats ? `${diff >= 0 ? "+" : "\u2212"}${Math.abs(diff)} vs yesterday` : ""}</dd>
        </div>
        <div className="figure">
          <dt className="t-small">Your checks</dt>
          <dd><span className="tile-num">{rows === null ? "\u2013" : total}</span></dd>
          <dd className="t-small">saved on this device</dd>
        </div>
        <div className="figure">
          <dt className="t-small">AI overruled by the rules</dt>
          <dd><span className="tile-num">{stats ? stats.adjusted : "\u2013"}</span></dd>
          <dd className="t-small">{stats ? `of ${stats.total} reports kept` : ""}</dd>
        </div>
        <div className="figure">
          <dt className="t-small">Sources from trusted tiers</dt>
          <dd><span className="tile-num">{stats && weighed ? `${Math.round((highTier / weighed) * 100)}%` : "\u2013"}</span></dd>
          <dd className="t-small">{stats ? `of ${weighed} sources weighed` : ""}</dd>
        </div>
      </dl>

      <div className="dash-grid">
        <div className="stack-lg">
        <section className="stack" aria-labelledby="recent">
          <div className="row-between">
            <h2 id="recent" className="t-heading">Recent checks</h2>
            {total ? (
              <button type="button" className="link link-action btn-link" onClick={() => { clearHistory(); setRows([]); setLatest(null); setCleared(true); }}>
                Clear this device
              </button>
            ) : null}
          </div>
          {rows === null ? (
            <p className="t-secondary" aria-busy="true">Loading</p>
          ) : rows.length === 0 ? (
            <div className="card empty">
              <p ref={emptyRef} tabIndex={-1} className="t-card-title">{cleared ? "History cleared" : "No checks yet"}</p>
              <p className="t-secondary">Run a sample to see a full report, with every source and how much it counted.</p>
            </div>
          ) : (
            <ul className="report-list">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link className="report-row" href={`/report/${r.id}`}>
                    <span className="report-row-head">
                      {r.key ? (
                        <span className="verdict verdict-sm" data-label={r.key}><LabelGlyph label={r.key} size={14} /> {SHORT[r.key]}</span>
                      ) : (
                        <span className="pending"><IconClock size={16} /> {r.running ? "Checking now" : "Open to see result"}</span>
                      )}
                      <time className="t-small" dateTime={r.createdAt}>{ago(r.createdAt)}</time>
                    </span>
                    <span className="report-row-text">{r.snippet}</span>
                    {isStrength(r.strength) ? <StrengthMeter strength={r.strength} compact /> : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
          {stats ? (
            <section className="panel" aria-labelledby="results-title">
              <h2 id="results-title" className="t-card-title">Results</h2>
              <table className="table table-compact">
                <thead><tr><th scope="col">Label</th><th scope="col" className="num">You</th><th scope="col" className="num">All</th></tr></thead>
                <tbody>
                  {ORDER.map((k) => (
                    <tr key={k}>
                      <td><span className="legend-label" data-label={k}><LabelGlyph label={k} size={14} /> {SHORT[k]}</span></td>
                      <td className="num ledger">{mine[k]}</td>
                      <td className="num ledger">{stats.byLabel[k]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="t-small">Counts only. We never show what other people submitted.</p>
            </section>
          ) : null}
        </div>

        <aside className="stack" aria-label="Across FAKT">
          <section className="panel" aria-labelledby="activity-title">
            <div className="row-between">
              <h2 id="activity-title" className="t-card-title">Checks per day</h2>
              <span className="t-small">all of FAKT</span>
            </div>
            {stats ? <Activity perDay={stats.perDay} /> : <p className="t-secondary">{statsError ? "Not available right now" : "Loading"}</p>}
          </section>

          {stats ? (
            <section className="panel" aria-labelledby="tier-title">
              <h2 id="tier-title" className="t-card-title">Where the evidence came from</h2>
              <ul className="rank-list">
                {TIER_ORDER.map((t) => (
                  <li key={t}>
                    <span>{TIER_SHORT[t]}</span>
                    <span className="ledger">{stats.byTier[t]}</span>
                    <svg viewBox="0 0 100 2" preserveAspectRatio="none" aria-hidden="true">
                      <rect className="rank-track" x="0" y="0" width="100" height="2" />
                      <rect className="rank-fill" data-tier={t} x="0" y="0" width={(stats.byTier[t] / maxTier) * 100} height="2" />
                    </svg>
                  </li>
                ))}
              </ul>
              <p className="t-small">{stats.references} from curated reference facts</p>
            </section>
          ) : null}


        </aside>
      </div>

      <section className="band dash-band" aria-labelledby="decide">
        <div className="stack">
          <p className="kicker">Not AI alone</p>
          <h2 id="decide" className="t-heading">How a result is decided</h2>
          <ol className="pipe-line">
            {PIPE.map((p, i) => (
              <li key={p.text} data-who={p.who}>
                <span className="ledger">{String(i + 1).padStart(2, "0")}</span>
                <span className="pipe-tag">{p.who}</span>
                <span>{p.text}</span>
              </li>
            ))}
          </ol>
          <GuaranteeNote />
        </div>
        <div className="stack">
          <p className="t-secondary">
            Sources only appear if we retrieved them. Weights and rules are published. Every submission gets a SHA-256 fingerprint, and
            no outside scripts run on this site.
          </p>
          <div className="row">
            <Link className="btn btn-on-band" href="/method">See the rules</Link>
            <Link className="link link-action" href="/verify">Verify a file</Link>
            <Link className="link link-action" href="/security">Security</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
