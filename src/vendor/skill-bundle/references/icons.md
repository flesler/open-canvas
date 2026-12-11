# Icons

Search, then paste one exact name. Inline the `<svg>`. Do not import `lucide-react`. No emoji.

1. `open-canvas icon <words>` — every word must match. `"arrow down"` and `arrow down` are the same search. The name before the colon is the result (`arrow-down`). After the colon is the category (`arrows`, `time`) and, when Lucide wrote one, a short use note. When a hit came from a tag instead of the name, the line adds `· matched "slow"` (one Lucide tag word, not the full synonym list). Name hits like `clock` for `clock` stay as `clock: time`.
2. Numbered copies share one line (`clock-1…clock-12`). Use the unsuffixed name (`clock`) unless you need that number.
3. `open-canvas icon <name> --jsx` prints one `<svg>`. Paste it. Color it with `useHostTheme()` through `style={{ color }}` or `stroke` (the stroke is `currentColor`).
4. An old or guessed name (`triangle-alert`) exits 1 and lists closest names (`triangle-exclamation-point`). Pick one and run `--jsx` again. It does not print the svg until the name is exact.

If you can view images and two or three names look alike, render them once: `open-canvas icon --png circle-check badge-check square-check` writes a labeled PNG (default `/tmp/open-canvas-icons.png` and prints the path). Pick a name, then `--jsx`. Skip `--png` without vision; names, categories and matched tags are enough.

Flag a table cell, legend, and sort arrow: [recipes](recipes.md).
