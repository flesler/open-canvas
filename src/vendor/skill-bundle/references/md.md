# Markdown export

`open-canvas generate path/to/x.canvas.tsx -f md` — not the `check` text snapshot (`<out>/<stem>.check.txt`).

Md is for agents reading claims and tables, not a layout dump. **Outline** and **PNG** stay authoritative for page shape and visuals.

Hand-built `<svg>` is not probed like SDK charts: give the root `aria-label`, or put `data-oc-md="skip"` on decor that should not export. Otherwise export may omit dense single-line tick text or emit clustered labels — prefer `Table` / probed charts when the data must be exact.