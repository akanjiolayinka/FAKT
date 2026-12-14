"use client";

import { useEffect, useRef, useState } from "react";
import { IconAlert } from "./Icons.tsx";
import { ProvenanceCard } from "./ProvenanceCard.tsx";
import type { FileKind, Provenance } from "../lib/types.ts";

type Result = { name: string; type: string; kind: FileKind; bytes: number; sha256: string; provenance: Provenance };
type Capabilities = { external: boolean; maxBytes: number };

const ACCEPT = ".jpg,.jpeg,.png,.webp,.mp3,.wav,.m4a,.ogg,.flac,.mp4,.webm,.pdf,.docx,.xlsx,.pptx";
const KIND_WORD: Record<FileKind, string> = { image: "Image", audio: "Audio", video: "Video", document: "Document" };
const TIMEOUT_MS = 60_000;

function size(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function FileCheck() {
  const [caps, setCaps] = useState<Capabilities>({ external: false, maxBytes: 10 * 1024 * 1024 });
  const [file, setFile] = useState<File | null>(null);
  const [useExternal, setUseExternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [copied, setCopied] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/provenance", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Capabilities | null) => {
        if (d && typeof d.maxBytes === "number") setCaps({ external: Boolean(d.external), maxBytes: d.maxBytes });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  function choose(next: File | undefined) {
    setError("");
    setResult(null);
    if (!next) return;
    if (next.size === 0) return setFile(null), setError("That file is empty. Choose another file.");
    if (next.size > caps.maxBytes) {
      setFile(null);
      return setError(`That file is too large. Choose one under ${Math.floor(caps.maxBytes / 1024 / 1024)} MB.`);
    }
    setFile(next);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (!file) {
      setError("Choose a file to check.");
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/provenance${useExternal ? "?external=1" : ""}`, {
        method: "POST",
        body: file,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<Result> & { error?: string };
      if (!res.ok || !data.provenance || !data.sha256 || !data.kind) {
        setError(data.error ?? "We could not check that file. Please try again.");
      } else {
        setResult({ name: file.name.slice(0, 80), type: String(data.type), kind: data.kind, bytes: Number(data.bytes), sha256: data.sha256, provenance: data.provenance });
      }
    } catch (err) {
      setError(err instanceof DOMException && err.name === "TimeoutError" ? "That took too long. Try a smaller file." : "We could not reach FAKT. Check your connection and try again.");
    }
    setBusy(false);
  }

  function reset() {
    setResult(null);
    setFile(null);
    setError("");
    setCopied("");
    inputRef.current?.focus();
  }

  async function copy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.sha256);
      setCopied("Fingerprint copied.");
    } catch {
      setCopied("Copy is not available here.");
    }
  }

  if (result) {
    return (
      <div className="stack-lg" ref={resultRef} tabIndex={-1} aria-label="File check result">
        <div className="stack">
          <p className="t-card-title">{result.name}</p>
          <p className="t-small">{KIND_WORD[result.kind]} &middot; {result.type.toUpperCase()} &middot; {size(result.bytes)}</p>
        </div>
        <ProvenanceCard provenance={result.provenance} id="file-check" kind={result.kind} />
        <div className="stack">
          <p className="t-small">Fingerprint of this file (SHA-256)</p>
          <p className="t-mono">{result.sha256}</p>
          <div className="row">
            <button type="button" className="btn btn-secondary" onClick={copy}>Copy fingerprint</button>
            <button type="button" className="btn btn-primary" onClick={reset}>Check another file</button>
          </div>
          <p className="t-small" role="status" aria-live="polite">{copied}</p>
        </div>
      </div>
    );
  }

  return (
    <form className="stack-lg" onSubmit={submit} noValidate>
      <div className="field">
        <label className="label" htmlFor="provenance-file">File to check</label>
        <input
          id="provenance-file"
          ref={inputRef}
          className="input"
          type="file"
          accept={ACCEPT}
          aria-describedby="provenance-help provenance-error"
          aria-invalid={error ? true : undefined}
          onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }}
        />
        <p id="provenance-help" className="help">
          Images (JPEG, PNG, WebP), audio (MP3, WAV, M4A, OGG, FLAC), video (MP4, WebM), PDF and Office files (DOCX, XLSX, PPTX), up to {Math.floor(caps.maxBytes / 1024 / 1024)} MB.
          The file is read in memory on our server and not saved.
        </p>
        {file ? <p className="t-small">Selected: {file.name.slice(0, 80)} ({size(file.size)})</p> : null}
        <div id="provenance-error" role="alert">
          {error ? <p className="error-text"><IconAlert size={18} /> <span>{error}</span></p> : null}
        </div>
      </div>

      {caps.external ? (
        <div className="field">
          <label className="check-row" htmlFor="provenance-external">
            <input id="provenance-external" type="checkbox" checked={useExternal} onChange={(e) => setUseExternal(e.target.checked)} />
            <span>Also ask Google&rsquo;s AI-image detector</span>
          </label>
          <p className="help">This sends the image to Google exactly as it is, including any hidden details such as the camera or location, so its Content Credentials can be checked. It works for JPEG, PNG and WebP only, and it is off unless you tick it.</p>
        </div>
      ) : null}

      <div className="dock">
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? "Checking\u2026" : "Check this file"}</button>
      </div>
    </form>
  );
}
