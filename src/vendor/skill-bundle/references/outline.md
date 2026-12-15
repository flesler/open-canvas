# outline reference

The stdout explains itself. This page covers what a finished canvas looks like in it, what it leaves out, and how its checks decide. `outline` only shows the page: `check` reports the same `TEXT`, `DATA ⚠`, `CONSOLE` and `SIZE ⚠` problems with a verdict.

## What a finished canvas looks like

|Aim|In the output|
|---|---|
|Lead with the takeaway|Page 1 opens with the `h1` and `stat`s that state the result; detail and appendix tables go on later pages.|
|One idea per page|Each `PAGE` reads as one story: headline, evidence, caveat. Heights within ~15%, so `--min-height max` adds little blank.|
|Readable at print size|`check` prints `OK`; charts show `smallest text` of 11px or more (8px is the floor).|
|No dead space|No `⚠ Npx empty at the bottom`: size cards to their content, pair side-by-side cards of similar height.|
|Every block identifiable|Cards have titles; hand-drawn `<svg role="img">` has an `aria-label` saying what it shows (named here and for screen readers).|
|Every view checked|Rerun with `--state key=value` for each tab or toggle.|

## Not shown

- Series colors, fonts, images, chart data points, table cells. Text contrast is a `check` warning. Use `generate --formats png --page N` when two series look the same or the page holds a picture.
- Layout `div`s that are not a full-width column of blocks. The children of the outermost column (each at least 48px tall and about as wide as its siblings) are listed, with `gap N` when the next block at that depth starts below. Elements hidden with `display:none`, `visibility:hidden` or `opacity:0`, and unnamed icon SVGs under 48×48 with no text (named logos with `aria-label` or a `<title>` are listed) stay hidden.
- Only the current `useCanvasState` view.

## How the checks decide

|Check|Rule|
|---|---|
|`⚠ Npx empty at the bottom`|Distance from the last child's bottom to the container's bottom, at least `--slack` px (default 80). Charts and SVGs are leaves, so their internal padding never counts.|
|Overlapping text|Two painted text boxes (HTML text or SVG `<text>`) intersect by at least 4px wide and a quarter of the shorter one's height. Tick labels of two different chart axes (where they meet at the plot's corner) are skipped. Inside a chart the line names it; when both texts are value labels it adds the fix: `showValues={false}`, or the chart height that parts them (a wider chart when they sit side by side).|
|SVG label cut off|SVG `<text>` extends past the nearest ancestor that clips (`overflow` not `visible`), starting at its `<svg>`, by more than 3px or a quarter of its width (at least 1.5px), so a short label like `8` counts. Cut-off y-axis ticks print once per chart: Cursor gives them a fixed 48px gutter, so a long `valueSuffix` clips their leading digits (`500 MiB` reads `00 MiB`).|
|Content wider than its box|`scrollWidth` exceeds `clientWidth` by more than 3px on an element that clips horizontally. Exports wrap `<pre>` code in print, so code blocks never count. Only the outermost such box is listed. `text-overflow: ellipsis` on inline content is skipped (the `…` shows the cut); a block child under it is still listed, since browsers draw no `…` there.|
|Small text (warning)|Smallest SVG `<text>` after viewBox scaling, under 8px. The message gives the edit: the `fontSize` every small label needs (for a scaled viewBox, at its scale at this `--width`). Identical side-by-side SVGs print once with `(×N)`.|
|Low contrast (warning)|Painted text under 3:1 (2.5:1 when bold). HTML text is axe `color-contrast`. Hand-drawn SVG `<text>` counts when an ancestor background is a solid color; a fill with alpha is composited onto that background. The measured color is that fill. Skips text under 8px, ellipsis, gradients, images, and SVG text inside a chart. On the page surface it also skips the SDK text ramp, stat tones, and link or button labels; those colors are the design. Text on a tinted background still counts. The line names the colors, the ratio, and the edit: a stronger text tone, the inline literal (hex), or, when that literal is a chart palette color, the closest-hue palette color that passes. Hits print once per cause with ×N and the worst ratio: one `data-oc-src` line and its color, or the same color pair anywhere. HTML text points at the nearest element of yours whose inline `style` sets a color or background. `// open-canvas-ignore` on that source line (or the line above) drops the hit.|
|`⚠ bars are Npx thick`|Median painted bar width (height on horizontal bars) under 3px: too many categories × series for the chart's width.|
|`⚠ dots Npx apart`|Median gap between neighboring dots of one series under 6px. The SDK `LineChart` hides dots past 20 categories, as Cursor does; library charts need `withDots={false}`.|
|`⚠ reference label … is crossed by …`|A bare reference-line label's glyphs (minus ascent and descent padding) cross a series line or cover half their height of a bar. SDK halo or chip labels (like Cursor) stay readable and are skipped; so are bar value and point labels, which sit on their data by design.|
|`⚠ duplicate categories …`|The same category label appears more than once on a line or bar chart's axis, so Recharts collapses points and the series draws wrong. The message names the duplicate labels and suggests unique names (add the year on dates).|
|`x=`|Px from the parent block's left edge; under 24px (8px at the top level) counts as padding and is omitted.|
|`CONSOLE`|`console.error`/`console.warn` and React warnings (NaN attributes, missing `key`), deduplicated with counts. Outline builds React in development mode to surface them; exports use production React.|

## Scope with `--page` and `--selector`

On large canvases, pass the same `--selector` you will use in `generate` so stdout stays short (fewer block lines and pages). Example:

```bash
open-canvas outline report.canvas.tsx --selector '#section-charts' --state tab=overview
```

Match `section:nth-of-type(n)`, `#id`, or `.class` (repeatable; commas ok). `--page n` keeps only PDF page `n`, measured as a standalone page and labeled with its real number; selectors then match within it. The first line after the legend names the subset; drop both for a full pass before the final export.

`--inspect` does **not** combine with `--selector` (inspect measures in the real layout; `--selector` re-parents matches). Page narrowing with `--page` still applies before inspect.

## Inspect

`outline --inspect <css>` is the deep pass: rich, in-place measurements for a few elements. Repeatable; commas ok. Same `--width`, `--theme`, `--state`, `--min-height`, and `--page` as `generate`. Cap ~20 matches; extra matches are counted, not printed.

One match prints the border box, parent offset, padding, and margin, plus text ink, SVG ink, and color. Several matches print the selector once, then one line each (`n`, label, `top`, `h`). `--ink` adds font, text ink, SVG ink, and contrast under those lines. When every match shares a parent and stacks in one column or one row, each later line includes `gap` (border box: this top − previous bottom, or this left − previous right) and a `gaps down:` or `gaps across:` line lists them, ending in `even` or `not even`. Pairs are omitted for that single-selector run. Otherwise **pairs** print Δ between the **first** match and each other match (top, cap-top, baseline, vertical center, bottom, left, right, horizontal center). That is not the neighbor gap. Values are page px, rounded to 0.1.

```bash
open-canvas outline page.canvas.tsx --inspect h1 --inspect 'svg[aria-label=Logo]'
```

## CLI

|Flag|Default|
|---|---|
|`--slack <px>`|80|
|`--max-lines <n>`|200 block lines across all pages; page hints are always printed|
|`--text`|Print the visible text per page instead of blocks|
|`--grep <regex>`, `-e`|Only matching text lines, as `p<page>:<line>: text` (line = position in that page's `--text` view); implies `--text`. Repeatable (any matches). `-i`, `-S` smart case, `-F` literal, `--word-regexp` (`-w` is `--width`), `-v`, `-C`/`-A`/`-B` context, leading `(?i)`|
|`--links`|Links per page with their href; `⚠` with the fix for ones that go nowhere once exported (no href, `javascript:`, missing `#id`, relative path). `check` reports the same as `LINKS` warnings|
|`--inspect <css>`|Deep in-place measurements for matched elements (repeatable; no `--selector`)|
|`--ink`|With `--inspect`, print font, text ink, SVG ink, and contrast on every match|
|`--width`, `--min-height`, `--state`, `--page`, `--selector`, `--theme`|Same as `generate`; pass the values you will export with|

`open-canvas skill <dir>` installs this file at `<dir>/references/outline.md`; the path on the last line of the stdout points at the npm bundle.
