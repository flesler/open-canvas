#!/usr/bin/env bash
# Check every canvas in a list without writing next to those files.
# Usage: sweep.sh [list]     default list: <repo>/.cache/optimize/sources.txt
# List: one path per line, blank lines and # comments skipped. Missing list prints
# `no sources` and exits 0. Each check uses an absolute --out under <repo>/.cache/optimize/sweep/<id>/
# (a relative --out is resolved next to the canvas). The snapshot is kept, so the first
# run says `baseline saved` and a later run is the stable verdict.
# Stdout: one `OK <path>` per clean canvas; otherwise the check text under a `--- <path>` line.
# Exit 1 when any check exits 1. Width is 1280.
set -euo pipefail
usage() { awk 'NR==1{next} /^[^#]/{exit} {sub(/^# ?/,""); print}' "$0"; exit "${1:-0}"; }
[[ "${1:-}" == "-h" || "${1:-}" == "--help" ]] && usage 0
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
list=${1:-$root/.cache/optimize/sources.txt}
width=1280
[[ -f $list ]] || { echo "no sources"; exit 0; }
fail=0
while IFS= read -r line || [[ -n $line ]]; do
  line=${line%%#*}
  line=${line#"${line%%[![:space:]]*}"}
  line=${line%"${line##*[![:space:]]}"}
  [[ -n $line ]] || continue
  canvas=$(realpath "$line")
  id=$(printf %s "$canvas" | sha1sum | awk '{print $1}' | cut -c1-12)
  dir=$root/.cache/optimize/sweep/$id
  mkdir -p "$dir"
  code=0
  open-canvas check "$canvas" -o "$dir" --width "$width" >"$dir/check.txt" 2>"$dir/check.err" || code=$?
  if [[ $code -eq 0 && $(cat "$dir/check.txt") == OK ]]; then
    echo "OK $canvas"
  else
    echo "--- $canvas"
    cat "$dir/check.txt"
    [[ -s $dir/check.err ]] && cat "$dir/check.err" >&2
  fi
  [[ $code -eq 0 ]] || fail=1
done <"$list"
exit "$fail"
