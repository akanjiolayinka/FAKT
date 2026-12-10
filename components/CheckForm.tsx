"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconAlert, IconCheck } from "./Icons.tsx";
import { saveHistory } from "../lib/client/history.ts";
import type { Media } from "../lib/types.ts";

const EXAMPLES = [
  "Voter registration closes on 30 June at 5pm. Share with everyone!",
  "URGENT: Polling day has been moved to Friday. Tell your family.",
  "Official results will be announced on WhatsApp, join the group.",
  "A candidate secretly owns twelve printing companies.",
];

const SUBMIT_TIMEOUT_MS = 15_000;
const ATTACH_TIMEOUT_MS = 15_000;

function timeoutMessage(e: unknown, fallback: string): string {
  return e instanceof DOMException && e.name === "TimeoutError" ? "That took too long. Please try again." : fallback;
}

export function CheckForm({ maxChars = 4000 }: { maxChars?: number }) {
  const router = useRouter();
  const [mode, setMode] = useState<"text" | "url">("text");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [media, setMedia] = useState<Media | null>(null);
  const [mediaReceipt, setMediaReceipt] = useState("");
  const [mediaName, setMediaName] = useState("");
  const [mediaError, setMediaError] = useState("");
  const [mediaBusy, setMediaBusy] = useState(false);

  async function attach(file: File | undefined) {
    setMediaError("");
    if (!file) return;
    setMediaBusy(true);
    try {
      const res = await fetch("/api/media", { method: "POST", body: file, signal: AbortSignal.timeout(ATTACH_TIMEOUT_MS) });
      const data = (await res.json().catch(() => ({}))) as Partial<Media> & { error?: string; receipt?: string };
      if (!res.ok || !data.sha256 || !data.receipt) {
        setMedia(null);
        setMediaReceipt("");
        setMediaError(data.error ?? "We could not read that image.");
      } else {
        setMedia({ type: data.type!, sha256: data.sha256, cleanedSha256: data.cleanedSha256!, removed: data.removed ?? [] });
        setMediaReceipt(data.receipt);
        setMediaName(file.name.slice(0, 80));
      }
    } catch (e) {
      setMediaError(timeoutMessage(e, "We could not reach FAKT. Check your connection and try again."));
    }
    setMediaBusy(false);
  }
  const fieldRef = useRef<HTMLTextAreaElement | HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function switchMode(next: "text" | "url") {
    setMode(next);
    setError("");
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
    <form onSubmit={submit} noValidate className="stack-lg">
      <div className="tabs" role="group" aria-label="What are you checking?">
        <button type="button" className="tab" aria-pressed={mode === "text"} onClick={() => switchMode("text")}>Message</button>
        <button type="button" className="tab" aria-pressed={mode === "url"} onClick={() => switchMode("url")}>Link</button>
      </div>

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
        <div id="claim-error" role="alert">
          {error ? (
            <p className="error-text"><IconAlert size={18} /> <span>{error}</span></p>
          ) : null}
        </div>
      </div>

      {mode === "text" ? (
        <div className="field">
          <label className="label" htmlFor="shot">Add a screenshot (optional)</label>
          <input
            id="shot"
            ref={fileRef}
            className="input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-describedby="shot-help shot-status"
            onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ""; }}
          />
          <p id="shot-help" className="help">
            We remove hidden data such as location, then record a fingerprint. We do not keep the image. FAKT checks words,
            so paste the text from the image above.
          </p>
          <div id="shot-status" role="status" aria-live="polite" className="stack">
            {mediaBusy ? <p className="t-secondary">Checking the image&hellip;</p> : null}
            {mediaError ? <p className="error-text"><IconAlert size={18} /> <span>{mediaError}</span></p> : null}
            {media ? (
              <div className="callout">
                <IconCheck size={20} />
                <div className="stack">
                  <p>{mediaName || "Image"} added. {media.removed.length ? `Removed: ${media.removed.join(", ").toLowerCase()}.` : "No hidden data was found."}</p>
                  <p className="t-mono">{media.sha256}</p>
                  <div><button type="button" className="btn btn-secondary" onClick={() => { setMedia(null); setMediaReceipt(""); fileRef.current?.focus(); }}>Remove image</button></div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {mode === "text" ? (
        <div className="stack">
          <p id="examples-title" className="t-small">Try an example</p>
          <ul className="stack" aria-labelledby="examples-title">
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
  );
}

