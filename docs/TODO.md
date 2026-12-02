# TODO

- Shim bundle splitting + HTML size (see cursor-canvas-web).
- Web fenced-code highlighting (Sugar High) — not SDK parity.
- `preview`: open a one-shot HTML (same bundle as `generate`) at export width, with PDF page guides and hover measurements. No dev server.

## Ideas from a data-heavy report (Dec 2026)

Shipped: `generate --page all`, muted hidden-chart warnings under `--page`/`--selector`, and skill notes (jsonl data, tuple casts, theme colors for custom SVG, pie percent, recharts for non-SDK chart features). Already existed: jsonl imports, cut-off label and overlap checks in `outline`.

### CLI / tooling (fits the parity mandate)

- **Typed JSON tuples.** `import x from "./data/x.json"` widens tuples to `(string | number)[][]`, so every row needs `as unknown as [...]`. Option: `verify` generates a `.d.ts` per data file with tuple inference. Must not change what Cursor sees (`--formats cursor` inlines the data).
- **Mixed-scale warning.** `outline` could warn when series in one chart differ by >20× in magnitude (usually two units on one axis).
- **One-command rebuild.** Data canvases need script → data → verify → outline → PNG per page. A `generate --pre "cmd"` hook, or `open-canvas watch` that reruns on data changes.

### Needs SDK surface (blocked by parity)

`cursor/canvas` must match Cursor's SDK and render about the same, so new props or exports would compile here and break in the IDE. These stay parked unless Cursor's SDK adds them; until then the answer is a direct `recharts` / `@mantine/charts` import (web formats only) or a pattern in the skill.

- **Dense time-series bars.** One bar per event (240+ events) stacked by category, with a vertical event marker ("launch day") and a horizontal cap line, plus small outcome dots under bars. `BarChart` can't do 240 categories, x-axis markers, or per-bar annotations, so I hand-rolled ~90 lines of SVG. Candidate: `BarChart` `verticalMarkers` (index or category + label), `annotations` per category, and auto tick thinning for many categories.
- **Theme color for a tone.** Hand-written SVG needs the same colors as `tone="success"` etc. Export `toneColor(theme, tone)` so custom SVG matches SDK charts and legends. Partly covered today by `useHostTheme().category` (in the SDK).
- **Legend component.** I rebuilt a swatch legend (bars and dots) for the custom SVG. Export the chart legend as `<ChartLegend items={[{label, tone|color, shape}]}/>`.
- **Uncertainty bands.** `LineChart` has no band/area-between series, so 90% bootstrap intervals went into table text instead. Candidate: series `lo`/`hi` arrays rendered as a shaded band.
- **Dual-axis or small multiples.** I kept mixing units (minutes and counts) on one axis, then splitting. A `secondaryAxis` series flag, or `<SmallMultiples>`.
- **Horizontal bar label width.** Category labels clip at ~75px (`outline` does flag it), so I invented short labels plus a footnote. A `labelWidth` prop would fix it.
- **Reference line label collisions.** Two reference lines with close values overlap; `outline` caught it but the fix was dropping one. Auto-staggering would change rendering vs the IDE.
- **Pie labels double the percent.** The pie legend appends a percent; adding my own produced "Low 56% 56%". Now documented in the skill; a `showPercent={false}` prop would need the SDK.
- **Table cell intervals.** "12.0% (10.7% to 13.7%)" wraps badly in narrow numeric columns. A `Table` cell type for value + interval (small muted second line), or a column `format` helper.
- **Formatting helpers.** I wrote `pct`, `hours`, `dayLabel` (UTC-safe ISO date), and timezone-day grouping again. A small `format` module (percent, duration, compact number, date in a given time zone) would cover most reports.
- **Row highlight semantics.** `rowTone` has no "selected/recommended" tone; I used `success` for the pick and `warning` for the baseline. A `highlight` tone or per-row badge would read better.

### Repo health

- `npm run test:smoke` fails on `main` before these changes: showcase PDF page heights 1913/1568/1484pt vs expected 1912/1563/1483, plus an `<svg> attribute height: "auto"` console error. Likely shim or font drift; re-baseline or fix.

## outline follow-ups

- Compare outline page heights to generated PDF MediaBox (smoke assertion).
