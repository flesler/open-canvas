#!/usr/bin/env bash
# End-to-end smoke: canvas outside the package tree + prod install (--omit=dev).
#
#   npm run build:cli && npm run test:smoke              # local dist + npm pack (default)
#   npm run test:smoke:global                            # @flesler/open-canvas@latest (global prefix)
#   bin/smoke.sh --both                                  # all of the above
#
# Not part of `npm test` (slower, needs full dist + pack unless --global only).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODE=pack
SHOWCASE=showcase.canvas.tsx

usage() {
  cat <<EOF
Usage: $(basename "$0") [--pack | --global | --both]

  --pack    Local dist/cli.js + npm pack install (default)
  --global  npm install -g @flesler/open-canvas@latest (isolated prefix)
  --both    --pack and --global
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --pack)
      MODE=pack
      shift
      ;;
    --global)
      MODE=global
      shift
      ;;
    --both)
      MODE=both
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "smoke: unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

stage_external() {
  local dest="$1"
  local run_dir="$dest/run"
  mkdir -p "$run_dir"
  cp "$ROOT/example/$SHOWCASE" "$run_dir/"
  cp "$ROOT/example/showcase.canvas.data.json" "$run_dir/"
  cp -r "$ROOT/example/data" "$run_dir/data"
  cp "$ROOT/package.json" "$dest/package.json"
}

run_agent_skill_smoke() {
  local label="$1"
  shift
  local -a OC=("$@")

  echo "== smoke ($label): skill + vendor-path (agent docs) =="
  local skill_dir vendor
  skill_dir="$(mktemp -d /tmp/open-canvas-smoke-skill-XXXXXX)"
  "${OC[@]}" skill "$skill_dir" >/dev/null
  test -f "$skill_dir/SKILL.md"
  vendor="$("${OC[@]}" vendor-path 2>/dev/null | tr -d '\n')"
  test -f "$vendor/canvas/SKILL.md"
  test -f "$vendor/canvas-sdk/index.d.ts"
  rm -rf "$skill_dir"
}

run_with_open_canvas() {
  local label="$1"
  shift
  local -a OC=("$@")

  run_agent_skill_smoke "$label" "${OC[@]}"
  echo "== smoke ($label): check + generate (canvas in /tmp) =="
  local external
  external="$(mktemp -d /tmp/open-canvas-smoke-external-XXXXXX)"
  stage_external "$external"
  "${OC[@]}" check "$external/run/$SHOWCASE" --max-warnings 0
  "${OC[@]}" generate "$external/run/$SHOWCASE" --formats html,pdf --theme light
  test -f "$external/run/out/showcase.html"
  test -f "$external/run/out/showcase.pdf"
  if ! grep -q "Latency (ms), step" "$external/run/out/showcase.html"; then
    echo "smoke: showcase html is missing the library step-curve example" >&2
    exit 1
  fi
  node -e "
const fs = require('node:fs');
const pdf = fs.readFileSync('$external/run/out/showcase.pdf');
const text = pdf.toString('latin1');
const n = Number(text.match(/\\/Count\\s+(\\d+)/)?.[1] ?? 0);
if (n < 2) {
  console.error('smoke: expected showcase.pdf with multiple pages, got', n);
  process.exit(1);
}
const heights = [...text.matchAll(/\\/MediaBox\\s*\\[\\s*[\\d.]+\\s+[\\d.]+\\s+[\\d.]+\\s+([\\d.]+)\\s*\\]/g)].map((m) => Number(m[1]));
if (heights.length < 2) {
  console.error('smoke: expected MediaBox heights in showcase.pdf');
  process.exit(1);
}
const rounded = heights.map((h) => Math.round(h));
const expected = [1913, 1565, 1484];
const mismatch =
  rounded.length !== expected.length
  || rounded.some((h, i) => Math.abs(h - expected[i]) > 4);
if (mismatch) {
  console.error(
    'smoke: showcase.pdf page heights (pt) expected',
    expected.join(', '),
    'got',
    rounded.join(','),
  );
  process.exit(1);
}
console.error('smoke: showcase.pdf', n, 'pages; page heights (pt):', rounded.join(', '));
"
  printf '%s\n' \
    'import type { ReactNode } from "react"' \
    'import { Stack } from "cursor/canvas"' \
    'import { Clock } from "lucide-react"' \
    'const label: ReactNode = "cursor emit"' \
    'export default function T() { return <Stack><Clock size={12} />{label}</Stack> }' \
    > "$external/run/cursor-smoke.canvas.tsx"
  "${OC[@]}" check --fast "$external/run/cursor-smoke.canvas.tsx"
  "${OC[@]}" generate "$external/run/cursor-smoke.canvas.tsx" --formats cursor -o "$external/cursor-dest"
  test -f "$external/cursor-dest/cursor-smoke.canvas.tsx"
  if grep -q "lucide-react" "$external/cursor-dest/cursor-smoke.canvas.tsx"; then
    echo "smoke: cursor emit kept the lucide-react import" >&2
    exit 1
  fi
  grep -q "<svg" "$external/cursor-dest/cursor-smoke.canvas.tsx"
  "${OC[@]}" check --fast "$external/cursor-dest/cursor-smoke.canvas.tsx"
  test "$("${OC[@]}" icon arrow down | head -1)" = ArrowDown
  "${OC[@]}" icon --png Clock ArrowDown -o "$external/icons.png" >/dev/null
  test -s "$external/icons.png"
  test ! -f "$external/run/out/cursor-smoke.canvas.tsx"
  rm -rf "$external"
}

# references/recipes.md examples: ejected wrapper + direct library and /extend imports (web formats only).
run_recipes_smoke() {
  local label="$1"
  shift
  local -a OC=("$@")

  echo "== smoke ($label): recipes check --fast + generate (canvas in /tmp) =="
  local external
  external="$(mktemp -d /tmp/open-canvas-smoke-recipes-XXXXXX)"
  cp "$ROOT/example/recipes.canvas.tsx" "$external/"
  cp -r "$ROOT/example/recipes" "$external/recipes"
  "${OC[@]}" check --fast "$external/recipes.canvas.tsx"
  "${OC[@]}" generate "$external/recipes.canvas.tsx" --formats html,png --theme light
  test -f "$external/out/recipes.html"
  test -f "$external/out/recipes.png"
  if ! grep -q "cache off" "$external/out/recipes.html"; then
    echo "smoke: recipes html is missing the library marker example" >&2
    exit 1
  fi
  rm -rf "$external"
}

# Full check (render problems, not only types). Our examples must be warning-free; user canvases stay exit 0 on warnings.
run_examples_check() {
  local label="$1"
  shift
  local -a OC=("$@")

  echo "== smoke ($label): full check of every example =="
  local out canvas stem failed=0 pid pids=()
  out="$(mktemp -d /tmp/open-canvas-smoke-examples-XXXXXX)"
  for canvas in "$ROOT"/example/*.canvas.tsx; do
    stem="$(basename "$canvas" .canvas.tsx)"
    mkdir -p "$out/$stem"
  done
  for canvas in "$ROOT"/example/*.canvas.tsx; do
    base="$(basename "$canvas")"
    # recipes: intentional DATA warning. showcase: full check on external copy in run_with_open_canvas.
    if [[ "$base" == "recipes.canvas.tsx" || "$base" == "$SHOWCASE" ]]; then
      continue
    fi
    stem="$(basename "$canvas" .canvas.tsx)"
    "${OC[@]}" check "$canvas" --max-warnings 0 -o "$out/$stem" &
    pids+=($!)
  done
  for pid in "${pids[@]}"; do
    wait "$pid" || failed=1
  done
  rm -rf "$out"
  if [[ "$failed" != 0 ]]; then
    exit 1
  fi
}

run_local_dist() {
  if [[ ! -f "$ROOT/dist/cli.js" ]]; then
    echo "smoke: missing dist/cli.js — run npm run build:cli first" >&2
    exit 1
  fi
  local oc=(node "$ROOT/dist/cli.js")
  local failed=0 pid pids=()
  run_examples_check "local dist" "${oc[@]}" &
  pids+=($!)
  run_recipes_smoke "local dist" "${oc[@]}" &
  pids+=($!)
  for pid in "${pids[@]}"; do
    wait "$pid" || failed=1
  done
  if [[ "$failed" != 0 ]]; then
    exit 1
  fi
  run_with_open_canvas "local dist" "${oc[@]}"
}

# vite → rollup needs a platform `@rollup/rollup-*` optional dep; npm/cli#4828 can skip it on `npm install *.tgz --omit=dev`.
ensure_rollup_native() {
  if node -e "require('rollup/dist/native.js')" >/dev/null 2>&1; then
    return 0
  fi
  npm install --omit=dev
  if ! node -e "require('rollup/dist/native.js')" >/dev/null 2>&1; then
    echo "smoke: rollup platform binary still missing after npm install retry (npm/cli#4828)" >&2
    exit 1
  fi
}

run_pack_install() {
  local tarball tarball_dir pack_dir
  local CI_PACK="$ROOT/.cache/open-canvas-ci-pack.tgz"
  tarball_dir="$(mktemp -d /tmp/open-canvas-smoke-pack-XXXXXX)"
  if [[ -f "$CI_PACK" ]]; then
    echo "== smoke: install ci pack (--omit=dev) =="
    tarball="$CI_PACK"
  else
    echo "== smoke: npm pack + install (--omit=dev) =="
    npm pack --pack-destination "$tarball_dir" --silent
    tarball="$(ls "$tarball_dir"/flesler-open-canvas-*.tgz | head -1)"
  fi

  pack_dir="$(mktemp -d /tmp/open-canvas-smoke-install-XXXXXX)"
  (
    cd "$pack_dir"
    npm init -y >/dev/null
    local shim_root="${CURSOR_CANVAS_WEB_ROOT:-$ROOT/../cursor-canvas-web}"
    local shim_spec
    shim_spec="$(node -e "const v=require('$ROOT/package.json').dependencies['@flesler/cursor-canvas-web'];process.stdout.write(v||'')")"
    if [[ -f "$shim_root/package.json" ]] && [[ "$shim_spec" != file:* ]]; then
      if ! npm view "@flesler/cursor-canvas-web@${shim_spec#^}" version &>/dev/null; then
        local shim_name shim_tgz
        shim_name="$(npm pack "$shim_root" --pack-destination "$tarball_dir" --silent)"
        shim_tgz="$tarball_dir/$shim_name"
        npm install "$shim_tgz" --omit=dev
      fi
    fi
    if [[ "$shim_spec" == file:* ]]; then
      local shim_name shim_tgz
      shim_name="$(npm pack "$shim_root" --pack-destination "$tarball_dir" --silent)"
      shim_tgz="$tarball_dir/$shim_name"
      npm install "$shim_tgz" --omit=dev
    fi
    npm install "$tarball" --omit=dev
    ensure_rollup_native

    printf '%s\n' \
      'import { Stack } from "cursor/canvas"' \
      'export default function T() { return <Stack /> }' \
      > smoke.canvas.tsx
    npx --yes open-canvas check --fast smoke.canvas.tsx

    local ext
    ext="$(mktemp -d /tmp/open-canvas-smoke-pack-ext-XXXXXX)"
    stage_external "$ext"
    npx --yes open-canvas generate "$ext/run/$SHOWCASE" --formats html --theme light
    test -f "$ext/run/out/showcase.html"
    rm -rf "$ext"
  )

  rm -rf "$tarball_dir" "$pack_dir"
}

run_global_latest() {
  echo "== smoke: npm install -g @flesler/open-canvas@latest (isolated prefix) =="
  local prefix_dir
  prefix_dir="$(mktemp -d /tmp/open-canvas-smoke-global-XXXXXX)"
  npm install -g @flesler/open-canvas@latest --prefix "$prefix_dir" --silent

  local oc="$prefix_dir/bin/open-canvas"
  if [[ ! -x "$oc" ]]; then
    echo "smoke: expected global bin at $oc" >&2
    rm -rf "$prefix_dir"
    exit 1
  fi

  run_with_open_canvas "npm @latest" "$oc"
  rm -rf "$prefix_dir"
}

case "$MODE" in
  pack)
    run_local_dist
    run_pack_install
    ;;
  global)
    run_global_latest
    ;;
  both)
    run_local_dist
    run_pack_install
    run_global_latest
    ;;
esac

echo "smoke OK"
