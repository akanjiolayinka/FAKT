# FAKT design

Source of truth for how FAKT looks and reads. Every screen is composed from `design/tokens.css` and `design/kit.css`. A screen never invents a style. If something is missing, add it to the kit.

Direction (updated to match the team deck): light, warm paper background, navy ink, one green, Space Grotesk titles, solid label chips, white cards with a hairline border, and one dark navy band per page. Earlier text below that says dark, no uppercase or no badges is superseded by this. Original direction: calm, dark, photo-led and precise. Mobile first, in the manner of the Dice iOS app (full-bleed imagery, big readable titles, one bright action at the bottom, sheets that rise from below). The landing page follows the Photon layout: a large two-line headline, a short sentence, two buttons, then one large visual.

Trust is the feeling. The design says "you can check this yourself", so it is quiet, legible and never loud.

Note on references: the "hallmark" skill named in the brief is not installed here. This file applies the `ui-design` skill method instead, plus the twelve rules below. If you meant a different skill, share it and we reconcile.

## Liveliness (added after owner feedback)

A bare page reads as untrustworthy. The landing page now shows the product at work: a labelled example check in the hero (steps, verdict, one source), a row of three verifiable facts, numbered step cards, three example outcomes and a closing call to action. Rules:

- Show real product output, never decoration. Anything illustrative says so on the page (Example check, Sample sources).
- Atmosphere is two soft radial glows (--glow-a, --glow-b) and one tinted surface (--surface-tint). No gradients on text, no blobs.
- Ambient motion is one slow loop, stops under prefers-reduced-motion, and never hides content.
- Rules 11 and 13 still apply. A real photograph replaces the example card if one is supplied.

## Deck pattern (current, wins over older rules below)

- Page --bg #f7f7f5, cards --surface white with a hairline and soft shadow, ink --text #0f1b2d. Light only; there is no dark mode.
- Titles: Space Grotesk 600. Body: Inter 400. Section kickers are small uppercase green text with wide tracking.
- Assessment labels are solid chips (green, red, amber, grey, blue) with a glyph and an uppercase word. Amber and grey chips use navy text. This replaces the earlier plain-text label rule.
- One .band (navy) section per page for the key explainer, as in the deck.
- Dashboard: quiet chrome, one moment. The evidence scale in "Latest check" (each source a block as long as its weight, tier fill, dashed Moderate/Strong marks) is the only rich colour. Weights are shown as mono ledger figures to two decimals, and nowhere else.
- App screens: a kicker, a title, then panels. The dashboard (/history) shows summary tiles and the recent checks as cards.

## Rules (binding)

1. Use a small, consistent type scale.
2. Card titles are smaller than section titles.
3. Body text is weight 400. Titles are 400 or 500.
4. Straight titles. No italics anywhere.
5. Card text is 1 px smaller than similar text outside cards.
6. Button text is 1 px smaller than the surrounding text.
7. The larger the font, the tighter the letter spacing.
8. Large titles use tight line height.
9. Leave breathing room between sections.
10. Balance multi-line titles. No orphan word on the last line (`text-wrap: balance`).
11. Remove decorative labels, badges and redundant buttons.
12. One sans-serif family for body text and one family for all titles.
13. Real, high-quality photographs over illustration or stock graphics.

## Typography

Fonts are self-hosted WOFF2 (variable, Latin subset, OFL licence). No font CDN.

- **Body:** Inter, weight 400.
- **Titles:** Inter Tight, weight 400 or 500. One family for every title, from hero to card.
- Fallback: `system-ui, sans-serif`. Use `font-display: swap` and preload the two files.
- Numbers in tables and hashes use `font-variant-numeric: tabular-nums`. Monospace only for hashes and code.

### Scale (mobile / desktop)

| Token | Use | Size mobile | Size desktop | Line height | Letter spacing | Weight | Family |
|---|---|---|---|---|---|---|---|
| `--text-hero` | Landing headline | 40 px | 64 px | 1.02 | -0.035em | 500 | Titles |
| `--text-title` | Page and section titles | 34 px | 52 px | 1.05 | -0.03em | 500 | Titles |
| `--text-heading` | Subsection titles | 20 px | 24 px | 1.2 | -0.015em | 500 | Titles |
| `--text-card-title` | Card titles | 17 px | 18 px | 1.25 | -0.01em | 500 | Titles |
| `--text-body` | Body, forms | 16 px | 17 px | 1.5 | 0 | 400 | Body |
| `--text-card` | Text inside cards | 15 px | 16 px | 1.45 | 0 | 400 | Body |
| `--text-button` | Buttons (surrounded by 16) | 15 px | 16 px | 1 | 0 | 500 | Body |
| `--text-small` | Dates, captions, meta | 13 px | 14 px | 1.4 | 0.005em | 400 | Body |

Notes:

- Card title (17) is smaller than section title (28). Card text (15) is 1 px under body (16). Button text (15) is 1 px under surrounding body text (16).
- Minimum text size is 13 px. Nothing smaller, ever.
- Scale desktop sizes with `clamp()` between the two columns. Do not add sizes.
- Titles use `text-wrap: balance`. Body uses `text-wrap: pretty`. Line length is 45 to 75 characters.
- Sentence case everywhere. No all caps, no tracked uppercase labels, no italics. Emphasis is a word choice, not a style.

## Colour

One dark palette, because the reference and the trust mood are dark. Every value lives in `tokens.css`. Contrast ratios below are measured, not estimated; re-measure with `scripts/color.py` from the `ui-design` skill when a value changes.

| Token | Value | Use | Contrast |
|---|---|---|---|
| `--bg` | `#0B0B0C` | Page | |
| `--surface` | `#151517` | Cards, sheets, inputs | |
| `--surface-raised` | `#1D1D20` | Pressed or hover surface | |
| `--hairline` | `#26262A` | Decorative dividers only | 1.31 on bg |
| `--edge` | `#6B6B72` | Input and control borders | 3.45 on surface |
| `--text` | `#F5F5F2` | Primary text | 18.0 on bg |
| `--text-2` | `#A1A1A6` | Secondary text | 7.1 on surface |
| `--text-3` | `#8A8A90` | Meta, placeholders | 5.3 on surface |
| `--action` | `#FFFFFF` | Primary button fill | 21 with `#000` text |
| `--on-action` | `#000000` | Text on primary | |
| `--focus` | `#6CB6FF` | Focus ring, 2 px with 2 px offset | 9.2 on bg |

### Assessment states

State colour reports, the action colour acts, and they never share a hue. The primary button is white, so no state colour doubles as an action.

| Label | Colour | Glyph |
|---|---|---|
| Supported by Evidence | `--ok` `#4ADE80` (10.5) | check in a circle |
| Contradicted by Evidence | `--bad` `#FF6B6B` (6.6) | cross in a circle |
| Misleading / Missing Context | `--warn` `#F5B942` (10.3) | partial circle |
| Inconclusive | `--neutral` `#B4B4BA` (8.8) | question mark in a circle |
| Under Review | `--info` `#6CB6FF` (8.5) | clock |

- A state is always a word plus a glyph. Colour is never the only signal.
- States are drawn as an icon and text, not as filled pill badges (rule 11). The label sits above the explanation in `--text` weight 500, with the glyph in the state colour.
- Inconclusive is neutral and calm. It is a respectable result, not an error.
- The logo is always the logo. It is never tinted to show state.

## Layout and spacing

- Spacing tokens on a 4 px base: 4, 8, 12, 16, 24, 32, 48, 72, 112.
- Page margin: 20 px on mobile, 32 px on tablet, centred content max width 1120 px on desktop. Reading column max width 640 px.
- Between sections: 72 px mobile, 112 px desktop (rule 9). Inside a card: 20 px padding. Between related items: 12 to 16 px.
- Radii: card 20 px, input 14 px, sheet top corners 28 px, button pill (999 px). Tags and labels are plain text, not pills.
- Fewer boxes. One card of rows beats three cards. One surface style per screen.
- Elevation by tone, not shadows: `--bg` then `--surface` then `--surface-raised`. A sheet over content may use one soft shadow token.
- Motion: 150 ms for state changes, 250 ms for sheets, ease-out. All ambient motion stops under `prefers-reduced-motion`.

## Components

Each exists once in the kit.

- **Button primary:** white fill, black text, pill, 52 px tall, full width on mobile, at most one per group. **Button secondary:** transparent, 1 px `--edge` border, `--text`. Cancel is always secondary. Hover and press use a token tint. A disabled button keeps its variant and looks unavailable.
- **Link:** `--text` with an underline; the underline stays visible.
- **Text area (the main input):** large, 16 px minimum so iOS does not zoom, visible label above it, helper line below, a character count that is only shown when near the limit. It never loses typed text on error.
- **Bottom sheet:** native `<dialog>`, rises from the bottom on mobile and centres on desktop, with a close button in its head (icon-only, 44 px, `aria-label`), Escape to close, and a backdrop.
- **Bottom navigation (app):** at most three items (Check, History, Security), 56 px tall, icon plus word, current item shown by `--text` and a filled icon, never by the action colour.
- **Report card:** the answer first (state glyph, label, one-sentence summary), then the plain-language explanation, then evidence rows.
- **Evidence row:** source name, date, one excerpt of at most about 300 characters, and a link that opens the original in a new tab with `rel="noopener noreferrer"`. A small word says "supports" or "contradicts" with its glyph.
- **Progress:** a plain list of steps with an `aria-live="polite"` region, e.g. "Reading your text", "Finding sources", "Comparing". No spinner on its own.
- **Integrity line:** file name, SHA-256 in monospace with a copy button, and the words "Metadata removed".

## Screens (jobs map)

| Person's job | Screen | Its one question | Primary action |
|---|---|---|---|
| "Is this message true before I share it?" | Check (home) | What do you want to check? | Check this |
| "What did FAKT find and why?" | Report | Can I trust this answer and see why? | Open source |
| "Show me what I checked before" | History | Which report was it? | Open report |
| "How is my data handled?" | Security | Is it safe to use? | None (read) |
| "What is FAKT?" (first visit) | Landing | Why should I use this? | Check a claim |

Every job has one screen. A screen without a job is cut.

### Landing (Photon-style, mobile first)

1. Slim top bar: logo left, one text link ("Security") and one button ("Check a claim") right. On mobile only the logo and the button.
2. Hero: two-line balanced headline, for example "Check the claim. See the evidence." Then one sentence of 16 px secondary text. Then the primary and secondary buttons ("Check a claim", "How it works").
3. One large real photograph, full-bleed on mobile with rounded top corners, showing real people in a real election setting (licensed or original, with alt text). A subtle dark gradient at the bottom for legibility. It sits where Photon places its colour band.
4. Three short steps in a single row of text (Paste, Find sources, Read the evidence), no icons.
5. A security band with three plain statements and a link to `/security`.
6. Footer with the disclaimer: investigative aid, not an authority.

No logo strip of fake partners, no badges, no stats we cannot back up.

### Check (app home)

Full-height dark screen. Title, one text area, a link to switch to "Add a link or file", and the primary button pinned at the bottom of the screen, above the safe area. Three tappable example claims below the input for the demo.

### Report

Top: label with glyph and a one-line summary. Then the explanation (2 to 4 sentences). Then "Evidence" as a single list. Then "What we could not check". Last: integrity line, date checked, "Automated result", and "Delete this report". Sharing is one action in the head.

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

- Buttons are pills everywhere (as in both references), not 8 px. Labels are plain text instead of pills, so a pill always means "press".
- Primary action is white, not yellow like Dice, so the action colour never collides with the amber "Misleading" state.
