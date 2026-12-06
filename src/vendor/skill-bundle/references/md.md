# Markdown export

`open-canvas generate path/to/x.canvas.tsx -f md` — not the `check` text snapshot (`<out>/<stem>.check.txt`).

The file has two jobs. It is data an agent can quote, and it stands in for the PNG: chart series, slice values, reference lines, units, tables (a tinted row keeps its tone), diffs, and task status are in it, each number once. Axis ticks, colors, and page chrome are not. Shorter than the outline. A heading says what the block is.

Open a PNG only for two series that look the same, overlap, or a picture this file cannot hold. Page shape stays with `outline`.

Hand-built `<svg>` is not probed like SDK charts: give the root `aria-label`, or put `data-oc-md="skip"` on decor that should not export. Otherwise export may omit dense single-line tick text or emit clustered labels — prefer `Table` / probed charts when the data must be exact.
