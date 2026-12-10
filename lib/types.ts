export type Label = "supported" | "contradicted" | "misleading" | "inconclusive" | "review";
export type Stance = "supports" | "contradicts" | "context";
export type Status = "running" | "done" | "error";
export type Step = "reading" | "sources" | "comparing" | "done";

export const LABELS: Record<Label, string> = {
  supported: "Supported by Evidence",
  contradicted: "Contradicted by Evidence",
  misleading: "Misleading / Missing Context",
  inconclusive: "Inconclusive",
  review: "Under Review",
};

export type Claim = { id: string; text: string; query: string };

/** Source tiers, from most to least authoritative. Decided by code from the domain, never by the model. */
export type Tier = "official" | "electoral" | "news" | "outlet" | "other" | "social";
/** How much the verified evidence backs the label. Never "certain": FAKT does not guarantee a result. */
export type Strength = "strong" | "moderate" | "limited" | "none";

export type Weighing = {
  support: number;
  contradict: number;
  context: number;
  independent: number;
  topTier?: Tier;
  strength: Strength;
  /** Set when the rules changed the label the model proposed. */
  adjusted?: { from: Label; reason: string };
};

export type Signal = { id: string; text: string };

export type Evidence = {
  claimId: string;
  source: string;
  url: string;
  date?: string;
  excerpt: string;
  stance: Stance;
  tier?: Tier;
  weight?: number;
  /** Came from the curated reference registry rather than web search. */
  reference?: boolean;
};

export type ClaimResult = { claimId: string; label: Label; note: string; evidence: Evidence[]; weighing?: Weighing };

export type Report = {
  label: Label;
  summary: string;
  explanation: string;
  perClaim: ClaimResult[];
  gaps: string[];
  checkedAt: string;
  demo?: boolean;
  strength?: Strength;
  signals?: Signal[];
};

export type Media = { type: "jpeg" | "png" | "webp"; sha256: string; cleanedSha256: string; removed: string[] };
export type Input = { kind: "text" | "url"; text?: string; url?: string; truncated?: boolean; media?: Media };

export type Investigation = {
  id: string;
  createdAt: string;
  status: Status;
  step: Step;
  input: Input;
  sha256: string;
  claims: Claim[];
  report?: Report;
  tokens: number;
  error?: string;
  demo?: boolean;
  deleteTokenHash?: string;
};
