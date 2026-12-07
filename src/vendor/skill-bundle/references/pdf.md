# PDF export

Read when `generate` includes `pdf` or you add page breaks / print-only UI.

## Margins and color

Export margins match a **published** Cursor canvas (**24px / 32px**), not the tighter IDE panel — not a CLI flag; add inset in the canvas if needed. `--theme` sets print colors (dark PDF keeps dark surfaces).

## Page breaks

Between sections:

```tsx
<div aria-hidden style={{ breakBefore: "page" }} />
```

Use `open-canvas outline` to see what lands on each PDF page, and its height, before generating. `--page n` on `outline` or `generate` keeps only page `n`, in any format.

## Minimum page height

`--min-height` on `generate`: px, width ratio up to `10` (e.g. `1.5`), `a4`, or `max` (every PDF page matches the tallest). Default: each page fits its content.

## Hide on paper only

```tsx
<style>{`@media print { .hide-for-pdf { display: none !important; } }`}</style>
<div className="hide-for-pdf">…</div>
```

Wrap screen-only links, toggles, or chrome.

## Bookmarks and tagged PDF (opt-in)

Default PDF export is untagged with no bookmark sidebar. To add **viewer bookmarks** from document headings (Acrobat/Preview left outline) plus a **tagged** structure tree for accessibility, pass **both** flags — either alone does not enable the sidebar, and `outline` alone changes nothing:

```bash
open-canvas generate x.canvas.tsx --formats pdf \
  --render-options '{"pdf":{"outline":true,"tagged":true}}'
```

Expect **~30% larger files** on typical canvases (mostly the tagged structure, not the outline pointers). Layout and export time are unchanged. Opt in only when readers need the sidebar or tagged PDF.