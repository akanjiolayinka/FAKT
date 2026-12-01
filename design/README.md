# FAKT design kit

The kit is three files: `tokens.css` (every raw value), `kit.css` (primitives built from tokens only) and this README (why). The rules are in `../design.md`. Screens compose kit classes and never write one-off styles.

## Decisions

- **One dark palette.** The references are dark and the mood is calm trust. A second palette is not needed for the hackathon. Contrast was measured: text 18:1, secondary text 7:1, control edges 3.45:1 on the surface.
- **White primary action.** The action colour never doubles as a state colour. Dice's yellow would clash with the amber "Misleading" state.
- **Pill buttons everywhere.** Both references use pills. Labels are plain text, so a pill always means "press".
- **Type:** Inter (body, 400) and Inter Tight (all titles, 500), self-hosted variable WOFF2, Latin subset, OFL licence. Files in `public/fonts/`.
- **Card text and button text are 1 px smaller than body** (15 against 16 on mobile). Card titles are smaller than section titles.
- **Verdict is a glyph plus a word**, in `.verdict[data-label]`. Colour is never the only signal.
- **Inline styles are forbidden.** The CSP has no `unsafe-inline` for styles in production.

## Tests

`tests/kit.test.ts` fails if `kit.css` contains a colour literal, uses a token that does not exist, loses a required token, uses italics, or breaks the card, button and title size order.

## Departures from the method

None recorded yet.

## Hierarchy

- Section titles use the title size (34 px on a phone, 52 px on a desktop) with a clear gap below. Items under a section use the heading size with a hairline above, so the title and its items never read as one level (2026-11-30, owner feedback on the landing page).
- The hero photograph is optional until a licensed real photo is added at `public/images/hero.jpg` with its credit in `public/images/CREDIT.txt`.
