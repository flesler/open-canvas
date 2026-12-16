# ASCII export

`open-canvas generate path/to/x.canvas.tsx -f ascii` writes `<name>.ascii`.

It is a picture of the page in characters, for a reader who cannot see the PNG. Words are copied from the page into place. The rest follows the usual luminance ramp `@%#*+=-:. ` (Paul Bourke): `@` is the darkest ink, a space is empty paper. Columns follow `--width` (8px of the viewport per column).

Use it for layout you would otherwise look at: which shape is taller, which region is darker, where a sentence sits, a rough chart. Darkness is not color. Two hues of the same lightness look the same.

It does not show components, HTML, or fonts. A huge word is not a larger font. The letters stay one line; the extra ink becomes more rows of the ramp, so the word sits in a taller dark block. Exact series, tables, and wording you need to quote stay with [md](md.md) and `outline`. Do not read the ramp as numbers.
