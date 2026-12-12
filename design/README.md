# FAKT design kit

The kit is three files: `tokens.css` (every raw value), `kit.css` (primitives built from tokens only) and this README (why). The rules are in `../design.md`. Screens compose kit classes and never write one-off styles.

## Decisions

- **One light palette.** Warm paper (`#f7f7f5`), white cards (`#ffffff`), navy ink (`#0f1b2d`), one green (`#15803d`), and one dark navy `.band` per page. Light only; there is no dark mode.
- **Navy primary action.** Primary buttons use `#0f1b2d` with white text, so the action colour never doubles as an assessment state colour.
- **Pill buttons everywhere.** Buttons use `999px` radius; assessment chips use a small `4px` radius, so a pill always means "press".
- **Type:** Inter (body, 400) and Space Grotesk (all titles, 600), self-hosted variable WOFF2, Latin subset, OFL licence. Files in `public/fonts/` (`inter-latin-wght.woff2`, `space-grotesk-latin-wght.woff2`), preloaded in `app/layout.tsx`.
- **Card text and button text are 1 px smaller than body** (15 against 16 on mobile). Card titles are smaller than section titles.
- **Verdict is a glyph plus a word**, in `.verdict[data-label]` solid chips (amber and grey chips use navy text). Colour is never the only signal.
- **Inline styles are forbidden.** The CSP has no `unsafe-inline` for styles in production.

## Tests

`tests/kit.test.ts` fails if `kit.css` contains a colour literal, uses a token that does not exist, loses a required token, uses italics, or breaks the card, button and title size order.

## Departures from the method

None recorded yet.

## Hierarchy

- Section titles use the title size (34 px on a phone, 52 px on a desktop) with a clear gap below. Items under a section use the heading size with a hairline above, so the title and its items never read as one level (2026-11-30, owner feedback on the landing page).
- The hero photograph is optional until a licensed real photo is added at `public/images/hero.jpg` with its credit in `public/images/CREDIT.txt`.
