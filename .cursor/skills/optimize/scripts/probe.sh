#!/usr/bin/env bash
# Bytes an agent reads for one canvas: check verdict, outline, markdown, optional page-1 PNG.
# Usage: probe.sh <file.canvas.tsx> [--png] [--width N]
# One check. The snapshot stays in <repo>/.cache/optimize/probe/<id>/, so the first run prints
# `TEXT CHANGES · baseline saved` and later runs are the stable verdict. --out is absolute:
# a relative one is resolved next to the canvas. --width defaults to 1280.
# Stdout: the check text, then `outline`, `md`, and (with --png) `png` lines: `<bytes> <path>`.
# Exit 1 when check does.
set -euo pipefail
usage() { awk 'NR==1{next} /^[^#]/{exit} {sub(/^# ?/,""); print}' "$0"; exit "${1:-0}"; }
[[ "${1:-}" == "-h" || "${1:-}" == "--help" ]] && usage 0
[[ $# -ge 1 && -n "${1:-}" ]] || usage 1
canvas=$(realpath "$1")
shift
png=0
width=1280
while [[ $# -gt 0 ]]; do
  case $1 in
    --png) png=1 ;;
    --width) shift; width=${1:?--width needs a number} ;;
    *) usage 1 ;;
  esac
  shift
done
[[ -f $canvas ]] || { echo "no such canvas: $canvas" >&2; exit 1; }
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
id=$(printf %s "$canvas" | sha1sum | awk '{print $1}' | cut -c1-12)
dir=$root/.cache/optimize/probe/$id
mkdir -p "$dir"
code=0
open-canvas check "$canvas" -o "$dir" --width "$width" >"$dir/check.txt" 2>"$dir/check.err" || code=$?
cat "$dir/check.txt"
[[ -s $dir/check.err ]] && cat "$dir/check.err" >&2
open-canvas outline "$canvas" --width "$width" >"$dir/outline.txt"
bytes() { wc -c <"$1" | tr -d ' '; }
echo "outline $(bytes "$dir/outline.txt") $dir/outline.txt"
open-canvas generate "$canvas" -f md -o "$dir" -n probe --width "$width" -q
echo "md $(bytes "$dir/probe.md") $dir/probe.md"
if [[ $png == 1 ]]; then
  open-canvas generate "$canvas" -f png --page 1 -o "$dir" -n probe --width "$width" -q
  echo "png $(bytes "$dir/probe-p1.png") $dir/probe-p1.png"
fi
exit "$code"
