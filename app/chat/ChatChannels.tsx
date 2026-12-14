"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IconExternal, IconInfo } from "../../components/Icons.tsx";

type Channels = { telegram: string | null; whatsapp: string | null };

export function ChatChannels() {
  const [channels, setChannels] = useState<Channels | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/messaging", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("bad"))))
      .then((data: Partial<Channels>) => {
        if (!alive) return;
        setChannels({
          telegram: typeof data.telegram === "string" && data.telegram.trim() ? data.telegram.trim() : null,
          whatsapp: typeof data.whatsapp === "string" && data.whatsapp.trim() ? data.whatsapp.trim() : null,
        });
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => { alive = false; };
  }, []);

  if (failed) {
    return (
      <div className="callout" role="status" aria-live="polite">
        <IconInfo />
        <p>We could not check which chat bots are active right now. You can still <Link className="link" href="/check">check a claim on the web</Link>.</p>
      </div>
    );
  }

  if (!channels) {
    return <p className="t-secondary" aria-busy="true">Checking active chat channels&hellip;</p>;
  }

  const tgHandle = channels.telegram ? channels.telegram.replace(/^@/, "") : null;
  const waDigits = channels.whatsapp ? channels.whatsapp.replace(/[^\d]/g, "") : null;

  if (!tgHandle && !waDigits) {
    return (
      <div className="panel reading stack">
        <h2 className="t-card-title">Chat bots are not active on this server yet</h2>
        <p className="t-secondary">
          Telegram and WhatsApp bots appear here automatically once their keys and public address are configured. In the meantime, you can check any message, link, screenshot, or short voice note on the web.
        </p>
        <div>
          <Link className="btn btn-primary" href="/check">Check a claim on the web</Link>
        </div>
      </div>
    );
  }

  return (
    <ul className="outcomes">
      {tgHandle ? (
        <li className="card stack">
          <p className="kicker">Telegram</p>
          <h2 className="t-card-title">@{tgHandle}</h2>
          <p className="t-secondary">Forward a suspicious message or voice note to the FAKT bot on Telegram.</p>
          <div>
            <a className="btn btn-primary" href={`https://t.me/${encodeURIComponent(tgHandle)}`} target="_blank" rel="noopener noreferrer">
              Open in Telegram <IconExternal />
            </a>
          </div>
        </li>
      ) : null}
      {channels.whatsapp && waDigits ? (
        <li className="card stack">
          <p className="kicker">WhatsApp</p>
          <h2 className="t-card-title">{channels.whatsapp}</h2>
          <p className="t-secondary">Send or forward a suspicious text or voice note to FAKT on WhatsApp.</p>
          <div>
            <a className="btn btn-primary" href={`https://wa.me/${encodeURIComponent(waDigits)}`} target="_blank" rel="noopener noreferrer">
              Open in WhatsApp <IconExternal />
            </a>
          </div>
        </li>
      ) : null}
    </ul>
  );
}
