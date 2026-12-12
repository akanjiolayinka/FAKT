# FAKT design

Source of truth for how FAKT looks and reads. Every screen is composed from `design/tokens.css` and `design/kit.css`. A screen never invents a style. If something is missing, add it to the kit.

Direction: light, warm paper background (`#f7f7f5`), navy ink (`#0f1b2d`), one green (`#15803d`), Space Grotesk titles, Inter body, solid label chips, white cards with a hairline border and soft shadow, and one dark navy `.band` per page. Light only; there is no dark mode.

Trust is the feeling. The design says "you can check this yourself", so it is quiet, legible and never loud.

## Liveliness

A bare page reads as untrustworthy. The landing page shows the product at work: a labelled example check in the hero (steps, verdict, one source), a row of three verifiable facts, numbered step cards, three example outcomes and a closing call to action. Rules:

- Show real product output, never decoration. Anything illustrative says so on the page (Example check, Sample sources).
- Atmosphere is two soft radial glows (`--glow-a`, `--glow-b`) and one tinted surface (`--surface-tint`). No gradients on text, no blobs.
- Ambient motion is one slow loop, stops under `prefers-reduced-motion`, and never hides content.
- A real photograph replaces the example card if one is supplied (`public/images/hero.jpg` with credit in `public/images/CREDIT.txt`).

## Deck pattern

- Page `--bg` `#f7f7f5`, cards `--surface` white with a hairline and soft shadow, ink `--text` `#0f1b2d`. Light only; there is no dark mode.
- Titles: Space Grotesk 600. Body: Inter 400. Section kickers are small uppercase green text with wide tracking.
- Assessment labels are solid chips (green, red, amber, grey, blue) with a glyph and an uppercase word. Amber and grey chips use navy text.
- One `.band` (navy) section per page for the key explainer.
- Dashboard: quiet chrome, one moment. The evidence scale in "Latest check" (each source a block as long as its weight, tier fill, dashed Moderate/Strong marks) is the only rich colour. Weights are shown as mono ledger figures to two decimals, and nowhere else.
- App screens: a kicker, a title, then panels. The dashboard (`/history`) shows summary tiles and the recent checks as cards.

## Rules (binding)

1. Use a small, consistent type scale.
2. Card titles are smaller than section titles.
3. Body text is weight 400. Titles are weight 600 (`--weight-title`).
4. Straight titles. No italics anywhere.
5. Card text is 1 px smaller than similar text outside cards.
6. Button text is 1 px smaller than the surrounding text.
7. The larger the font, the tighter the letter spacing.
8. Large titles use tight line height.
9. Leave breathing room between sections.
10. Balance multi-line titles. No orphan word on the last line (`text-wrap: balance`).
11. Remove decorative labels, badges and redundant buttons.
12. One sans-serif family for body text (`Inter`) and one family for all titles (`Space Grotesk`).
13. Real, high-quality photographs over illustration or stock graphics.

## Typography

Fonts are self-hosted WOFF2 in `public/fonts/` (variable, Latin subset, OFL licence). No font CDN.

- **Body:** Inter, weight 400 (`inter-latin-wght.woff2`).
- **Titles:** Space Grotesk, weight 600 (`space-grotesk-latin-wght.woff2`). One family for every title, from hero to card.
- Fallback: `system-ui, sans-serif`. Both files are preloaded in `app/layout.tsx` with `font-display: swap`.
- Numbers in tables, weights and hashes use `font-variant-numeric: tabular-nums`. Monospace (`--font-mono`) only for hashes, code and ledger weights.

### Scale (mobile / desktop)

| Token | Use | Size mobile | Size desktop | Line height | Letter spacing | Weight | Family |
|---|---|---|---|---|---|---|---|
| `--text-hero` | Landing headline | 40 px | 64 px | 1.02 | -0.03em | 600 | Space Grotesk |
| `--text-title` | Page and section titles | 34 px | 52 px | 1.05 | -0.02em | 600 | Space Grotesk |
| `--text-heading` | Subsection titles | 20 px | 24 px | 1.2 | -0.01em | 600 | Space Grotesk |
| `--text-card-title` | Card titles | 17 px | 18 px | 1.25 | -0.005em | 600 | Space Grotesk |
| `--text-body` | Body, forms | 16 px | 17 px | 1.5 | 0 | 400 | Inter |
| `--text-card` | Text inside cards | 15 px | 16 px | 1.45 | 0 | 400 | Inter |
| `--text-button` | Buttons (surrounded by 16) | 15 px | 16 px | 1 | 0 | 500 | Inter |
| `--text-small` | Dates, captions, meta | 13 px | 14 px | 1.4 | 0.005em | 400 | Inter |

Notes:

- Card title (17) is smaller than section title (34). Card text (15) is 1 px under body (16). Button text (15) is 1 px under surrounding body text (16).
- Minimum text size is 13 px. Nothing smaller, ever.
- Desktop sizes step up at `min-width: 48rem` in `design/tokens.css`. Do not add extra sizes.
- Titles use `text-wrap: balance`. Body uses `text-wrap: pretty`. Reading column max width is `40rem` (640 px).
- Sentence case for headings and prose. Uppercase with wide tracking (`--label-tracking: 0.12em`) is reserved for section kickers and assessment chips. No italics anywhere.

## Colour

One light palette: warm paper, navy ink, one green, and one dark navy `.band` surface. Every value lives in `design/tokens.css`.

| Token | Value | Use |
|---|---|---|
| `--bg` | `#f7f7f5` | Page background |
| `--surface` | `#ffffff` | Cards, panels, inputs |
| `--surface-raised` | `#efefeb` | Subtle hover or secondary surface |
| `--hairline` | `#e1e3e6` | Card borders and dividers |
| `--edge` | `#7a8494` | Input and control borders |
| `--text` | `#0f1b2d` | Primary ink |
| `--text-2` | `#475467` | Secondary text |
| `--text-3` | `#5b6678` | Meta, placeholders |
| `--action` | `#0f1b2d` | Primary button fill |
| `--on-action` | `#ffffff` | Text on primary button |
| `--focus` | `#1d5fd1` | Focus ring, 2 px with 2 px offset |
| `--brand` | `#15803d` | Green accent (kickers, official tier) |
| `--band-bg` | `#0f1b2d` | Dark navy band background |
| `--band-text` | `#ffffff` | Primary text on navy band |
| `--band-text-2` | `#b4bfce` | Secondary text on navy band |

### Assessment states

State colour reports, the action colour acts, and they never share a hue. The primary button is navy (`#0f1b2d`), so no state colour doubles as an action.

| Label | Text / glyph | Chip fill | Chip text | Glyph |
|---|---|---|---|---|
| Supported by Evidence | `--ok` `#15803d` | `--chip-ok` `#15803d` | `#ffffff` | check in a circle |
| Contradicted by Evidence | `--bad` `#b42318` | `--chip-bad` `#b42318` | `#ffffff` | cross in a circle |
| Misleading / Missing Context | `--warn` `#b45309` | `--chip-warn` `#e0a12e` | `--chip-warn-text` `#0f1b2d` | partial circle |
| Inconclusive | `--neutral` `#5b6678` | `--chip-neutral` `#dfe4ea` | `--chip-neutral-text` `#0f1b2d` | question mark in a circle |
| Under Review | `--info` `#1d5fd1` | `--chip-info` `#1d5fd1` | `#ffffff` | clock |

- A state is always a word plus a glyph. Colour is never the only signal.
- States are drawn as solid chips (`.verdict[data-label]`) with a glyph and uppercase label text. Amber and grey chips use navy text for contrast.
- Inconclusive is neutral and calm. It is a respectable result, not an error.
- The logo is always the logo. It is never tinted to show state.

## Layout and spacing

- Spacing tokens on a 4 px base: 4, 8, 12, 16, 24, 32, 48, 72, 112.
- Page margin: 20 px (`1.25rem`) on mobile, 32 px (`2rem`) on desktop, centred content max width 1120 px (`70rem`). Reading column max width 640 px (`40rem`).
- Between sections: 72 px (`--space-8`) mobile, 112 px (`--space-9`) desktop (rule 9).
- Radii: card 12 px (`0.75rem`), input 10 px (`0.625rem`), sheet 16 px (`1rem`), chip 4 px (`0.25rem`), button pill (`999px`).
- Fewer boxes. One card of rows beats three cards. One surface style per screen.
- Cards sit on `--surface` (`#ffffff`) with a 1 px `--hairline` border and `--shadow-card`. Sheets use `--shadow-sheet`.
- Motion: 150 ms for state changes, 250 ms for sheets, ease-out. All ambient motion stops under `prefers-reduced-motion`.

## Components

Each exists once in the kit.

- **Button primary:** navy `--action` fill, white `--on-action` text, pill, 52 px tall, full width on mobile, at most one per group. **Button secondary:** transparent, 1 px `--edge` border, `--text`. Cancel is always secondary. A disabled button keeps its variant and looks unavailable.
- **Link:** `--text` with an underline; the underline stays visible.
- **Text area (the main input):** large, 16 px minimum so iOS does not zoom, visible label above it, helper line below, a character count that is only shown when near the limit. It never loses typed text on error.
- **Bottom sheet:** native `<dialog>`, rises from the bottom on mobile and centres on desktop, with a close button in its head (icon-only, 44 px, `aria-label`), Escape to close, and a backdrop.
- **Navigation:** slim top bar and mobile bottom navigation, 44 px+ targets, current item clearly marked without relying on colour alone.
- **Report card:** the answer first (state glyph, solid label chip, strength meter, one-sentence summary), then the plain-language explanation, then evidence rows.
- **Evidence row:** source name, date, tier tag, weight, one excerpt of at most about 300 characters, and a link that opens the original in a new tab with `rel="noopener noreferrer"`. A small word says "Supports", "Contradicts", or "Adds context" with its glyph.
- **Progress:** a plain list of steps with an `aria-live="polite"` region, e.g. "Reading what you sent", "Finding public sources", "Comparing the claims with the evidence". No spinner on its own.
- **Integrity line:** file name, SHA-256 in monospace with a copy button, and what hidden metadata was removed.

## Screens (jobs map)

| Person's job | Screen | Its one question | Primary action |
|---|---|---|---|
| "What is FAKT?" (first visit) | Landing (`/`) | Why should I use this? | Check a claim |
| "Is this message true before I share it?" | Check (`/check`) | What do you want to check? | Check this |
| "What did FAKT find and why?" | Report (`/report/[id]`) | Can I trust this answer and see why? | Copy summary / Open source |
| "Show me what I checked before" | History (`/history`) | Which report was it? | Open report |
| "How does FAKT weigh sources?" | Method (`/method`) | How are sources scored? | None (read) |
| "Does this file match a report?" | Verify (`/verify`) | Is this the exact same file? | Verify fingerprint |
| "How is my data handled?" | Security (`/security`) | Is it safe to use? | None (read) |

Every job has one screen. A screen without a job is cut.

### Landing (`/`)

1. Slim top bar: logo left, navigation links and primary "Check a claim" button right.
2. Hero: two-line balanced headline ("Check the claim. See the evidence."), short secondary text, primary and secondary buttons, and an illustrative example check card.
3. Three verifiable fact tiles (5 plain labels, 0 outside scripts, 2 AI calls at most).
4. One dark navy `.band` ("How it works"): three numbered steps and safeguard tags.
5. Context section ("Why this matters"), example outcomes, "Not AI alone" pipeline and rule weights, security highlights, and closing CTA.
6. Footer with the disclaimer: investigative aid, not an authority.

No logo strip of fake partners, no badges, no stats we cannot back up.

### Check (`/check`)

Light paper screen with a kicker, title, mode tabs (Message, Link, and simulated Image/Video/Document demos), one main input, optional screenshot integrity attachment, tappable example claims, and the primary button pinned at the bottom.

### Report (`/report/[id]`)

Top: kicker, checked date, solid verdict chip with glyph, strength meter, summary, and explanation (2 to 4 sentences). Then "Evidence" per claim with weighing bars and verified sources, "What we could not check", and a sidebar with warning signs, what you sent, SHA-256 integrity, "An investigative aid, not an authority", and "Delete report" (creator-only). Simulated media demo reports show an explicit "Demonstration: your file was not examined" notice before the label chip.

## Imagery

- Real photographs only: licensed, or taken by the team, with permission. Credit them in the footer. No AI-generated people, no clip-art.
- Serve responsive sizes (`srcset`), WebP or AVIF, `width` and `height` set, lazy-loaded below the fold, with meaningful `alt` text or empty `alt` for decorative use.
- Self-hosted only. Strip metadata from every image we ship.

## Writing

- Plain, short, specific. "We found two sources that disagree with this." Not "Analysis complete."
- No fear language, no exclamation marks, no emoji.
- Buttons say what they do: "Check this", "Open source", "Delete report".
- Errors say what happened and what to do next, next to the thing that caused them.
- Do not call a result "fake" or "true". Use the five labels.

## Accessibility

- WCAG 2.2 AA. Text contrast is at least 4.5:1, control edges at least 3:1 against their surface, focus ring always visible.
- Targets at least 44 px. Full keyboard operation. Logical heading order with one `h1` per page.
- Live regions for progress and errors. Form fields have programmatic labels.
- Forced-colours mode: selected, current and focused states use borders or outlines, not just shadows or backgrounds.
- Text a person types wraps completely, including long words (`overflow-wrap: anywhere`). No truncation with ellipsis.
- Test at 320, 360 and 390 px, at 200% zoom, with a screen reader on the Check and Report screens, and with reduced motion on.

## Kit files (to create first)

- `design/tokens.css`: every raw value above as a custom property, and nothing else.
- `design/kit.css`: primitives built only from tokens, with zero-specificity resets (`:where()`), a root rule for `overflow-wrap`, and the focus ring set once.
- `design/README.md`: the reasons behind choices, and every departure from these rules, with the date.
- A unit test that fails if `kit.css` contains a colour literal or if a required token is missing.

## Recorded departures

- Buttons are pills everywhere (`999px`), while verdict chips use a small radius (`4px`), so a pill always means "press".
- Primary action is navy (`#0f1b2d`) with white text, so the action colour never collides with any assessment state hue.
- Switched from the original dark palette and Inter Tight to the team deck's light warm-paper/navy palette, Space Grotesk titles, and solid verdict chips.
