### Changelog

All notable changes to this project will be documented in this file. Dates are displayed in UTC.

## [Unreleased]

## [3.17.0]
#### 2026-12-17

##### Added
- Import `./**/*.{png,jpg,jpeg,webp,gif}` as a React `<img>` component (base64 `src`) on web export; `--formats cursor` inlines raster assets like `svg?react`. Agent skill reference for images; showcase repo link uses `github-mark.png`.

## [3.16.2]
#### 2026-12-17

##### Fixed
- ASCII export keeps letters that share a column, in order in the next cells, and keeps the space between those words. A run that runs out of room ends `...` plus its last character, on the same row.
- ASCII export drops trailing blank lines.

##### Changed
- ASCII capture omits shell body padding and fits the luminance grid to content.
- `outline` reuses build and measure work across identical canvas copies.
- Agent skill documents ASCII spacing, ellipsis overflow, and padding omission on capture.

## [3.16.1]
#### 2026-12-16

##### Fixed
- ASCII export places each label glyph in its own column band so distant words are not merged or dropped.

##### Changed
- Agent skill documents ASCII glyph placement limits.

## [3.16.0]
#### 2026-12-16

##### Added
- `generate -f ascii` writes a `.ascii` picture of the page: copied words plus a luminance ramp for everything else, sized with `--width` (8px per column). For agents without vision; color and font size are not reliable in the ramp.
- Example `ascii.canvas.tsx` and agent skill reference for ASCII export.

## [3.15.2]
#### 2026-12-15

##### Fixed
- `outline --inspect` treats side-by-side siblings as a row when their boxes overlap vertically, including a short bar centered against a taller label. A row prints `left` and `w`, and `gaps across`.

##### Changed
- `outline --inspect --ink` prints one line for repeated identical text measurements, with `×N`.

## [3.15.1]
#### 2026-12-15

##### Fixed
- `outline --inspect` treats neighbor gaps within 0.5px as even. A uniform CSS gap was printing `23.9` beside `24.0` and `not even`.
- `outline --inspect` measures neighbor gaps per selector. Several selectors no longer replace those gaps with pairs against the first match.
- Parallel `outline` and `generate` runs on one canvas each get their own `out/_build/<stem>/<id>` directory, so one run cannot delete the other's `index.html`.

##### Changed
- `outline --inspect` drops the `Scope` line when it would only repeat the selector, shortens the legend, and omits `even` when there is a single gap.
- Agent skill references drop prose that repeats `--help` or command output.

## [3.15.0]
#### 2026-12-15

##### Fixed
- `generate` bundles `lucide-react` only when the canvas imports icons.

##### Changed
- `outline --inspect` legend mentions pairs only when that section is printed.
- `outline --inspect` prints a source location only when `data-oc-src` is on that element. A stamp on an ancestor named every match as the component root.
- `outline --inspect` prints font, text ink, SVG ink, and contrast for a single match. Several matches stay box-only unless `--ink`.
- `outline --inspect` prints a repeated selector once, then one line per match (`top`, `h`), instead of a header and a box block for every element.
- `outline --inspect` prints the gap before each neighbor, and `gaps down:` / `gaps across:` with `even` or `not even`, when the matches share a parent and form one column or row. Pairs (first match vs the rest) stay for every other set of matches.
- `outline` lists the full-width children of a column, including plain `div`s, with `gap N` before a block that starts below the previous one at the same depth.

## [3.14.2]
#### 2026-12-14

##### Fixed
- `check` `DATA`: warn on duplicate category labels; skip the dual-axis magnitude ratio on stacked or normalized bar charts.

##### Changed
- `@flesler/cursor-canvas-web@^2.5.2` (reference-line labels use a surface halo instead of opaque chips).
- `generate` prints PDF page counts on the `→ path` line.

## [3.14.1]
#### 2026-12-14

##### Fixed
- `--selector` exports keep stylesheets rendered inside `<body>`. Isolating the match removed Mantine's CSS variable `<style>`, so anything colored by a Mantine theme variable (such as a `library` reference line with `color: 'warning'`) rendered invisible.

##### Changed
- `@flesler/cursor-canvas-web@^2.5.1` (Mantine theme registers tone names so `library` patches get brand colors).
- Agent skill recipes: `library` markers use Mantine `color: 'neutral'` / `'danger'` instead of `toneHex`.

## [3.14.0]

#### 2026-12-12

##### Added
- `@flesler/cursor-canvas-web@^2.5.0`: web-only `library` on SDK `LineChart` (Mantine props, merged last). Recipes canvas uses it for markers and a second Y axis and drops ejected `LineChart.tsx`.
- `generate --formats cursor` rejects canvases that use web-only `library` on `cursor/canvas` components.

## [3.13.1]
#### 2026-12-12

##### Changed
- `generate --formats cursor` turns type-only imports from any package (`import type { ReactNode } from 'react'`) into `type ReactNode = any;` instead of rejecting them as web-only. Imports mixing types and values still fail.
- `generate --formats cursor` puts `// open-canvas-ignore` above an inlined `svg?react` whose file has hard-coded colors, so `check` on the exported canvas does not flag the asset's colors.
- Agent skill: icons take children, e.g. a `<title>` hover tooltip.

##### Fixed
- `check`/`outline` no longer break a canvas whose strings, template literals or comments contain `<svg …>` (such as an inlined `import markup from './x.svg'`): source tags go only on real JSX.

## [3.13.0]
#### 2026-12-11

##### Fixed
- `generate --formats cursor` refuses to write over the canvas it reads (`-o` set to the canvas's own folder with its own name).

##### Added
- `lucide-react` dependency: canvases import icons by name (`import { Clock } from 'lucide-react'`). `check`/`generate` bundle it from the installed package like Mantine and Recharts; `check` rejects unknown icon names; `--formats cursor` inlines each imported icon so the canvas still opens in Cursor.
- `open-canvas icon <words>` searches names in that package (aliases and old names included), best first, with numbered variants on one line; quoted phrases count as one term. `open-canvas icon --png <names…>` writes a labeled PNG to compare them by eye and lists the closest names for unknown ones.

##### Changed
- Agent skill: [icons.md](src/vendor/skill-bundle/references/icons.md) documents Lucide via `lucide-react` (name from memory or `open-canvas icon`, color with `useHostTheme()`); [libraries.md](src/vendor/skill-bundle/references/libraries.md) notes that only Lucide icons inline on `--formats cursor`. Recipe for flagging table cells that cross a threshold.

## [3.12.0]
#### 2026-12-11

##### Fixed
- `--selector` matches SVG: an `<svg>` exports as is, and a shape inside one exports its outermost `<svg>`.
- Recipe line charts span the row, so the last date label no longer overlaps the one before it.

##### Added
- Agent skill: `references/api.md`, one line per `cursor/canvas` component, hook and shape, generated from the shim's SDK types.

##### Changed
- `@flesler/cursor-canvas-web@^2.4.0` (line and vertical bar charts keep the last x label inside the chart).
- Agent skill: the vendor design rules that still apply now live in `SKILL.md`, so agents no longer read the vendor canvas skill and its conflicting file and import rules.

## [3.11.2]
#### 2026-12-09

##### Fixed
- Markdown export keeps inline bold, and drops hand-built SVG text marked `data-oc-md="skip"`.
- A reference line states its value once when the label already contains that number (`busy-day demand, 155`). A different number still gets the value appended (`target 1550` → `target 1550 155`).

##### Changed
- Agent skill: set PDF page breaks, then look at the PNGs once `fix` prints `OK`.

## [3.11.1]
#### 2026-12-09

##### Changed
- `@flesler/cursor-canvas-web@^2.3.1` (`cursor/canvas` barrels lead with the component exports).
- `vendor-path` prints the `cursor/canvas` typings path on stderr of the same call (`cursor/canvas types: <path>`). Stdout stays the vendor directory, so `VENDOR=$(open-canvas vendor-path)` is unchanged.
- Agent skill leads with the check loop. Flag defaults and command samples sit at the bottom.
- `check` names both limits when category labels are cut to a character count and clipped to the axis width.

## [3.11.0]
#### 2026-12-08

##### Added
- `open-canvas check <dir>` checks every `*.canvas.tsx` under the directory, 4 at a time. Only canvases with problems print their report, under a `== path` header, then one tally line (`29 canvases: 28 OK · 2 warnings`). Exit codes and `--max-warnings` apply to the totals.

##### Fixed
- `check` `CONTRAST` on HTML text names the source line of the inline `style` that sets the color, prints that literal as hex, and honors `// open-canvas-ignore` there.
- `check` `CONTRAST` measures hand-drawn SVG `<text>` against the filled shape painted under it (badge circles, bars, cells), compositing the shape's alpha and opacity onto the page, instead of against the page behind the SVG. White labels on dark shapes no longer warn.

##### Changed
- `check` `CONTRAST` prints one line per cause with the worst ratio and ×N: a source line and its color, whatever the background (striped or toned rows), or a color pair without a source line, whatever the text.
- `check` `CONTRAST` names a fix when the text color is a chart palette color: the closest-hue palette color that passes, with its ratio (`use chart.palette.green (3.62:1) instead of #52B896E0`). Grays, and hues with no passing sibling, keep the generic edit. Literals with alpha print as 8-digit hex.
- `LINT`: `// open-canvas-ignore` above a multi-line object, array or statement covers all of it, so a block of mock colors needs one ignore. Above a JSX element it covers the element's own props; its children stay checked.
- Skill check loop: `check --fast` while editing, then `fix` as the full gate (it is `check` plus safe edits, at the same cost when there is nothing to edit), a stop condition for intentional warnings, and PNG review only for agents that can view images, once `check` passes.
- `check` `CONTRAST` lets bold text (weight 600+) pass at 2.5:1, and a ratio exactly at the minimum passes.

## [3.10.0]
#### 2026-12-08

##### Fixed
- `check` `CONTRAST` measures hand-drawn SVG `<text>` whose fill carries alpha (palette colors such as `#0D855AE0`) by compositing it onto the solid background, the same way HTML text is measured. The measured color is that fill. Labels of one color on the same source line print once with ×N. Library chart ticks, tooltips, and label lists stay skipped.

##### Changed
- `check` `CONTRAST` warns below 3:1.

## [3.9.0]
#### 2026-12-08

##### Changed
- Showcase: cursor-emit-safe (SDK latency chart), richer hues instead of `neutral` on main series, 2× README strips (`example:screenshot`).
- `@flesler/cursor-canvas-web@^2.3.0` (brand-aware chart tones on Grok).

## [3.8.0]
#### 2026-12-08

##### Added
- `./data/*.svg`: default import → markup string (`--formats cursor`); `?react` → SVG React component (`vite-plugin-svgr`). Skill [svg.md](src/vendor/skill-bundle/references/svg.md). Showcase: `GithubLogo` beside the repo link.

##### Changed
- Skill `references/pdf.md`: opt-in `--render-options` snippet for PDF bookmarks (`outline` + `tagged` together), ~30% size note.

## [3.7.0]
#### 2026-12-07

##### Removed
- `check` `TEXT CHANGES`, the `<out>/<stem>.check.txt` text baseline, the "chart data changed" note, and `PROSE NUMBERS`.

##### Changed
- `check` is stateless and prints only errors and warnings (no diff against a prior run).
- Charts are named after the nearest heading or short bold line above them (`<Text weight="medium">`), not only `h1`–`h6`.
- Paths in `check` and `fix` output are relative to the canvas folder; positions read `page 1, 340px down`; `DATA` drops "(ranges from props)".
- A cut SDK bar label says how many characters fit (the IDE's fixed cut, the same on every OS).
- Unit tests: faster defaults where safe; heavier typecheck tests get a longer timeout for loaded CI runners.

## [3.6.0]
#### 2026-12-06

##### Added
- `check` reports a `CONTRAST` warning section for low-contrast painted text under WCAG AA: axe-core `color-contrast` on HTML, solid fill/background pairs on hand-drawn SVG `<text>` outside charts, with skips for design-system ramps on the page surface, tiny/ellipsis text, gradients, and chart innards. Each line names foreground/background, the ratio, and the fix; `// open-canvas-ignore` on the `data-oc-src` line drops a hit. Identical hits collapse with `(×N)`.
- Dependency `axe-core` (injected only during outline/contrast measurement).

##### Changed
- CI runs contract and smoke canvas checks in parallel; the redundant standalone showcase verify step is gone.
- Fix E2E fixtures live in `fix.e2e.ts` (merged from the old fixtures-only file).

## [3.5.1]
#### 2026-12-04

##### Removed
- `check --pre` and `generate --pre`. Run the data script, then `check` or `generate`.
- `example/agent-report.canvas.tsx` and the synthetic report demo assets from the README; contract/smoke use `showcase` only.

##### Changed
- README leads with the showcase PNG, not report page tiles; shim credit sits below that hook.
- Agent skill: the check loop no longer documents `--pre`.

## [3.5.0]
#### 2026-12-04

##### Added
- `.cursor/skills/optimize/` with `probe` and `sweep` scripts for spare-quota passes that shrink what agents read and drive canvases to `check` `OK`.

##### Changed
- Markdown export is a stand-in for the PNG, not just a text dump: chart series and slice values, reference lines, `valuePrefix` / `valueSuffix` units, table row tone, `DiffView` blocks, todo step status, and notes when a chart is wider than the export; agent `md.md` explains `data-oc-md="skip"` and `aria-label` on hand-built SVG that the probe does not read.
- Chart probe (markdown and outline) records reference lines and value prefix/suffix; golden tests pin md, `outline --text`, and `outline --links` only — page heights, measured `+Y`, and the tallest-page hint are normalized so layout drift does not rewrite goldens; one outline pass feeds both text and links views.
- Ejected recipe `LineChart` keeps extra right margin so the last category label passes `check` on wider Linux fonts.
- `npm run check` runs `lint:full` and unit tests; pre-commit, pre-push, and GitHub Actions use the same `check` / `ci` entrypoints.
- README showcase light/dark screenshots regenerated.

## [3.4.0]
#### 2026-12-04

##### Added
- `generate --formats md` writes Markdown of the page: headings, stats (each value bold), callouts with their tone, compact tables, charts as their series table, and external links as `[text](url)`, including a card that is one link. Kickers join the heading beside them, list numbers join their item, and side-by-side paragraphs stay apart.
- `outline --grep <regex>` prints only matching text lines as `p<page>:<line>: text` (implies `--text`), with grep/rg flags `-e`, `-i`, `-S`, `-F`, `--word-regexp`, `-v`, `-C`, `-A`, `-B` and a leading `(?i)`.
- `outline --links` lists the links per page with their href. `check` warns under `LINKS` about links that go nowhere once exported: no href, `javascript:`, a `#id` with no element, or a relative path.
- `check` lists `PROSE NUMBERS`, numbers typed into the canvas's JSX text, on the run after an imported data file changes (snapshots gain an `IMPORTS` fingerprint line). Single digits, years, dates and stats conventions are skipped; `// open-canvas-ignore` works as in `LINT`.
- `generate --pre <cmd>` runs the data script first, like `check --pre`.
- `outline` names the tallest page and its last top-level block when page heights are more than 1.5x apart.
- Agent skill recipe: a contents row whose `#id` links jump to sections in the exported PDF.
- `test/golden/` pins the whole md, `--text` and `--links` output of a document-shaped canvas.
- Smoke runs a full `check` of every example canvas, not only `--fast`.

##### Changed
- `@flesler/cursor-canvas-web@^2.2.1` (`staggerReferenceLines` chip labels stagger correctly in ejected wrappers).
- `check` text baseline: `<out>/<stem>.check.txt`. `check` and `generate` remove an idle `out/_build/` after staging.
- `generate --page n` without `--name` writes `<name>-p<n>` instead of overwriting the full export.
- `outline --text` and `TEXT CHANGES` keep a space that React renders as its own text node (JSX `{" "}`), so `against{" "}{pct}` no longer reads `against80%`. `TEXT CHANGES` folds a space added between two words (`Lee↗` → `Lee ↗`) as a spacing change, even on short lines, and prints one line when nothing else changed.
- Array flags (`--grep`, `--selector`, `--state`) take one value each, so a canvas path after them stays positional; repeat the flag for more.
- `outline --text` skips separator-only elements in a row (`a · b`, not `a · · · b`), joins a list number to its item (`1. Ship it?`), and keeps a step number or status word on its heading's line.
- `check` cut-off horizontal bar category labels ask for shorter labels, not a unit move from `valueSuffix`.
- Outline render cache and one shared Chromium speed `check` / `outline`; E2E split and warmed for faster CI.

## [3.3.0]
#### 2026-12-03

##### Changed
- `fix` clears clipped SDK y-axis ticks without changing chart data: it drops a literal `valueSuffix` when a sibling caption or title already names the unit, or inserts a one-line `Text` caption when `Text` is imported. It skips dynamic suffixes, spread props, ticks that are not suffix clips, and charts with no safe caption anchor.

## [3.2.0]
#### 2026-12-03

##### Changed
- `@flesler/cursor-canvas-web@^2.2.0` (category labels thin and truncate like the IDE; 12px right plot margin; `/extend` helpers for ejected wrappers).
- Ejected recipe `LineChart` and `BarChart` match shim 2.2 label measurement and axis thinning (`useMeasuredWidth`, `categoryAxisProps`, `VERTICAL_RIGHT_MARGIN`, horizontal `categories`/`height`).
- `check` warns in DATA when a bar chart skips category labels to fit (`only 10 of 20 bar labels drawn`) or cuts them short with `…`, since each label names a bar. An SDK horizontal `BarChart` gets the exact `height` that draws them all, and `fix` applies it. Line charts and bars over dates, weeks or numbers thin their labels as a time axis does, so they stay quiet.
- Text problems inside a hand-drawn `<svg>` name it and its JSX line, like chart problems: `svg (x.canvas.tsx:80:7): "Nov 29" cut off by 8px`.
- The merged-dots hint on SDK charts suggests a wider chart or fewer categories; `withDots={false}` is only offered for library charts, where it is a prop.
- The last x label of an SDK line or bar chart overhanging the right edge is no longer a `TEXT` error: the IDE centers it on the last point 12px from the edge, so it overhangs there too and no SDK prop moves it.
- `fix --dry-run` says `(dry run)` even when there is nothing to fix.

## [3.1.0]
#### 2026-12-03

##### Added
- New `fix` command: runs `check`, applies the edits it can determine on its own (value-label chart height, `withDots={false}` on crowded Mantine charts, small SVG `fontSize`, unneeded JSON casts, `%` in pie labels), then prints each edit and a fresh check. `--dry-run` lists the edits without writing; `--stage` runs `git add` on the files first, so `git diff` shows only the fixes. It skips canvases with type errors, reverts if its edits break types, and leaves everything else (computed props, spreads, templates) to you.
- Canvases sharing an `out/` folder can be checked or generated at the same time: each builds in `out/_build/<name>/`. They used to overwrite each other's build, failing or measuring the wrong canvas.
- `check` and `outline`:
  - Text cut with `text-overflow: ellipsis` is no longer reported as content wider than its box; a block child under the ellipsis, which browsers cut without a `…`, still is.
  - `NaN` in a line or area chart counts as a missing point (listed as skipped in DATA, drawn as 0 in Cursor) instead of a warning that could never be cleared.
  - An SVG label counts as cut off when it loses a quarter of its width, so short labels like `8` at a chart edge are caught.
  - DATA warns on bars under 3px thick, dots under 6px apart, and bare reference-line labels (no chip behind them) that a series line or a bar runs through. These used to pass as `OK`.
  - `TEXT CHANGES` prints an edited line once as `~` with changed words as `[old → new]`, folds lines that changed only in spacing or separators, and notes when chart data changed but no visible text did (prose describing the data may be stale). Snapshots now start with a `DATA` fingerprint line; older ones still load.
  - A run with warnings but no errors ends with `OK · N warnings` instead of `N problems`, so agents looping until `OK` stop chasing warnings; with errors it ends `E errors, W warnings`.
  - `check --no-warns` prints only errors and counts the hidden warnings in the verdict (`OK · N warnings hidden`). Any boolean flag now accepts `--no-<flag>`.
  - Section headers and messages are shorter (`TEXT · N errors`, `LINT · N warnings`, `DATA · N warnings`), since agents read them on every run; rows are tab-separated instead of space-aligned.
  - Small SVG text names the exact fix: the `fontSize` to use, scaled for a viewBox drawn narrower than it is wide. The old chart hint (`showValues={false}` or more room) is gone.
  - Chart lines in TEXT and DATA name the chart's JSX line (`line chart (x.canvas.tsx:47:9)`), for SDK and library charts in the canvas's own files, so the fix needs no search.
  - Overlapping text inside a chart names the chart, and colliding value labels get the fix: `showValues={false}` or the chart height that parts them.
  - Cut-off y-axis ticks print one line per chart with the fix (move the unit from `valueSuffix` to the caption). With shim 2.1 the axis matches Cursor's fixed 48px gutter, so ticks that Cursor clips are now caught.
  - Tick labels of two different axes meeting at a chart's corner no longer count as overlapping text, and neither do text boxes overlapping by under 4px (glyph side bearings).
  - Small SVG text is a `SMALL TEXT` warning instead of a `TEXT` error, with an 8px floor (was 9px). The message counts every small label in the SVG and names the `fontSize` they all need, so one edit clears it; identical side-by-side SVGs print once with `(×N)`.
  - PDF and image exports wrap `<pre>` code instead of cutting it at the box edge, so scrolling code blocks are no longer reported.
  - The color lint lets white (any alpha) and translucent black through; opaque black, which vanishes on dark themes, and palette colors are still flagged.
- `LineChart` recipe: point labels follow the shim (off by default, 12px, once per point on filled charts), dots hide past 20 categories, and `rightSeries` matches the series label.
- Recipes: computed tuple indexes like `r[k + 1]` type as the union of every column; destructure or index with literals.

##### Changed
- `@flesler/cursor-canvas-web@^2.1.0` (chart IDE parity: point labels, legends, value axis, `formatValue`, fixed 48px y-axis gutter).

## [3.0.0]
#### 2026-12-02

##### Added
- `generate --page all` writes one `<name>-p<n>` file per PDF page in each requested format.
- `check` types tuple-shaped JSON data imports as tuples (for example `[["2026-11-01", 3, 5]]` becomes `[string, number, number][]`), so `as unknown as` casts are no longer needed.
- `check` prints a `LINT` section of non-failing warnings: hard-coded colors, PieChart labels that already contain a percent, and unneeded `as unknown as` casts on JSON imports; silence a line with `// open-canvas-ignore`.
- Chart `DATA`: per-chart series, value ranges, and null/NaN/undefined counts read from chart props, shown by `outline` under each chart's block and reported by `check` as `DATA ⚠` for bad values, all-zero series, single-category charts, length mismatches, and series more than 20x apart in scale.
- `outline --text` prints all visible text per page in reading order.
- `check` `SIZE` section: staged HTML size and bytes per inlined data import, with ⚠ when data is over half the HTML or over 1 MB.
- `@flesler/cursor-canvas-web/extend` (chart wrapper internals such as `toneHex` and `useSeriesColor`) resolves in `check`, `generate`, and `outline`; like library imports, it is web-only and rejected by `--formats cursor`.
- `source --eject <Name...> [-o <dir>] [--force]` writes a `cursor/canvas` wrapper as an editable `<Name>.tsx` (default: current directory) with its internal imports pointed at `/extend`.
- `check <canvas> [--pre "<cmd>"]` is the full gate: the `--pre` command, `TYPES` and `LINT`, the render problems (`TEXT`, `DATA ⚠`, `CONSOLE`, `SIZE ⚠`), and `TEXT CHANGES` against the snapshot `<out>/<stem>.check.txt` (skipped under `--page`/`--selector`). It prints only problems and ends with `OK` or `N problems (E errors, W warnings)`; exits 1 on type errors, `TEXT` problems, console errors, or a failed `--pre`/render, while `LINT`, `DATA ⚠`, `SIZE ⚠`, and console warnings are warnings.
- `check --fast` runs only `TYPES` and `LINT`, with the same format and verdict; the library exposes it as `check({ canvas, fast: true })`.
- Agent tolerance (CLI only, undocumented in `--help` and the skill): near-miss flags and commands (`--fromat`, `--minHeight`, `--output`, `generat`), habit flags a command lacks (`-q`, `--verbose`, `--no-color`, `--yes`), `verify` (as `check --fast`), enum casing (`--theme Dark`), and a canvas name without `.canvas.tsx` are rewritten with a one-line `note:` on stderr. Ambiguous input is left for the parser to reject.
- Agent skill `references/recipes.md`: event markers, uncertainty bands, a second Y axis, dense per-event bars, a custom legend, interval table cells, and chart gotchas; `example/recipes.canvas.tsx` implements each and runs in `test:smoke`.
- Recipes for the new `/extend` helpers: `pct`, `pctDelta`, `compactNumber`, `duration`, `formatIsoDate`, and `dayKey` (grouping timestamps by local day); long horizontal bar labels via an ejected `BarChart` and `horizontalBarProps(…, { labelWidth })`; close reference lines via `staggerReferenceLines`; and a recommended `Table` row from `rowTone` plus a `Pill` (SDK only, works in Cursor).

##### Fixed
- `--page` / `--selector` no longer report Recharts "width(0) and height(0)" warnings from charts they hid.
- `outline` and `check` no longer fail with `failed to resolve import "react/jsx-runtime"` for a canvas in a folder without React installed (such as `/tmp`).
- `check --fast`, `outline --text`, and other boolean flags no longer swallow the canvas path that follows them.

##### Changed
- `@flesler/cursor-canvas-web@^2.0.0` (`/extend`, optional SDK data props, Dec 2 vendor snapshot).
- Agent skill: lists `jsonl` data imports, `--page all`, and authoring notes for data-heavy canvases.
- Agent skill: `LINT`, `DATA`, `SIZE`, and `TEXT CHANGES` in the check loop and data-heavy notes; JSON rows without casts; links `recipes.md`, `/extend`, and `--eject`.
- Agent skill: the loop is `check` until `OK` (with `--pre` for data scripts), `outline` / `outline --text` to see why, per-page PNGs, then `generate`.
- `outline` `DATA` also reads ejected wrappers and direct `@mantine/charts` (Line, Bar, Area, Composite, Pie, Donut, Scatter, Sparkline) and `recharts` (Line, Bar, Area, Composed, Pie, Scatter) charts, listing each visible chart once; range values such as `[low, high]` count as numbers, and the mixed-scale warning compares series per Y axis. Outline build only; `generate` output is unchanged.
- `--formats cursor` error for library imports now says they are web-only and to export html/png/pdf/jpg instead.
- `outline` is view only: chart `DATA` and `⚠` marks print under their blocks, with no problem sections and no verdict (`check` reports those).
- `generate --check` replaces `generate --verify`: it runs `check --fast`, stops on errors, and prints warnings to stderr.

##### Removed
- The `verify` command and the library's `verify` export; use `check --fast` (CLI) or `check({ canvas, fast: true })`.
- `generate --verify` and its `canvas-sdk contract:` stderr line.

## [2.5.2]
#### 2026-11-30

##### Fixed
- `outline` React dev build: canvas vite aliases no longer override dev React entrypoints (fixes `waitForFunction` timeouts on export).
- `outline` skips CSS purge on the staged HTML (purge corrupted inlined React dev scripts).
- `outline` escapes `</style>` / `</script>` in single-file bundles after React dev warnings are inlined.

## [2.5.1]
#### 2026-11-30

##### Changed
- Agent skill: lead with a verify loop using `--state` and `--page`.

## [2.5.0]
#### 2026-11-30

##### Added
- `--page <n>` on `generate` and `outline` to narrow output to one PDF page (same idea as `--selector`).
- `outline` **CONSOLE** section: browser `console.error` / `console.warn` and React render warnings per page.
- `generate` prints browser console errors and warnings to stderr after render.

##### Changed
- `--formats` replaces the default format list instead of appending to it.
- Skill / outline docs: `--page`, CONSOLE, and outlining each `--state` value.

##### Fixed
- Blank PDF pages from fractional layout heights; outline Y offsets after page 1.

## [2.4.0]

#### 2026-11-30

##### Added
- `verify` accepts `className`, `data-*`, `title`, and `aria-*` on `cursor/canvas` layout and chart wrapper hosts (shim `@flesler/cursor-canvas-web@^1.8.0`).

##### Changed
- `open-canvas source` prints each declaration body on stdout with `--` between blocks; import lines omitted unless `--imports`.

## [2.3.0]
#### 2026-11-30

##### Added
- Bundled `@mantine/core`, `@mantine/hooks`, `@mantine/charts`, and `recharts` resolve in `verify` and `generate` without a local install beside the canvas.
- `open-canvas source`: library declaration paths; `cursor/canvas` names map to shim wrappers and same-named library symbols when present.
- Agent skill reference `libraries.md` (Mantine / Recharts; no official library skills).

##### Changed
- `verify` types `cursor/canvas` against the vendored SDK, not the shim superset.
- Showcase example imports Mantine / Recharts for export smoke coverage; README screenshots refreshed.
- `outline --selector` documented for scoped stdout and stacked partial PNG exports in the skill.
- `purgecss` 9.x (drops deprecated `glob` transitive).

##### Fixed
- Smoke uses a minimal canvas for `--formats cursor` while the showcase exercises bundled library imports (cursor emit inlines relative data only).

## [2.2.0]
#### 2026-11-25

##### Changed
- `outline` output redesigned to need no legend: one indented block list per PDF page (`+Y` from the page top, `x=` from the parent, `W×H`), with components named by what they are (`card "title"`, `stat "value — label"`, `line chart "series"`, `table "headers" · N rows`, `callout`, `button`, `link → href`, inputs with their value, `code block`, `svg`) instead of tags and CSS classes. Sections fold into their heading and untitled wrappers into their only child.
- `outline` reports each page's height, content vs blank padding from `--min-height`, and a `PAGES` hint with the cost of `--min-height max` or where to add page breaks.
- `outline` flags: `--slack <px>` (was `-T/--threshold`) and `--max-lines` (was `--max-children`); `--warn`/`--no-warn` removed.

##### Added
- `outline` `TEXT` section: overlapping text (HTML and SVG `<text>`), SVG labels cut off by a clipping ancestor, boxes whose content is wider than they are, and SVG text under 9px, each with page, position, and a suggested fix.
- `--state key=value` on `generate` and `outline` overrides `useCanvasState` values over `.canvas.data.json`.

##### Removed
- `outline` legend, MAJOR BLOCKS, STRUCTURE, and segment-summary sections, and the empty-inside heuristics that fired on charts.

##### Fixed
- `outline` never recorded inline `<svg>` elements.

## [2.1.0]
#### 2026-11-23

##### Added
- `generate --verify`: run `verify` on the canvas before export; contract line on stderr (CLI).

## [2.0.0]
#### 2026-11-17

##### Added
- CLI built on `trpc-cli` with Zod schemas as the single source of truth (`defineCommand` for every subcommand; shared export flags on `generate`).
- `docs/cli-migration.md` records the spike comparison and migration rationale.

##### Changed
- Programmatic API: `generate` / `outline` validate via each command’s Zod schema (`width`, `selector`, `warn`, etc.); `verify` still accepts a canvas path string; `skill` / `vendorPath` accept optional input objects.
- Source layout: `src/pkg.ts`, `src/util/paths.ts`, domain folders (`commands/`, `export/`, `canvas/`, `check/`).
- npm publish uses `bin/npm-publish-web.sh` (browser 2FA via `auth-type=web`).

##### Breaking
- CLI: `open-canvas <canvas>` no longer implies `generate` — use `open-canvas generate <canvas>`.
- CLI: `--version` short flag is `-V` (Commander 14 / trpc-cli), not `-v`.
- Library: removed `runGenerate` / `runOutline` and `viewportWidth` / `selectors` / `warnSlack` option names — use `openCanvas.generate({ … })` with `width` / `selector` / `warn`.

## [1.15.0]
#### 2026-11-16

##### Added
- `open-canvas outline <canvas>`: stdout layout map after the same print prep as `generate` (viewport, segments, section spine, grouped structure, slice heights); programmatic `outline` on the default import.
- Bundled skill `references/` (`outline.md`, `pdf.md`, `typing.md`); slim `SKILL.md` with short links.

##### Changed
- PDF pages between CSS breaks use per-segment sheet height instead of one shared tallest sheet with an A4-ratio floor.
- `--min-height`: px, width ratio up to 10 (e.g. `1.5`), `a4`, or `max` (uniform PDF page height).
- Smoke test expects showcase paginated PDF MediaBox heights (pt) per page, not one uniform height.
- Agent skill install copies `references/` beside `SKILL.md`.

##### Fixed
- Zero body padding no longer falls back to 24px in PDF page math.

## [1.14.1]
#### 2026-11-15

##### Changed
- `@flesler/cursor-canvas-web` `^1.7.0` (DomForwardProps / native host attrs on primitives).
- Bundled agent skill: superset typings, fixed `$SUPERSET` path beside `vendor-path`.
- Showcase: section landmarks, tab `id`s, leaner intro copy; refreshed `docs/showcase-*.png`.

## [1.14.0]
#### 2026-11-15

##### Added
- Programmatic API: default import from `@flesler/open-canvas` with `generate`, `verify`, `skill`, and `vendorPath` (`dist/index.js` + `dist/index.d.ts`).
- Vitest helpers from typescript-starter (`src/test/utils.test.ts`, shared setup).

##### Changed
- Publishable CLI is one minified `dist/cli.js` via tsup (runtime deps remain in `node_modules`).
- Command handlers return values and throw; `cli.ts` maps to stdout/stderr and exit codes.
- CLI typecheck uses `tsconfig.cli.json` only; incremental build info under `.cache/`.
- Refreshed `docs/showcase-*.png` for current export height (1280×6400).

## [1.13.1]
#### 2026-11-11

##### Fixed
- Export `#root` no longer capped at `72rem`; raster width follows `generate -w` only.
- Dark theme PDFs and print keep dark surfaces (removed `beforeprint` light swap; print CSS follows `data-export-theme`).

##### Changed
- Agent skill: PDF colors follow `--theme`; no light-paper override on dark export.

## [1.13.0]
#### 2026-11-11

##### Added
- `generate --min-height` optional floor for PNG/JPG (after content fit) and paginated PDF sheet height.

##### Changed
- Playwright bootstrap viewport `1px` (was `900`) so short PNG/JPG exports skip empty `100vh` padding.
- `generate --override-height` renamed to `--min-height` (no documented default).
- Removed `generate --cursor-out`; IDE emit uses `generate --formats cursor` with `-o` / `-n`.
- Repo scripts and editor config: tab indentation → spaces; refreshed `docs/showcase-*.png`.

## [1.12.0]
#### 2026-11-11

##### Added
- CLI short flags for common `generate` options (`-o`, `-n`, `-f`, `-w`, `-t`); `-q` / `--quiet` suppresses success paths on stdout.
- Shim-visual parity workflow: published-fixture compare (`bin/compare-image.py`), HTML screenshot helper (`bin/screenshot-html.mjs`).

##### Changed
- Export shell aligned with published Cursor canvas (theme surfaces, scroll chrome, `print-theme.ts`, host `editorBackground`; viewport height from `max(doc, body, #root)`); refreshed `docs/showcase-*.png`.
- Sandboxed export seeds canvas state without `localStorage`.
- `@flesler/cursor-canvas-web` `^1.6.0`.

##### Fixed
- Paginated PDF sheet height no longer double-counts vertical padding (`body` + `box-decoration-break: clone`).

## [1.11.2]
#### 2026-11-11

##### Changed
- Export shell gutter matches published Cursor canvas (`24px` vertical, `32px` horizontal); documented in agent skill.

##### Fixed
- PDF multi-page export repeats `main` padding on each page (`box-decoration-break: clone`; sheet height includes measured vertical padding).

## [1.11.1]
#### 2026-11-11

##### Changed
- PDF print hiding is canvas-owned (`hide-for-pdf` + `@media print` in skill); export shell no longer ships `.export-screen-only` styles.

## [1.11.0]
#### 2026-11-11

##### Added
- PDF pagination when canvases use `break-before: page`; agent skill documents markers and `.export-screen-only` print hiding.
- GitHub Pages builds include PDFs; showcase download links and refreshed README screenshots.
- Sibling `./data/*.txt` and `*.md` imports as string defaults (generate, verify, `--formats cursor`).

##### Changed
- Smoke test checks showcase PDF page count and logs page heights (pt).
- `@flesler/cursor-canvas-web` bump for chart legend order fix.

##### Fixed
- PDF export height when the canvas root uses `min-height: 100vh` (strip inline `vh` before layout).

## [1.10.0]
#### 2026-11-03

##### Added
- Export bundle shrink: resolve shim from `src/shim` when present, Rollup `treeshake.preset: smallest`, optional PostCSS-validated CSS purge on inline export HTML (`OPEN_CANVAS_PURGE_CSS=0` to disable).
- `npm run check:lock` in CI (registry integrity for `@flesler/cursor-canvas-web`).

##### Changed
- `@flesler/cursor-canvas-web@^1.5.0` (split tree-shakeable shim modules).
- ESLint formatting aligned with typescript-starter (2-space indent).
- README links to [cursor-canvas-web](https://github.com/flesler/cursor-canvas-web) near the top.

## [1.9.0]
#### 2026-11-03

##### Added
- Showcase Lane depth bar chart uses single-series per-category colors (shim bar fill parity).
- Agent skill lists superset typings to read beside `vendor-path`.

##### Changed
- `@flesler/cursor-canvas-web@^1.4.0` (bar chart colors, value-axis labels/grid, `extra.categoryAxis.width`).
- `.prettierrc.json` with `requirePragma` so external format hooks skip sources; refreshed `docs/showcase-*.png`.

## [1.8.1]
#### 2026-11-03

##### Fixed
- PNG and JPG exports size to the canvas (`main`) instead of the Playwright viewport height.

##### Changed
- `--override-height` help text notes PNG/JPG resize to the canvas after the viewport pass.

## [1.8.0]
#### 2026-10-29

##### Added
- `open-canvas vendor-path` and slim agent skill (read shim vendor via CLI; no copied SDK tree).
- Showcase GitHub Pages header: same-tab light/dark toggle (`./` / `./dark.html`); repo link stays SDK `Link`.

##### Changed
- Export shell seeds host `kind` + `brand` via Vite `__THEME__` / `__BRAND__` for `useHostTheme()` parity with Cursor.
- `@flesler/cursor-canvas-web@^1.2.1`; README theme note; skill `--brand` flag.
- Refreshed `docs/showcase-*.png`.

## [1.7.0]
#### 2026-10-28

##### Added
- `open-canvas vendor-path`: absolute path to shim `src/vendor` (same resolver as verify/generate).
- `generate --cursor-out <path>`: write `--formats cursor` output outside `out/<stem>.canvas.tsx` (smoke-tested).
- Showcase sequence diagram section (SVG, host theme tokens).

##### Changed
- CLI: `--height` renamed to `--override-height` (Playwright viewport height; default `900` unchanged).
- Export shell drops `min-height: 100vh`; PDF page height follows content `scrollHeight` without a DOM min-height workaround.
- PNG/JPG/PDF and README screenshots use document-sized exports (fixed viewport height no longer forced in `example:screenshot`).
- Skill install writes **SKILL.md** only; agents use `open-canvas vendor-path` (no copied `assets/` / `references/`).
- Skill bundle documents generate flags (`--width`, `--override-height`, `--cursor-out`, selectors, render options).

##### Fixed
- Sidecar HTML generate integration test timeout under CI load (`30s`).

## [1.6.0]
#### 2026-10-20

##### Added
- `CURSOR_CANVAS_WEB_ROOT` for local shim checkout; export Vite config resolves superset typings from the shim package.

##### Changed
- `@flesler/cursor-canvas-web@^1.2.0` (superset `cursor/canvas` types on npm).
- Node `24.11.1` via `.nvmrc`; shim sync script uses `npm run build:lib`.
- Dropped legacy shim path fallbacks; showcase and verify require shim `src/superset`.

##### Fixed
- Sidecar state seeding when the canvas path is a symlink.
- PDF export blank second page from nested `100vh` min-heights.

## [1.5.0]
#### 2026-10-15

##### Added
- `generate --inline-state` with `--formats cursor`: embed `.canvas.data.json` in the emitted file.
- Export Vite pipeline in `buildExportViteConfig` with plugin unit tests; tarball ships `dist/export-vite-config.js` instead of root `vite.config.ts`.

##### Changed
- Html/png/pdf/jpg exports inline sidecar state into the canvas bundle (`__canvasJsonState`); `localStorage` is seeded only for missing keys.
- `generate` calls `vite.build()` in-process (no subprocess / env-driven config file).
- Showcase exercises more SDK patterns (Divider, host brand palette, table tones, env snapshot from sidecar).
- README and skill bundle trimmed for consumers.

## [1.4.0]
#### 2026-10-14

##### Added
- Canvas state sidecar: sibling `<stem>.canvas.data.json` (flat object) hydrates `useCanvasState` before mount during `generate` / render.
- Unit tests for sidecar path resolution and parsing; showcase `showcase.canvas.data.json` example.

##### Changed
- README documents sidecar behavior; skill bundle note; smoke covers sidecar path; refreshed showcase screenshots.

## [1.3.2]
#### 2026-10-14

##### Changed
- `@flesler/cursor-canvas-web@^1.1.2`.
- `generate`: silent Vite builds by default; `OPEN_CANVAS_DEBUG=1` for verbose logs; stderr on failure.
- Vite build: `reportCompressedSize: false`; refreshed showcase screenshots.

## [1.3.1]
#### 2026-10-14

##### Added
- `shim-visual` agent skill and parity notes for chart rendering vs the IDE.

##### Changed
- `@flesler/cursor-canvas-web@^1.1.1`.
- Showcase layout: responsive typography, theme row, DAG scaling, header repo link; refreshed README screenshots.
- CI: `actions/checkout` and `setup-node` v5; drop redundant shim contract job.
- `test:pack` rejects git/file lockfile resolutions for the shim; lockfile uses npm tarball only.
- Lighter pre-push hooks; release skill documents agent boundaries.

## [1.3.0]
#### 2026-10-14

##### Added
- Agent skill bundle (`open-canvas skill`) with pinned `assets/sdk` + `manifest.json` (`contentHash`).
- `open-canvas skill` copies SDK types from `@flesler/cursor-canvas-web`; `npm run test:pack`; contract line on `verify` / `skill`.
- GitHub Pages via `npm run build:github-pages` → `.cache/github-pages`.

##### Changed
- `@flesler/cursor-canvas-web@^1.1.0`.
- Skill bundle is `SKILL.md` only in-repo; types come from the shim dependency.
- npm `files` whitelist (runtime only).

## [1.2.1]
#### 2026-10-13

##### Added
- GitHub Pages live showcase (`npm run build:github-pages`, deploy workflow).

##### Changed
- User-facing README and npm description (agent-ready visuals, not “export from Cursor”).
- CLI `name` / `description` / `version` read from `package.json` via `src/pkg.ts`; path helpers in `src/paths.ts`.

## [1.2.0]
#### 2026-10-13

##### Added
- `generate --selector` (repeatable / comma-separated): isolate matched nodes for `html`, `png`, `pdf`, `jpg` via `querySelectorAll` (head preserved).

##### Changed
- Showcase `Section` supports `id` for export targets; visual verify script uses `#section-charts`.

## [1.1.3]
#### 2026-10-13

##### Changed
- Showcase exercises newer SDK surface (theme categories, React hooks, chart prefixes).
- Pairs with `@flesler/cursor-canvas-web@1.0.2` (manual SDK contract; chart prop tolerance). Bump `^1.0.2` in `package.json` / lock after shim is on npm.

## [1.1.2]
#### 2026-10-13

##### Changed
- `@flesler/cursor-canvas-web@^1.0.1` (shim `PieChart` sizing).
- Example: single `example/showcase.canvas.tsx` (SDK gallery + data imports); README light/dark screenshots and fork link.
- Contract verifies fork `demo.canvas.tsx` when sibling shim repo is present; `npm run example:cursor` for cursor emit.

## [1.1.1]
#### 2026-10-13

##### Changed
- **Recharts 3** (`^3.10.1`), aligned with `@flesler/cursor-canvas-web` peer range (drops deprecated 2.x install warning).
- Runtime deps: Mantine **8.3.18**, React **19.3**, Vite **7.3**, Playwright **1.64**, TypeScript **5.9**, ts-morph **28** (stay on Mantine 8 until shim peers allow 9).

## [1.1.0]
#### 2026-10-13

##### Changed
- Dependency `@flesler/cursor-canvas-web@^1.0.0` (npm fork; SDK contract + Mantine 8).
- Vite resolve dedupes React/Mantine; `ensureChromium` for headless renders.

## [1.0.2]
#### 2026-10-13

##### Added
- CLI `-v` / `--version`.

##### Changed
- `engines.node`: `>=22.12.0` (shim + Vite 7; drop npm 11 pin).
- Docs: `docs/TODO.md`; removed `docs/spec.md`; trimmed README and agent SKILL.

## [1.0.1]
#### 2026-10-13

##### Fixed
- `verify`: pin `@types/react` so canvas JSX matches `cursor/canvas` types.
- PNG screenshots: omit JPEG `quality` (Playwright rejects it for PNG).

## [1.0.0]
#### 2026-10-13

##### Added
- `generate` (default): HTML, PNG, PDF, JPG, and IDE-ready `.canvas.tsx` (`--formats cursor`).
- `verify <canvas>`: typecheck canvases (`cursor/canvas` + data imports).
- `skill`: print or install agent `SKILL.md`.
- Data imports: JSON, JSONL, CSV, TSV, YAML beside the canvas file.
- E2E `npm run test:smoke` (external canvas + prod pack install).

##### Changed
- npm package `@flesler/open-canvas`; CLI `open-canvas`; repo `flesler/open-canvas`.
- Positional canvas path (no `--canvas`); bin `bin/open-canvas.js`.
- PDF via Playwright `page.pdf()`; centralized render options in `render-options.ts`.
- Vite resolve for canvases outside the package (`src/pkg.ts`).
- Example canvas: `example/showcase.canvas.tsx`.

##### Removed
- `export` subcommand name (use `generate`).
- Separate `load-data-file` module (merged into `util`).
