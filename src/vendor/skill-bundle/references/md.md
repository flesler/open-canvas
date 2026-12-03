# Markdown export

Read when you want the canvas as a document, not a picture.

```bash
open-canvas generate path/to/x.canvas.tsx -f md
```

Writes `<name>.md` (`--out` / `--name` / `--page` / `--selector` as usual). This is not the `check` text snapshot (`<out>/<stem>.check.txt`).

The file follows the page:

- Headings, body, and stats on one row (`**4,187** Deploys — hint · **89s** …`).
- Callouts as quotes with the tone in words: `> **Deployed** (success) — Build published to Pages.`
- Tables with no padding around pipes (`|App|Stack|`).
- Charts as their series table. A legend that the table does not already say (a pie's `Passing 75%`) stays above it. A reference line such as `SLO` or `Budget` is its own line. Axis ticks are not repeated.
- Short blocks that share a row stay on one line, joined with ` · `; side-by-side paragraphs stay apart.
- External links as `[text](url)`, in prose and table cells; a card that is one link (a quote with its source) is one `[…](url)` line. `#anchor` links keep only their text.
- A kicker beside a heading joins it (`## PART 1 · FOR REVIEWERS · Why…`); a list number drawn as its own element joins its item (`1. …`).
