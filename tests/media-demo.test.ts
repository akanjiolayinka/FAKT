import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";
import {
  createMediaDemoReport,
  isMediaDemoRecord,
  MEDIA_DEMO_KINDS,
  MEDIA_DEMO_NOTICE,
  type MediaDemoRecord,
} from "../lib/client/media-demo.ts";

const record = (kind: MediaDemoRecord["kind"]): MediaDemoRecord => ({
  id: "media-demo-123e4567-e89b-12d3-a456-426614174000",
  kind,
  fileName: "uploaded-election-file.pdf",
  sizeBytes: 1024,
  caption: "Shared in a family group",
  sha256: "a".repeat(64),
  checkedAt: "2026-12-12T10:00:00.000Z",
});

test("media demo reports use type-specific sample findings and keep uploaded details", () => {
  const cases = [
    ["video", "contradicted", "recycled campaign clip"],
    ["image", "contradicted", "mismatched font and date"],
    ["document", "supported", "voter registration guidance"],
  ] as const;

  for (const [kind, label, summaryText] of cases) {
    const source = record(kind);
    const view = createMediaDemoReport(source);
    expect(view.report.label).toBe(label);
    expect(view.report.summary).toContain(source.fileName);
    expect(view.report.summary.toLowerCase()).toContain(summaryText);
    expect(view.report.checkedAt).toBe(source.checkedAt);
    expect(view.mediaDemo.caption).toBe(source.caption);
    expect(view.sha256).toBe(source.sha256);
    expect(view.report.demo).toBe(true);
    expect(view.report.perClaim[0].evidence.every((e) => new URL(e.url).hostname.endsWith(".demo.example"))).toBe(true);
  }
});

test("media demo records reject unsafe IDs, invalid file details, and oversized captions", () => {
  const valid = record("image");
  expect(isMediaDemoRecord(valid)).toBe(true);
  expect(isMediaDemoRecord({ ...valid, id: "../../api" })).toBe(false);
  expect(isMediaDemoRecord({ ...valid, sha256: "not-a-hash" })).toBe(false);
  expect(isMediaDemoRecord({ ...valid, caption: "x".repeat(501) })).toBe(false);
  expect(isMediaDemoRecord({ ...valid, sizeBytes: 0 })).toBe(false);
});

test("every media demo scenario carries an explicit demonstration notice stating the file was not examined", () => {
  for (const kind of MEDIA_DEMO_KINDS) {
    const view = createMediaDemoReport(record(kind));
    expect(view.demoNotice).toBe(MEDIA_DEMO_NOTICE);
    expect(view.demoNotice.toLowerCase()).toContain("demonstration");
    expect(view.demoNotice.toLowerCase()).toContain("your file was not examined");
  }
});

test("ReportView renders the media demo notice before the label chip and gates the chip on it", () => {
  const src = readFileSync(new URL("../components/ReportView.tsx", import.meta.url), "utf8");
  const noticeIndex = src.indexOf('data-media-demo-notice="true"');
  const verdictIndex = src.indexOf('<p className="verdict" data-label={r.label}>');
  expect(noticeIndex).toBeGreaterThan(-1);
  expect(verdictIndex).toBeGreaterThan(noticeIndex);
  expect(src).toContain("const canShowVerdict = !view.mediaDemo || mediaDemoNotice.length > 0;");
});
