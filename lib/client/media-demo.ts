import type { Claim, Label, Report } from "../types.ts";

export const MEDIA_DEMO_KINDS = ["image", "video", "document"] as const;
export type MediaDemoKind = (typeof MEDIA_DEMO_KINDS)[number];

export const MEDIA_DEMO_NOTICE =
  "Demonstration: your file was not examined. These prebuilt findings and sample sources do not describe the file you selected, and no live source checks were run.";

export type MediaDemoRecord = {
  id: string;
  kind: MediaDemoKind;
  fileName: string;
  sizeBytes: number;
  caption: string;
  sha256: string;
  checkedAt: string;
};

export type MediaDemoReportView = {
  id: string;
  createdAt: string;
  status: "done";
  step: "done";
  input: { kind: "text"; text: string; truncated: false };
  sha256: string;
  claims: Claim[];
  report: Report;
  mediaDemo: MediaDemoRecord;
  demoNotice: string;
};

const STORAGE_PREFIX = "fakt:media-demo:";
const ID_PATTERN = /^media-demo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH_PATTERN = /^[0-9a-f]{64}$/i;
const MAX_CAPTION_CHARS = 500;

const SCENARIOS: Record<MediaDemoKind, {
  label: Label;
  claim: string;
  summary: string;
  explanation: string;
  note: string;
  sources: {
    source: string;
    url: string;
    excerpt: string;
    stance: "supports" | "contradicts";
  }[];
}> = {
  video: {
    label: "contradicted",
    claim: "A recycled 2023 campaign or polling clip is being presented as a new 2026/2027 incident.",
    summary: "Sample scenario for this video: a recycled campaign clip is labelled as a new incident.",
    explanation: "This prebuilt example says the clip belongs to an earlier campaign period, not a new 2026/2027 event. The file was not examined, so this finding is not about the video you selected.",
    note: "Illustrative comparison only. No frames, audio, or metadata from the uploaded file were checked.",
    sources: [
      {
        source: "Campaign archive (sample)",
        url: "https://archive.demo.example/campaigns/2023",
        excerpt: "Sample archive entry: a campaign clip was recorded during the 2023 election period.",
        stance: "contradicts",
      },
      {
        source: "Election calendar (sample)",
        url: "https://elections.demo.example/calendar/sample-dates",
        excerpt: "Sample timeline: the clip's described event does not match the later 2026/2027 date.",
        stance: "contradicts",
      },
    ],
  },
  image: {
    label: "contradicted",
    claim: "A sample screenshot is described as a current INEC notice, but its font and date do not match the fictional template.",
    summary: "Sample scenario for this image: an altered INEC notice with mismatched font and date is contradicted.",
    explanation: "This prebuilt example compares a sample INEC notice's font and date with a fictional reference layout. The image was not examined, so this finding is not about the picture you selected.",
    note: "Illustrative comparison only. No pixels, text, or metadata from the uploaded file were checked.",
    sources: [
      {
        source: "INEC notice layout comparison (sample)",
        url: "https://elections.demo.example/notices/sample-layout",
        excerpt: "Sample comparison: the example notice uses a different date and type layout from the reference.",
        stance: "contradicts",
      },
      {
        source: "Image archive lookup (sample)",
        url: "https://archive.demo.example/images/sample-notice",
        excerpt: "Sample archive entry: this example notice is marked as a demonstration image, not a live notice.",
        stance: "contradicts",
      },
    ],
  },
  document: {
    label: "supported",
    claim: "A sample continuous voter registration circular matches its stated guidance.",
    summary: "Sample scenario for this document: voter registration guidance is supported.",
    explanation: "This prebuilt example says a sample circular matches the wording in a fictional registration guide. The document was not examined, so this finding is not about the file you selected.",
    note: "Illustrative comparison only. No text, signatures, or metadata from the uploaded file were checked.",
    sources: [
      {
        source: "Registration guide (sample)",
        url: "https://elections.demo.example/guides/cvr-circular",
        excerpt: "Sample guide: continuous registration guidance is listed in the reference circular.",
        stance: "supports",
      },
      {
        source: "Public notice archive (sample)",
        url: "https://gazette.demo.example/notices/cvr-guidelines",
        excerpt: "Sample archive entry: the demonstration circular uses the same registration guidance.",
        stance: "supports",
      },
    ],
  },
};

export function isMediaDemoRecord(value: unknown): value is MediaDemoRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    ID_PATTERN.test(record.id) &&
    (record.kind === "image" || record.kind === "video" || record.kind === "document") &&
    typeof record.fileName === "string" &&
    record.fileName.length > 0 &&
    record.fileName.length <= 512 &&
    typeof record.sizeBytes === "number" &&
    Number.isSafeInteger(record.sizeBytes) &&
    record.sizeBytes > 0 &&
    typeof record.caption === "string" &&
    record.caption.length <= MAX_CAPTION_CHARS &&
    typeof record.sha256 === "string" &&
    HASH_PATTERN.test(record.sha256) &&
    typeof record.checkedAt === "string" &&
    !Number.isNaN(Date.parse(record.checkedAt))
  );
}

export function createMediaDemoReport(record: MediaDemoRecord): MediaDemoReportView {
  const scenario = SCENARIOS[record.kind];
  const claimId = "media-demo-claim";
  const claim: Claim = {
    id: claimId,
    text: `${scenario.claim} This is a sample scenario, not an assessment of "${record.fileName}".`,
    query: scenario.claim,
  };
  const evidence = scenario.sources.map((source) => ({
    claimId,
    ...source,
    tier: "other" as const,
    weight: 0.4,
  }));
  const support = scenario.label === "supported" ? 0.8 : 0;
  const contradict = scenario.label === "contradicted" ? 0.8 : 0;

  return {
    id: record.id,
    createdAt: record.checkedAt,
    status: "done",
    step: "done",
    input: { kind: "text", text: record.caption, truncated: false },
    sha256: record.sha256,
    claims: [claim],
    mediaDemo: record,
    demoNotice: MEDIA_DEMO_NOTICE,
    report: {
      label: scenario.label,
      summary: `${scenario.summary} File: "${record.fileName}".`,
      explanation: scenario.explanation,
      perClaim: [{
        claimId,
        label: scenario.label,
        note: scenario.note,
        evidence,
        weighing: {
          support,
          contradict,
          context: 0,
          independent: 2,
          strength: "moderate",
        },
      }],
      gaps: [
        "This is a fixed example, not evidence about the uploaded file.",
        "The file stayed in this browser tab. Its contents were not analyzed and no live sources were searched.",
        record.caption ? `Your note was: "${record.caption}"` : "No optional caption was provided.",
      ],
      checkedAt: record.checkedAt,
      demo: true,
      strength: "moderate",
    },
  };
}

export function saveMediaDemoRecord(record: MediaDemoRecord): void {
  if (!isMediaDemoRecord(record)) throw new Error("The local demo report is not valid.");
  sessionStorage.setItem(`${STORAGE_PREFIX}${record.id}`, JSON.stringify(record));
}

export function readMediaDemoReport(id: string): MediaDemoReportView | undefined {
  if (!ID_PATTERN.test(id)) return undefined;
  const raw = sessionStorage.getItem(`${STORAGE_PREFIX}${id}`);
  if (raw === null) return undefined;
  const record: unknown = JSON.parse(raw);
  if (!isMediaDemoRecord(record) || record.id !== id) {
    throw new Error("The local demo report is invalid.");
  }
  return createMediaDemoReport(record);
}

export function deleteMediaDemoRecord(id: string): void {
  if (!ID_PATTERN.test(id)) throw new Error("The local demo report ID is invalid.");
  sessionStorage.removeItem(`${STORAGE_PREFIX}${id}`);
}
