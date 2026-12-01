"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconAlert } from "./Icons.tsx";
import { saveHistory } from "../lib/client/history.ts";

const EXAMPLES = [
  "Voter registration closes on 30 June at 5pm. Share with everyone!",
  "URGENT: Polling day has been moved to Friday. Tell your family.",
  "A candidate secretly owns twelve printing companies.",
];

export function CheckForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"text" | "url">("text");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fieldRef = useRef<HTMLTextAreaElement | HTMLInputElement>(null);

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
        body: JSON.stringify(mode === "text" ? { kind: "text", text: value } : { kind: "url", url: value }),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok || !data.id) {
        setError(data.error ?? "Something went wrong. Please try again.");
        setBusy(false);
        fieldRef.current?.focus();
        return;
      }
      saveHistory({ id: data.id, createdAt: new Date().toISOString(), snippet: value.slice(0, 120) });
      router.push(`/report/${data.id}`);
    } catch {
      setError("We could not reach FAKT. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="stack-lg">
      <div className="tabs" role="group" aria-label="What are you checking?">
        <button type="button" className="tab" aria-pressed={mode === "text"} onClick={() => setMode("text")}>Message</button>
        <button type="button" className="tab" aria-pressed={mode === "url"} onClick={() => setMode("url")}>Link</button>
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
              maxLength={20000}
            />
            <p id="claim-help" className="help">We read the text, find checkable claims and look for public sources. Nothing is posted anywhere.</p>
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
        <div className="stack">
          <p className="t-small">Try an example</p>
          <ul className="stack">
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

