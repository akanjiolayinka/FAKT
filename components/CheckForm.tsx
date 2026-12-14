"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconAlert, IconCheck, IconDot, IconRing } from "./Icons.tsx";
import { ProvenanceCard } from "./ProvenanceCard.tsx";
import { saveHistory } from "../lib/client/history.ts";
import { saveMediaDemoRecord, type MediaDemoKind } from "../lib/client/media-demo.ts";
import { parseRetryId, retryInput, type RetryInput } from "../lib/client/retry.ts";
import { RECORDING_TYPES, type ExtractedKind, type Media, type RecordingType } from "../lib/types.ts";

const EXAMPLES = [
  "Voter registration closes on 30 June at 5pm. Share with everyone!",
  "URGENT: Polling day has been moved to Friday. Tell your family.",
  "Official results will be announced on WhatsApp, join the group.",
  "A candidate secretly owns twelve printing companies.",
];

const SUBMIT_TIMEOUT_MS = 15_000;
const ATTACH_TIMEOUT_MS = 15_000;
const EXTRACT_TIMEOUT_MS = 45_000;
const MEDIA_DEMO_DURATION_MS = 35_000;
const MEDIA_STEP_INTERVAL_MS = 4_500;
const MEDIA_CAPTION_MAX_CHARS = 500;

const ATTACH_ACCEPT =
  "image/jpeg,image/png,image/webp,video/mp4,video/quicktime,audio/mp4,audio/x-m4a,video/webm,audio/webm,audio/ogg,audio/wav,.opus";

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

function timeoutMessage(e: unknown, fallback: string): string {
  return e instanceof DOMException && e.name === "TimeoutError" ? "That took too long. Please try again." : fallback;
}

type CheckMode = "text" | "url" | MediaDemoKind;

const MEDIA_ACCEPT: Record<MediaDemoKind, string> = {
  image: "image/*",
  video: "video/*",
  document: ".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const MEDIA_STEPS: Record<MediaDemoKind, (fileName: string) => string[]> = {
  video: (fileName) => [
    `Demo: would validate the video container and extract an audio track from "${fileName}"...`,
    "Demo: would transcribe spoken audio using a speech-to-text model...",
    "Demo: would sample 12 keyframes for visual forensics and reverse-frame lookup...",
    "Demo: would decompose spoken and visual assertions into checkable claims...",
    "Demo: would query official INEC bulletins, Electoral Act records, and verified news archives...",
    "Demo: would check facial landmarks, lip-sync consistency, and metadata history...",
    "Demo: would weigh source credibility and compile a sample assessment report...",
  ],
  image: (fileName) => [
    `Demo: would inspect image headers, EXIF metadata, and compression layers on "${fileName}"...`,
    "Demo: would run optical character recognition (OCR) to extract embedded text...",
    "Demo: would run a reverse-image provenance lookup across historical news archives...",
    "Demo: would isolate core factual assertions from extracted visual text...",
    "Demo: would cross-check claims against official INEC notices and fact-check databases...",
    "Demo: would weigh evidence alignment and generate a transparent report...",
    `Demo: would prepare an illustrative report for "${fileName}"...`,
  ],
  document: (fileName) => [
    `Demo: would parse document structure, signatures, and metadata in "${fileName}"...`,
    "Demo: would extract text blocks, dates, and official reference codes...",
    "Demo: would check letterhead and statutory phrasing against official INEC templates...",
    "Demo: would query public gazettes, electoral guidelines, and verified journalism...",
    "Demo: would cross-examine extracted claims against authoritative records...",
    "Demo: would score source weights and compile a sample report...",
    `Demo: would prepare an illustrative report for "${fileName}"...`,
  ],
};

function isMediaMode(mode: CheckMode): mode is MediaDemoKind {
  return mode === "image" || mode === "video" || mode === "document";
}

export function CheckForm({ maxChars = 4000, maxUploadBytes = 10 * 1024 * 1024 }: { maxChars?: number; maxUploadBytes?: number }) {
  const router = useRouter();
  const [mode, setMode] = useState<"text" | "url">("text");
  const [activeTab, setActiveTab] = useState<CheckMode>("text");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mediaDemoBusy, setMediaDemoBusy] = useState(false);
  const [media, setMedia] = useState<Media | null>(null);
  const [mediaReceipt, setMediaReceipt] = useState("");
  const [mediaName, setMediaName] = useState("");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaError, setMediaError] = useState("");
  const [mediaBusy, setMediaBusy] = useState(false);
  const [extractBusy, setExtractBusy] = useState(false);
  const [extractNote, setExtractNote] = useState<{ kind: ExtractedKind; demo: boolean; truncated: boolean } | null>(null);
  const [extractEmpty, setExtractEmpty] = useState(false);
  const [mediaCaps, setMediaCaps] = useState<{ transcribe: boolean; imageText: boolean; demo: boolean }>({
    transcribe: false,
    imageText: false,
    demo: false,
  });
  const [retryNote, setRetryNote] = useState<RetryInput | null>(null);
  const [focusRestored, setFocusRestored] = useState(false);

  // "Try again" on a failed report links here with ?retry=<id>. Read the original text or link
  // back from the public report view and prefill it. Never auto-submit, and never overwrite
  // anything the person has already started typing.
  useEffect(() => {
    const retryId = parseRetryId(window.location.search);
    if (!retryId) return;
    let alive = true;
    fetch(`/api/investigations/${retryId}`, { cache: "no-store", signal: AbortSignal.timeout(SUBMIT_TIMEOUT_MS) })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: unknown) => {
        const restored = retryInput(data);
        if (!alive || !restored) return;
        if (textRef.current.trim() || urlRef.current.trim()) return;
        setMode(restored.mode);
        setActiveTab(restored.mode);
        if (restored.mode === "text") setText(restored.value);
        else setUrl(restored.value);
        setRetryNote(restored);
        setFocusRestored(true);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!focusRestored) return;
    setFocusRestored(false);
    fieldRef.current?.focus();
  }, [focusRestored]);

  useEffect(() => {
    let alive = true;
    fetch("/api/media", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { transcribe?: boolean; imageText?: boolean; demo?: boolean } | null) => {
        if (!alive || !data) return;
        setMediaCaps({
          transcribe: Boolean(data.transcribe),
          imageText: Boolean(data.imageText),
          demo: Boolean(data.demo),
        });
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  async function attach(file: File | undefined) {
    setMediaError("");
    setExtractNote(null);
    setExtractEmpty(false);
    if (!file) return;
    setMediaBusy(true);
    try {
      const res = await fetch("/api/media", { method: "POST", body: file, signal: AbortSignal.timeout(ATTACH_TIMEOUT_MS) });
      const data = (await res.json().catch(() => ({}))) as Partial<Media> & { error?: string; receipt?: string };
      if (!res.ok || !data.sha256 || !data.receipt) {
        setMedia(null);
        setMediaReceipt("");
        setMediaFile(null);
        setMediaError(data.error ?? "We could not read that file.");
      } else {
        setMedia({
          type: data.type!,
          sha256: data.sha256,
          cleanedSha256: data.cleanedSha256!,
          removed: data.removed ?? [],
          ...(data.provenance ? { provenance: data.provenance } : {}),
          ...(data.durationSeconds !== undefined ? { durationSeconds: data.durationSeconds } : {}),
          ...(data.extracted ? { extracted: data.extracted } : {}),
        });
        setMediaReceipt(data.receipt);
        setMediaName(file.name.slice(0, 80));
        setMediaFile(file);
      }
    } catch (e) {
      setMediaError(timeoutMessage(e, "We could not reach FAKT. Check your connection and try again."));
    }
    setMediaBusy(false);
  }

  async function extractWords() {
    if (!mediaFile || !media || extractBusy) return;
    setMediaError("");
    setExtractEmpty(false);
    setExtractBusy(true);
    try {
      const res = await fetch("/api/media?text=1", {
        method: "POST",
        body: mediaFile,
        signal: AbortSignal.timeout(EXTRACT_TIMEOUT_MS),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<Media> & {
        error?: string;
        receipt?: string;
        words?: { kind: ExtractedKind; text: string; truncated: boolean; demo: boolean };
      };
      if (!res.ok || !data.sha256 || !data.receipt) {
        setMediaError(data.error ?? "We could not get the words from that file. You can type the message instead.");
      } else {
        setMedia({
          type: data.type!,
          sha256: data.sha256,
          cleanedSha256: data.cleanedSha256!,
          removed: data.removed ?? [],
          ...(data.provenance ? { provenance: data.provenance } : {}),
          ...(data.durationSeconds !== undefined ? { durationSeconds: data.durationSeconds } : {}),
          ...(data.extracted ? { extracted: data.extracted } : {}),
        });
        setMediaReceipt(data.receipt);
        if (data.words?.text) {
          setText(data.words.text);
          setError("");
          setExtractNote({ kind: data.words.kind, demo: data.words.demo, truncated: data.words.truncated });
          fieldRef.current?.focus();
        } else {
          setExtractNote(null);
          setExtractEmpty(true);
        }
      }
    } catch (e) {
      setMediaError(timeoutMessage(e, "We could not reach FAKT. Check your connection and try again."));
    }
    setExtractBusy(false);
  }
  const fieldRef = useRef<HTMLTextAreaElement | HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Latest typed values for the async retry prefill, which must not clobber fresh typing.
  const textRef = useRef(text);
  const urlRef = useRef(url);
  textRef.current = text;
  urlRef.current = url;

  function switchMode(next: "text" | "url") {
    setMode(next);
    setActiveTab(next);
    setError("");
    setRetryNote(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    const value = mode === "text" ? text.trim() : url.trim();
    if (!value) {
      setError(mode === "text" ? "Paste the message you want to check." : "Add the link you want to check.");
      fieldRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/investigations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          mode === "text" ? { kind: "text", text: value, ...(media ? { media, mediaReceipt } : {}) } : { kind: "url", url: value },
        ),
        signal: AbortSignal.timeout(SUBMIT_TIMEOUT_MS),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string; deleteToken?: string; error?: string };
      if (!res.ok || !data.id) {
        setError(data.error ?? "Something went wrong. Please try again.");
        setBusy(false);
        fieldRef.current?.focus();
        return;
      }
      saveHistory({ id: data.id, createdAt: new Date().toISOString(), snippet: value.slice(0, 120), deleteToken: data.deleteToken });
      router.push(`/report/${data.id}`);
    } catch (e) {
      setError(timeoutMessage(e, "We could not reach FAKT. Check your connection and try again."));
      setBusy(false);
    }
  }

  return (
    <div className="stack-lg">
      <div className="tabs check-tabs" role="group" aria-label="What are you checking?">
        <button type="button" className="tab" aria-pressed={activeTab === "text"} disabled={mediaDemoBusy} onClick={() => switchMode("text")}>Message</button>
        <button type="button" className="tab" aria-pressed={activeTab === "url"} disabled={mediaDemoBusy} onClick={() => switchMode("url")}>Link</button>
        {(["image", "video", "document"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            className="tab"
            aria-pressed={activeTab === kind}
            disabled={mediaDemoBusy}
            onClick={() => { setActiveTab(kind); setError(""); }}
          >
            {kind === "document" ? "Document (demo)" : `${kind[0].toUpperCase() + kind.slice(1)} (demo)`}
          </button>
        ))}
      </div>

      <div className="check-claim" hidden={isMediaMode(activeTab)}>
        <form onSubmit={submit} noValidate className="stack-lg">
          <div className="field">
            {mode === "text" ? (
              <>
                <label className="label" htmlFor="claim">Message to check</label>
                <textarea
                  id="claim"
                  ref={fieldRef as React.RefObject<HTMLTextAreaElement>}
                  className="textarea"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  aria-describedby="claim-help claim-error"
                  aria-invalid={error ? true : undefined}
                  placeholder="Paste the message, post or caption here"
                  maxLength={maxChars}
                />
                <div className="row-between">
                  <p id="claim-help" className="help">We read the text, find checkable claims and look for public sources. Nothing is posted anywhere.</p>
                  {text.length > maxChars * 0.9 ? (
                    <p className="counter" data-near-limit={text.length >= maxChars}>{text.length}/{maxChars}</p>
                  ) : null}
                </div>
                {extractNote ? (
                  <p className="help" role="status" aria-live="polite" data-extracted-note="true">
                    {extractNote.kind === "transcript"
                      ? "Automated transcript. Check it before you send."
                      : "Text read from the image automatically. Check it before you send."}
                    {extractNote.truncated ? " Only the first part was kept." : ""}
                    {extractNote.demo ? " Demo text only, not read from your file." : ""}
                  </p>
                ) : null}
              </>
            ) : (
              <>
                <label className="label" htmlFor="claim-url">Link to check</label>
                <input
                  id="claim-url"
                  ref={fieldRef as React.RefObject<HTMLInputElement>}
                  className="input"
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  aria-describedby="claim-help claim-error"
                  aria-invalid={error ? true : undefined}
                  placeholder="https://"
                />
                <p id="claim-help" className="help">Public web pages only. We never open private or internal addresses.</p>
              </>
            )}
            {retryNote ? (
              <p className="help" role="status" aria-live="polite" data-retry-note="true">
                {retryNote.mode === "text" ? "Your message is back in the box." : "Your link is back in the box."} Check it, then press Check this.
                {retryNote.truncated ? " Only the part we kept last time was restored." : ""}
                {retryNote.hadMedia ? " Attached files are not kept, so add the screenshot or recording again if you need it." : ""}
              </p>
            ) : null}
            <div id="claim-error" role="alert">
              {error ? (
                <p className="error-text"><IconAlert size={18} /> <span>{error}</span></p>
              ) : null}
            </div>
          </div>

          {mode === "text" ? (
            <div className="field">
              <label className="label" htmlFor="shot">Add a screenshot or short recording (optional)</label>
              <div className="file-pick">
                <span className="file-pick-control">
                  <input
                    id="shot"
                    ref={fileRef}
                    className="file-pick-input"
                    type="file"
                    accept={ATTACH_ACCEPT}
                    aria-describedby="shot-name shot-help shot-status"
                    onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ""; }}
                  />
                  <span className="btn btn-secondary" aria-hidden="true">Choose a file</span>
                </span>
                <span id="shot-name" className="file-pick-name">
                  {media && mediaName ? mediaName : "No file chosen"}
                </span>
              </div>
              <p id="shot-help" className="help">
                Images (JPEG, PNG, WebP): we read origin tags, remove hidden data such as location, and record a fingerprint.
                Short recordings (MP4, MOV, M4A, WebM, OGG, WAV, up to 3 minutes and 25 MB): tags checked, fingerprinted and discarded; the sound and picture were not examined.
                FAKT checks words, so paste the claim or transcript above. To check a file on its own, use <a className="link" href="/authenticity">the file check</a>.
              </p>
              <div id="shot-status" role="status" aria-live="polite" className="stack">
                {mediaBusy ? <p className="t-secondary">Checking the file&hellip;</p> : null}
                {mediaError ? <p className="error-text"><IconAlert size={18} /> <span>{mediaError}</span></p> : null}
                {media ? (
                  <div className="callout">
                    <IconCheck size={20} />
                    <div className="stack">
                      {isRecordingMedia(media) ? (
                        <p>
                          {mediaName || "Recording"} added ({media.type.toUpperCase()}
                          {media.durationSeconds !== undefined ? `, ${formatDuration(media.durationSeconds)}` : ""}).
                          {" "}Tags checked, fingerprinted and discarded; the sound and picture were not examined.
                        </p>
                      ) : (
                        <p>{mediaName || "Image"} added. {media.removed.length ? `Removed: ${media.removed.join(", ").toLowerCase()}.` : "No hidden data was found."}</p>
                      )}
                      <p className="t-mono">{media.sha256}</p>
                      {media.provenance ? (
                        <ProvenanceCard
                          provenance={media.provenance}
                          id="attached"
                          heading={isRecordingMedia(media) ? "Origin tags in this recording" : "Origin tags in this image"}
                        />
                      ) : null}
                      {extractEmpty ? (
                        <p className="t-small">No readable words were found in that file. You can type the message above instead.</p>
                      ) : null}
                      {mediaFile && isRecordingMedia(media) && mediaCaps.transcribe && !mediaCaps.demo ? (
                        <p id="extract-note" className="t-small">
                          Getting the words sends this recording to our speech-to-text provider as it is, including any hidden
                          camera or location details. Nothing is sent unless you press the button.
                        </p>
                      ) : null}
                      <div className="row">
                        {mediaFile && (isRecordingMedia(media) ? mediaCaps.transcribe : mediaCaps.imageText) ? (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            aria-describedby={isRecordingMedia(media) && mediaCaps.transcribe && !mediaCaps.demo ? "extract-note" : undefined}
                            disabled={extractBusy}
                            onClick={() => { void extractWords(); }}
                          >
                            {extractBusy ? "Reading the words\u2026" : "Get the words from this file"}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={extractBusy}
                          onClick={() => {
                            setMedia(null);
                            setMediaReceipt("");
                            setMediaFile(null);
                            setExtractNote(null);
                            setExtractEmpty(false);
                            fileRef.current?.focus();
                          }}
                        >
                          {isRecordingMedia(media) ? "Remove recording" : "Remove image"}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {mode === "text" ? (
            <div className="stack">
              <p id="examples-title" className="t-small">Try an example</p>
              <ul className="examples-grid" aria-labelledby="examples-title">
                {EXAMPLES.map((ex) => (
                  <li key={ex}>
                    <button type="button" className="example" onClick={() => { setText(ex); setError(""); }}>{ex}</button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="dock">
            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy ? "Starting\u2026" : "Check this"}
            </button>
          </div>
        </form>
      </div>
      {isMediaMode(activeTab) ? (
        <MediaCheckForm
          key={activeTab}
          kind={activeTab}
          maxUploadBytes={maxUploadBytes}
          onInvestigationChange={setMediaDemoBusy}
        />
      ) : null}
    </div>
  );
}

function hashFile(file: File): Promise<string> {
  return file.arrayBuffer().then(async (bytes) => {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  });
}

function formatElapsed(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function MediaCheckForm({
  kind,
  maxUploadBytes,
  onInvestigationChange,
}: {
  kind: MediaDemoKind;
  maxUploadBytes: number;
  onInvestigationChange: (busy: boolean) => void;
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");
  const [investigating, setInvestigating] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [fileHash, setFileHash] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file || kind === "document") {
      setPreviewUrl("");
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file, kind]);

  useEffect(() => {
    if (!investigating || startedAt === null || !file || fileHash.length !== 64) return;
    let finished = false;
    const interval = setInterval(() => {
      const duration = Date.now() - startedAt;
      setElapsed(Math.min(duration, MEDIA_DEMO_DURATION_MS));
      if (duration < MEDIA_DEMO_DURATION_MS || finished) return;
      finished = true;
      clearInterval(interval);
      const record = {
        id: `media-demo-${crypto.randomUUID()}`,
        kind,
        fileName: file.name,
        sizeBytes: file.size,
        caption,
        sha256: fileHash,
        checkedAt: new Date().toISOString(),
      };
      void Promise.resolve()
        .then(() => saveMediaDemoRecord(record))
        .then(() => router.push(`/report/${record.id}`))
        .catch(() => {
          setError("We could not save the demo report in this browser tab. Check that session storage is available and try again.");
          setInvestigating(false);
          setPreparing(false);
          onInvestigationChange(false);
        });
    }, 100);
    return () => clearInterval(interval);
  }, [caption, file, fileHash, investigating, kind, onInvestigationChange, router, startedAt]);

  function chooseFile(next: File | undefined) {
    setError("");
    if (!next) return;
    const extension = next.name.toLowerCase().split(".").pop();
    const typeMatches = kind === "image"
      ? next.type.startsWith("image/")
      : kind === "video"
        ? next.type.startsWith("video/")
        : extension === "pdf" || extension === "doc" || extension === "docx";
    if (!typeMatches) {
      setFile(null);
      setFileHash("");
      setError(kind === "document" ? "Choose a PDF, DOC, or DOCX file." : `Choose a ${kind} file.`);
      return;
    }
    if (next.size === 0) {
      setFile(null);
      setFileHash("");
      setError("That file is empty. Choose another file.");
      return;
    }
    if (next.size > maxUploadBytes) {
      setFile(null);
      setFileHash("");
      setError(`That file is too large. Choose one under ${Math.floor(maxUploadBytes / 1024 / 1024)} MB.`);
      return;
    }
    setFileHash("");
    setFile(next);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!file) {
      setError("Choose a file before starting the demo.");
      fileRef.current?.focus();
      return;
    }
    setPreparing(true);
    onInvestigationChange(true);
    try {
      setFileHash(await hashFile(file));
      setElapsed(0);
      setStartedAt(Date.now());
      setInvestigating(true);
    } catch {
      setError("This browser could not create a local file fingerprint. Try another browser and choose the file again.");
      setPreparing(false);
      onInvestigationChange(false);
    }
  }

  const steps = file ? MEDIA_STEPS[kind](file.name) : [];
  const activeStep = Math.min(Math.floor(elapsed / MEDIA_STEP_INTERVAL_MS), steps.length - 1);
  const title = kind === "document" ? "Document" : kind[0].toUpperCase() + kind.slice(1);
  const article = kind === "image" ? "an" : "a";

  if (investigating && file) {
    return (
      <div className="stack-lg">
        <div className="stack">
          <p className="kicker"><span className="pulse" aria-hidden="true" /> Simulated investigation</p>
          <h2 className="t-heading">Preparing a demo report</h2>
          <p className="t-secondary">This is a timed simulation. The file is not analyzed and no sources are contacted. These steps show an example workflow only.</p>
        </div>
        <div className="stack">
          <div className="row-between">
            <p className="t-card-title">{file.name}</p>
            <p className="t-small" aria-label="Elapsed time">{formatElapsed(elapsed)} / ~00:35</p>
          </div>
          <progress className="media-progress" max={MEDIA_DEMO_DURATION_MS} value={elapsed} aria-label="Demo progress" />
          <ol className="progress media-progress-list" aria-live="polite" aria-label="Simulated investigation steps">
            {steps.slice(0, activeStep + 1).map((step, index) => {
              const state = index < activeStep ? "done" : index === activeStep ? "active" : "waiting";
              return (
                <li key={step} data-state={state}>
                  {state === "done" ? <IconCheck size={20} /> : state === "active" ? <IconDot /> : <IconRing />}
                  <span>{step}{state === "done" ? " (done)" : state === "active" ? " (in progress)" : ""}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    );
  }

  return (
    <form className="stack-lg" onSubmit={submit} noValidate>
      <div className="stack">
        <div className="field">
          <label className="label" htmlFor="media-file">Upload {article} {title.toLowerCase()}</label>
          <div
            className="media-drop"
            data-dragging={dragging}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              chooseFile(event.dataTransfer.files[0]);
            }}
          >
            <p>Drop a file here, or choose one from your device.</p>
            <div className="file-pick">
              <span className="file-pick-control">
                <input
                  id="media-file"
                  ref={fileRef}
                  className="file-pick-input"
                  type="file"
                  accept={MEDIA_ACCEPT[kind]}
                  aria-describedby="media-file-name media-help media-error"
                  onChange={(event) => {
                    chooseFile(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
                <span className="btn btn-secondary" aria-hidden="true">Choose a file</span>
              </span>
              <span id="media-file-name" className="file-pick-name">{file ? file.name : "No file chosen"}</span>
            </div>
          </div>
          <p id="media-help" className="help">
            {kind === "document" ? "PDF, DOC, or DOCX" : `${title} files`} up to {Math.floor(maxUploadBytes / 1024 / 1024)} MB. This demo keeps the file in your browser and does not upload it.
          </p>
          <div id="media-error" role="alert">
            {error ? <p className="error-text"><IconAlert size={18} /> <span>{error}</span></p> : null}
          </div>
        </div>

        {file ? (
          <div className="media-preview" aria-label="Selected file">
            {previewUrl && kind === "image" ? (
              <img className="media-preview-image" src={previewUrl} alt={`Preview of ${file.name}`} />
            ) : previewUrl && kind === "video" ? (
              <video className="media-preview-video" src={previewUrl} controls preload="metadata" aria-label={`Preview of ${file.name}`} />
            ) : (
              <span className="media-preview-document" aria-hidden="true">{file.name.split(".").pop()?.toUpperCase() ?? "FILE"}</span>
            )}
            <div className="stack">
              <p className="t-card-title">{file.name}</p>
              <p className="t-small">{(file.size / (1024 * 1024)).toFixed(2)} MB</p>
            </div>
          </div>
        ) : null}

        <div className="field">
          <label className="label" htmlFor="media-caption">Where was this shared or what does it claim? (optional)</label>
          <input
            id="media-caption"
            className="input"
            value={caption}
            maxLength={MEDIA_CAPTION_MAX_CHARS}
            onChange={(event) => setCaption(event.target.value)}
          />
        </div>
        <p className="callout" role="note">
          <span>
            This tab is a local demonstration only. The file is hashed in your browser, not analyzed. For a real AI-tag and Content Credentials scan, use{" "}
            <a className="link" href="/authenticity">the file check</a>.
          </span>
        </p>
      </div>
      <div className="dock">
        <button type="submit" className="btn btn-primary btn-block" disabled={preparing}>{preparing ? "Preparing\u2026" : "Check this"}</button>
      </div>
    </form>
  );
}

