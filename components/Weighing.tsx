import type { Strength, Tier } from "../lib/types.ts";

export const STRENGTH_WORD: Record<Strength, string> = {
  strong: "Strong evidence",
  moderate: "Moderate evidence",
  limited: "Limited evidence",
  none: "No usable evidence",
};

const STRENGTH_LEVEL: Record<Strength, number> = { none: 0, limited: 1, moderate: 2, strong: 3 };

export const TIER_SHORT: Record<Tier, string> = {
  official: "Official",
  electoral: "Election body / fact-checker",
  news: "Established news",
  outlet: "Known outlet",
  other: "Unrated site",
  social: "Social media / blog",
};

/** Three bars plus a word, so the level never depends on colour alone. */
export function StrengthMeter({ strength, compact = false }: { strength: Strength; compact?: boolean }) {
  const level = STRENGTH_LEVEL[strength];
  return (
    <span className={compact ? "meter meter-sm" : "meter"} data-strength={strength}>
      <span className="meter-bars" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <span key={i} data-on={i <= level ? "true" : "false"} />
        ))}
      </span>
      <span>{STRENGTH_WORD[strength]}</span>
    </span>
  );
}

/** Weighed support against weighed contradiction, drawn in SVG so it needs no inline styles. */
export function BalanceBar({ support, contradict }: { support: number; contradict: number }) {
  const total = support + contradict;
  const s = total > 0 ? (support / total) * 100 : 0;
  return (
    <div className="balance">
      <svg className="balance-bar" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
        {total === 0 ? (
          <rect className="seg-empty" x="0" y="0" width="100" height="4" />
        ) : (
          <>
            <rect className="seg-supported" x="0" y="0" width={s} height="4" />
            <rect className="seg-contradicted" x={s} y="0" width={100 - s} height="4" />
          </>
        )}
      </svg>
      <p className="balance-legend t-small">
        <span>Weight for: <strong>{support.toFixed(2)}</strong></span>
        <span>Weight against: <strong>{contradict.toFixed(2)}</strong></span>
      </p>
    </div>
  );
}

export function TierTag({ tier, reference = false }: { tier: Tier; reference?: boolean }) {
  return (
    <span className="tier" data-tier={tier}>
      {reference ? "Reference fact" : TIER_SHORT[tier]}
    </span>
  );
}

export function GuaranteeNote({ className = "" }: { className?: string }) {
  return (
    <p className={`guarantee ${className}`.trim()}>
      <strong>No result is a guarantee.</strong> FAKT weighs public sources, and sources can be wrong, incomplete or out of
      date. Use the result to decide what to look at, then judge for yourself.
    </p>
  );
}
