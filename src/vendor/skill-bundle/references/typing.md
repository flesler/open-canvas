# Typing (verify / generate)

Read when authoring props — not for every export.

After `open-canvas vendor-path`:

1. `$VENDOR/canvas/SKILL.md` — vendor authoring (skip IDE-only paths when exporting).
2. `$VENDOR/canvas-sdk/*.d.ts` — SDK contract for the IDE and skill bundle.
3. `@flesler/cursor-canvas-web/src/superset/index.d.ts` — `open-canvas verify` (SDK plus host attrs: `className`, `title`, `aria-*`, `data-*`). The IDE typechecks the SDK and does not apply those attrs. For both, use a real element (`<div className="…">`).

When a prop is not in those types, import the library component directly. [libraries](libraries.md).
