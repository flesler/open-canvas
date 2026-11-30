# Typing (verify / generate)

Read when authoring props — not for every export.

After `open-canvas vendor-path`:

1. `$VENDOR/canvas/SKILL.md` — vendor authoring (skip IDE-only paths when exporting).
2. `$VENDOR/canvas-sdk/*.d.ts` — contract for `verify`, `generate`, and the IDE.

When a prop is not in those types, import the library component directly. [libraries](libraries.md).
