# Vision (local VLM on canvas exports)

Agents that author canvases cannot see the PNG. Look at renders with **Qwen3.5-9B-UD-Q4_K_XL** on the llama.cpp router (`http://127.0.0.1:58261`), projector `mmproj-Qwen3.5-Q4_K_M`. Thinking off. Seed `42`, temperature `0`. About **6651 MiB** with the projector loaded.

`node bin/vision/run.mjs` exports `example/showcase.canvas.tsx` crops and scores the replies. `--export-only` writes PNGs. `--skip-export` reuses `.cache/vision/`.

| Image | Selector |
|---|---|
| intro | `#section-intro` |
| stats | `#section-stats` |
| charts | `#section-charts` |
| diff | `#section-diff` |
| page 1 | `--page 1` |

## What works

Qwen3.5-9B at UD-Q4 with the **Q4 projector** reads the showcase crops: title, shim line, stats 35 / 3 / 1, chart headings, pie legend, and the diff. It does not invent layout bugs. On a full page it still gets the sections and the `./data/*` line. It paraphrases the H1 instead of quoting `Cursor Canvas SDK showcase` when that title is small.

## What does not

**BF16 mmproj does not earn the extra GPU.** Same crops, same facts, same seed. Cost was **+374 MiB** (7025 vs 6651). The only change on the full page was a swap: it quoted the H1, and it misread `./data/*` as `../data/*`. That is not a better read.

**Gemma 4 12B QAT is worse.** It fit (intro ~7287 MiB, page 1 ~7307 MiB) and then misread the dense page: latency axis as 0–200 ms, “Failing” as “Falling”, wrong lane labels and bar values. Weights, its mmproj, and the preset are removed.

**InternVL3.5-8B Q5_K_M is worse on faults.** It fit (6507 MiB, 4096 context) and then missed the overlap, the tiny type, and the clipped ticks. Weights, its mmproj, and the preset are removed.

## Faults

`node bin/vision/faults.mjs` renders the canvases `check` already fails, then asks two questions of each PNG.

| Image | Fixture | What `check` says |
|---|---|---|
| overlap | `test/fix-fixtures/value-labels` | value labels overlap (`150` on `130`) |
| tiny | `test/fix-fixtures/small-svg` | `SMALL TEXT` (under 8px) |
| clipped | `test/fix-fixtures/value-suffix-caption` | y-axis ticks cut off (`950` reads as `1K` / `00`) |
| clean | showcase `#section-stats` | nothing |

Caption is Qwen3.5. System One is **`vllm-d3-mini-VL-Q4_K_M`**: the same mini weights as the text preset, plus `mmproj-vllm-d3-mini-BF16.gguf` (**5831 MiB**). On the 1200 bench mini is **81.8%** blended versus d1-2B **80.3%**. d3-flash is **85.6%** and also has a projector on disk. That gap is the one you already skip for speed, so the vision preset is mini, not flash. `POST /v1/systemone`, three `noul` questions, yes if the score is at least 0.5. Paths are absolute. A `~` in `mmproj` does not load.

Two caption wordings, same seed. Prompts stay general. They do not name these fixtures.

| | scan ("name the problem, or none") | read (quote labels, then `overlap=` / `clipped=` / `tiny=`) | System One with those three words defined in `state` |
|---|---|---|---|
| overlap | calls it cut off | `overlap=yes` | **0.57** (was 0.12) |
| clipped ticks | talks about sort order | `clipped=yes` | 0.38 (still no) |
| tiny text | "too small to read" | `tiny=no` (it can read the words) | **0.82** |
| clean card | `none` | all no | 0.00 / 0.04 / 0.09 |

A wording that only says "missing a digit" does not separate the charts: the overlap image scores 0.48 and the clipped image 0.46. Asking the caption model to quote the labels and also call still-readable type tiny makes it drop the clipped hit. So one prompt does not cover all three. `check` still owns clipped ticks for System One, and it still owns the 8px rule, because the caption model treats that type as readable once it has transcribed it.

`--thinking medium` turns thinking on for the caption model only (`reasoning_effort=medium`, 512-token budget; the preset budget of 0 would end the thought immediately). System One has no thinking mode. With thinking, the short prompt names the overlapping `100`/`150` and still says `none` on the clean card, but it now calls the tiny SVG fine and still talks about sort order on the clipped axis. The quote-then-judge prompt gets worse: it marks the overlap chart as clipped and the clipped chart as overlap.

So System One is a real yes/no on these images, and it agrees with the caption model. Neither one replaces `check` for overlap or clipped text. Contrast and uneven margins are not in a canvas fixture (`check` measures contrast in a unit test, not a `.canvas.tsx`). `open-canvas check` stays the source of layout errors.
