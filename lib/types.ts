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
  /** Which pipeline made this report (code revision, models, country, facts). Cached reports are reused only on a match. */
  pipeline?: string;
};

/** Every file type FAKT can scan for AI markers. Identified by content, never by name. */
export type FileType = "jpeg" | "png" | "webp" | "mp4" | "m4a" | "webm" | "mp3" | "wav" | "ogg" | "flac" | "pdf" | "office";
export type FileKind = "image" | "audio" | "video" | "document";

/** One clue found in a file. Clues are indicators, never proof either way. */
export type FindingKind = "credentials" | "ai-declared" | "ai-tool" | "settings" | "camera" | "external";
export type FindingStrength = "strong" | "moderate" | "info";
export type Finding = { id: string; kind: FindingKind; strength: FindingStrength; text: string };
export type ExternalStatus = "off" | "done" | "failed" | "unsupported" | "unavailable";
export type ProvenanceVerdict = "ai_markers" | "credentials_only" | "none_found";

export type Provenance = {
  verdict: ProvenanceVerdict;
  findings: Finding[];
  externalStatus: ExternalStatus;
  /** Model version reported by the external detector, when it ran. */
  externalModel?: string;
};

export type ImageType = "jpeg" | "png" | "webp";
export type RecordingType = "mp4" | "webm" | "ogg" | "wav";
export const RECORDING_TYPES: readonly RecordingType[] = ["mp4", "webm", "ogg", "wav"];

/** An attached file's fingerprint. Recordings carry their length; nothing is removed from them because they are never kept. */
export type Media = {
  type: ImageType | RecordingType;
  sha256: string;
  cleanedSha256: string;
  removed: string[];
  /** Read from the file before hidden data was removed. Covered by the signed receipt. */
  provenance?: Provenance;
  /** Recordings only: whole seconds, read from the container header. Covered by the signed receipt. */
  durationSeconds?: number;
  /** Set when the person asked for the file's words. Signed, so the report can say whether the text was edited. */
  extracted?: Extracted;
};
export type ExtractedKind = "transcript" | "image_text";
export type Extracted = { kind: ExtractedKind; sha256: string; chars: number };
export type Input = {
  kind: "text" | "url";
  text?: string;
  url?: string;
  truncated?: boolean;
  media?: Media;
  /** The message came from the attached file's words (set by the server from the signed receipt). */
  textFrom?: ExtractedKind;
  /** The person changed the automated text before sending it. */
  textEdited?: boolean;
};

/**
 * A person's check of an automated report. Requested by a reader, or automatically when the rules had to
 * change the model's label or the evidence was thin. A reviewer may keep or change the label, with a note.
 */
export type Review = {
  status: "requested" | "reviewed";
  requestedAt: string;
  /** Queued by FAKT's own rules rather than by a reader. */
  auto?: boolean;
  reviewedAt?: string;
  /** The label the automated check gave, kept when a reviewer changes it. */
  previousLabel?: Label;
  note?: string;
};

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
  review?: Review;
};
