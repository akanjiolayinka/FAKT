"use client";

import { useState } from "react";
import { IconAlert, IconCheck } from "./Icons.tsx";

type Found = { sha256: string; input: { text?: string; media?: { sha256: string; cleanedSha256: string } } };
type Result = { kind: "match" | "none" | "error"; message: string };

const ID_IN_TEXT = /([A-Za-z0-9_-]{22})\/?(?:[?#].*)?$/;

async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Runs entirely in the browser: the file never leaves the device. */
export function VerifyForm({ initialReport = "" }: { initialReport?: string }) {
  const [report, setReport] = useState(initialReport);
  const [fileName, setFileName] = useState("");
  const [hash, setHash] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function pick(file: File | undefined) {
    setResult(null);
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setHash("");
      setFileName("");
      setResult({ kind: "error", message: "That file is too large. Choose one under 25 MB." });
      return;
    }
    setFileName(file.name.slice(0, 80));
    setHash(await sha256Hex(await file.arrayBuffer()));
  }

  async function check(e: React.FormEvent) {
    e.preventDefault();
    setResult(null);
    const id = report.trim().match(ID_IN_TEXT)?.[1];
    if (!id) return setResult({ kind: "error", message: "Paste the report link or its 22-character code." });
    if (!hash) return setResult({ kind: "error", message: "Choose the file you want to check first." });
    setBusy(true);
    try {
      const res = await fetch(`/api/investigations/${id}`, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) {
        setResult({ kind: "error", message: "We could not find that report. It may have been deleted." });
      } else {
        const inv = (await res.json()) as Found;
        const m = inv.input.media;
        if (m && hash === m.sha256) {
          setResult({ kind: "match", message: "This is the exact file that was submitted for that report. Not a single byte differs." });
        } else if (m && hash === m.cleanedSha256) {
          setResult({ kind: "match", message: "This is the cleaned copy of the file from that report. Hidden data was removed, the picture is the same." });
        } else if (!m) {
          setResult({ kind: "none", message: "That report did not include a file, so there is nothing to compare." });
        } else {
          setResult({ kind: "none", message: "This file does not match the one in that report. It was changed, or it is a different file." });
        }
      }
    } catch {
      setResult({ kind: "error", message: "We could not reach FAKT. Check your connection and try again." });
    }
    setBusy(false);
  }

  return (
    <form className="stack-lg" onSubmit={check} noValidate>
      <div className="field">
        <label className="label" htmlFor="report">Report link or code</label>
        <input id="report" className="input" value={report} maxLength={300} autoComplete="off" spellCheck={false}
          onChange={(e) => setReport(e.target.value)} />
      </div>
      <div className="field">
        <label className="label" htmlFor="file">File to compare</label>
        <div className="file-pick">
          <span className="file-pick-control">
            <input id="file" className="file-pick-input" type="file" accept="image/jpeg,image/png,image/webp"
              aria-describedby="file-name file-help" onChange={(e) => pick(e.target.files?.[0])} />
            <span className="btn btn-secondary" aria-hidden="true">Choose a file</span>
          </span>
          <span id="file-name" className="file-pick-name">{fileName || "No file chosen"}</span>
        </div>
        <p id="file-help" className="help">The fingerprint is worked out on your device. The file is not uploaded.</p>
        {hash ? <p className="t-mono" aria-label={`Fingerprint of ${fileName}`}>{hash}</p> : null}
      </div>
      <div><button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? "Checking." : "Compare"}</button></div>
      <div role="status" aria-live="polite">
        {result ? (
          <p className={result.kind === "match" ? "callout" : "error-text"}>
            {result.kind === "match" ? <IconCheck size={18} /> : <IconAlert size={18} />} <span>{result.message}</span>
          </p>
        ) : null}
      </div>
    </form>
  );
}
