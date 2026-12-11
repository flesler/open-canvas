# Icons

Search, then paste one exact name. Inline the `<svg>`. Do not import `lucide-react`. No emoji.

1. `open-canvas icon <words>` — every word must match. `"arrow down"` and `arrow down` are the same search. The name before the colon is the result (`arrow-down`). After the colon is the category (`arrows`, `time`) and, when Lucide wrote one, a short use note. There is no description on every icon. Tag synonyms are not printed.
2. Numbered copies share one line (`clock-1…clock-12`). Use the unsuffixed name (`clock`) unless you need that number.
3. `open-canvas icon <name> --jsx` prints one `<svg>`. Paste it. Color it with `useHostTheme()` through `style={{ color }}` or `stroke` (the stroke is `currentColor`).
4. An old or guessed name (`triangle-alert`) exits 1 and lists closest names (`triangle-exclamation-point`). Pick one and run `--jsx` again. It does not print the svg until the name is exact.

Flag a table cell, legend, and sort arrow: [recipes](recipes.md).
