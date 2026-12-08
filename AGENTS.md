# open-canvas: how `check` decides

The goal is a canvas that renders well in the fewest agent turns and tokens. Every message `check` prints costs the agent a turn, so each one must earn it.

- **Error**: something visibly broken (unreadable, cut off, lost in print) that the agent can fix in one edit without losing information. The message names that edit, with numbers when it has them (`use fontSize ≥ 12.5`), never a direction to explore ("give it more room").
- **Warning**: likely wrong but sometimes intended (suspicious data, hard-coded palette colors, size). A run with only warnings prints `OK · N warnings`: agents loop until `OK`, so warnings must never block it.
- **Silent**: anything whose only fix deletes content (turning value labels off, dropping a tick, removing an ellipsis). Fix the shim's rendering instead, or make it a warning.
- When the web shim and Cursor render differently, fix the shim to match Cursor before adding a check for the difference.
- Before shipping a new check, run it over real canvases: every hit on a canvas that reads fine is a false positive to fix in the check, not in the canvas.
- `data-oc-src` is internal. Outline builds stamp it on the JSX we generate (charts, `<svg>`, `*.svg?react`) so a problem can name `file:line`. When a new surface should be named that way, wire the stamp in the outline build and let it reach the DOM node `check` reads. Do not document it in the skill or ask canvas authors to pass it.
- Export output (md, `outline --text`, `--links`) is pinned whole in `test/golden/`. When an export bug slips through, add the pattern to `document.canvas.tsx` and review the golden diff after `vitest -u`. Do not also assert that shape in a unit test or a `toContain` on another canvas. A unit test is only for a rule the document does not show.
