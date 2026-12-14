# FAKT deck: slide text and speaker notes

Source for the refreshed deck (`deck_visuals` builds the slides from this). Twelve slides, about 5 minutes. Every claim here matches the code on 2026-12-14. Each slide marks what works **today** and what comes **next**. Never present a Next item as working.

Before presenting:
- Re-open the source of every statistic on slides 2 and 3 and check the number and the year.
- Run `bun run facts:verify` and the live demo claims on the morning of the demo.
- Remove the INEC emblem from the cover. FAKT is independent and must not look endorsed by the commission.

---

## 1. Cover

**FAKT**: Investigate. Verify. Know the facts.
Five icons (all real today): Check messages and links · Voice notes · Screenshots · Chat on Telegram and WhatsApp · Evidence you can open.
Footer: AI4Elections Hackathon 2026 · Independent project, not affiliated with INEC.

> Notes: "FAKT checks election claims the way they actually arrive: a forwarded message, a voice note, a screenshot. It shows you the evidence."

## 2. The problem (keep the current slide)

Electoral lies no longer arrive as text: 80% media-based (Google AMMEBA), 54% video in Nigeria 2023 (Dubawa), 127 claims checked by the coalition on the 2023 election days.

> Notes: one sentence per number. Don't read the sources aloud, but keep them on the slide.

## 3. The gap (keep, new last line)

12 hours to debunk · 5–30 minutes of human work per claim · 51% can't spot it unaided.
Last line: **Forwarding takes five seconds. FAKT closes the gap.**

## 4. A real case: even true news goes out of date

- **February 2026:** national newsrooms report INEC has set the presidential election for **20 February 2027**.
- **Later:** INEC's own calendar lists it for **16 January 2027**.
- A voice note today says "INEC fixed the presidential election for February 2027, share with everyone."
- FAKT: **Contradicted by Evidence.** "INEC's official schedule shows the election on 16 January 2027, not February." The February reports are shown as older, and the official calendar is linked.

> Notes: this is the strongest story. The message isn't invented; it was true news once. A search engine still surfaces the old reports. FAKT ranks the electoral body's own page above them and says why. Live: 8 out of 8 runs gave this answer.

## 5. What FAKT does

Send a message, a link, a voice note or a screenshot, on the web or in a chat. FAKT:
1. **Gets the words.** Speech-to-text for voice notes and video (Whisper); the words in a screenshot, read only from the copy with hidden data removed.
2. **Finds the claims** worth checking (one AI call).
3. **Gathers evidence**: official INEC facts copied word for word, Nigerian fact-checkers (Dubawa, Africa Check, FactCheckHub), national newsrooms.
4. **Compares** (one AI call), then **code checks the AI**: it drops any source the AI did not actually get from us, weighs sources by type, date and independence, and lowers labels the evidence cannot carry.
5. **Reports openly**: the label, a plain why, every source with its date, and what it could not check.

> Notes: "The AI reads and writes. Code decides what counts as evidence."

## 6. Four answers, never a bare tick

Supported · Contradicted · Misleading / Missing context · Inconclusive, plus **Under review** when a person is checking it. Each label is a word and a shape, never colour alone.
Every report says when it was checked, what was checked and what was not.

## 7. In the chat, where the claim already is

Screenshot of a Telegram or WhatsApp exchange: a voice note in, then "Listening…", then "CONTRADICTED" with one sentence, "I checked what was said in the voice note: …", and the report link.
Small print: 53% of Nigerian online news users get news on WhatsApp (Reuters Institute DNR 2025).

> Notes: Telegram works with a bot token. WhatsApp uses Meta's Cloud API and needs business verification for a public number. Say which one is live on the day.

## 8. People in the loop

- Anyone can press **Ask a person to review this**.
- FAKT queues reports itself when its own rules had to change the AI's label, or when a firm answer rests on thin evidence.
- A reviewer keeps or changes the label with a note. The automated label stays visible beside it.

## 9. A verifier you can trust, from the website to the files

- Strict content security policy, no third-party scripts or trackers, self-hosted fonts. `/security` shows the real headers live.
- Every link is fetched through an SSRF guard (no private or cloud-metadata addresses).
- Files are identified by content and fingerprinted (SHA-256). Location and camera data are removed from images, and files are never stored. `/verify` proves a file matches a report.
- The words FAKT reads from a file are signed. The report says whether the person edited them before checking.
- Chat webhooks are signature-checked. Chat ids are only stored as one-way hashes.
- Found and fixed in our own review: a crafted Office file that could inflate 375 MB from one upload.

## 10. Reads AI marks, honestly

The file check reads AI tags and Content Credentials (C2PA) in images, audio, video, PDF and Office files. These are clues, never a verdict. "No AI marks found" is not proof a file is real.

## 11. Cheap, fast, measured

| | Today |
|---|---|
| AI calls per message check | 2 (3 with a voice note or screenshot) |
| Tokens per check | about 1,300 |
| Cost per check | under a tenth of a US cent (Groq list price, check on the day) |
| Time | a few seconds; a voice note is transcribed in under a second |
| Tests | 199 automated tests, run on every change |
| Runtime dependencies | 3 (Next.js, React, React DOM) |
| Official facts | 5, re-checked word for word against INEC's pages with one command |

## 12. Next, and the ask

**Next:** Yoruba, Hausa, Igbo and Pidgin (with native-speaker review) · video keyframes and earlier-copy image search · a public API for newsrooms and observers · a hosted database and shared limits for election-day load.
**Who it's for:** voters first; journalists, election observers and civil society.
Closing line: *A citizen cannot investigate every claim they receive. FAKT can.*
QR code to the live site and the bot.
