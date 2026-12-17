# ASCII export

`open-canvas generate path/to/x.canvas.tsx -f ascii` writes `<name>.ascii`.

It is a picture of the page in characters, for a reader who cannot see the PNG. Words are copied from the page near where they render. The rest follows the usual luminance ramp `@%#*+=-:. ` (Paul Bourke): `@` is the darkest ink, a space is empty paper. Columns follow `--width` (8px of the viewport per column). Body padding is omitted on the ASCII capture to save tokens; treat the page as still having its usual gutter.

Use it for layout you would otherwise look at: which block is taller, which region is darker, where a chart sits, rough bar ordering. Darkness is not color. Two hues of the same lightness look the same.

Pair it with `outline --text` (or `generate --formats md`) for exact wording, tables, and chart series. ASCII is spatial; outline is semantic. Letters that would share a column are kept in order in the following cells, and a space in the text stays a space. A run that runs out of room before the next label or the right edge ends with `...` and its last character (`Hello...d`), on that same row.

It does not show components, HTML, contrast, or font size. A huge headline is a taller dark block in the ramp, not a bigger typeface. Very light chart lines and pale UI chrome may disappear into the paper.