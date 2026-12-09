# Typing (check / generate)

Read when authoring props — not for every export.

1. `open-canvas vendor-path --superset` — the `cursor/canvas` typings `open-canvas check` uses: the SDK plus host attrs every SDK component forwards to its DOM node (`id`, `className`, `title`, `role`, `aria-*`, `data-*`, …). `<Stack id="plan">` works in web exports.
2. `$VENDOR/canvas-sdk/*.d.ts` (`VENDOR=$(open-canvas vendor-path)`) — the narrower SDK contract the Cursor IDE typechecks. The IDE drops host attrs, so for `--formats cursor` put them on a real element (`<div id="plan" />`).
3. `$VENDOR/canvas/SKILL.md` — vendor authoring (skip IDE-only paths when exporting).

When a prop is not in those types, import the library component directly. [libraries](libraries.md).
