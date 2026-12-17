#!/usr/bin/env bash
# Fail if npm pack would ship dev-only paths (bin/*.sh, bin/*.ts, tsconfigs, etc.).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

npm run check:lock

if [[ ! -f dist/cli.js ]]; then
  echo "check-npm-pack: run npm run build:cli first" >&2
  exit 1
fi

mkdir -p "$ROOT/.cache"
CI_PACK="$ROOT/.cache/open-canvas-ci-pack.tgz"
tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT
tgz_name="$(npm pack --pack-destination "$tmpdir" --silent)"
tgz="$tmpdir/$tgz_name"
cp "$tgz" "$CI_PACK"
list="$(tar -tzf "$tgz" | sed 's|^package/||')"

fail=0
while IFS= read -r path; do
  case "$path" in
    bin/*)
      if [[ "$path" != bin/open-canvas.js ]]; then
        echo "check-npm-pack: forbidden in tarball: $path" >&2
        fail=1
      fi
      ;;
    scripts/* | example/* | docs/* | .github/* | .cursor/*)
      echo "check-npm-pack: forbidden in tarball: $path" >&2
      fail=1
      ;;
    dist/*)
      case "$path" in
        dist/cli.js | dist/index.js | dist/index.d.ts) ;;
        *)
          echo "check-npm-pack: forbidden in tarball: $path" >&2
          fail=1
          ;;
      esac
      ;;
    tsconfig*.json)
      echo "check-npm-pack: forbidden in tarball: $path" >&2
      fail=1
      ;;
  esac
done <<< "$list"

required=(
  bin/open-canvas.js
  dist/cli.js
  dist/index.js
  dist/index.d.ts
  src/vendor/skill-bundle/SKILL.md
)
for path in "${required[@]}"; do
  if ! grep -qxF "$path" <<< "$list"; then
    echo "check-npm-pack: missing required: $path" >&2
    fail=1
  fi
done

if [[ "$fail" -ne 0 ]]; then
  exit 1
fi
echo "check-npm-pack OK ($(wc -l <<< "$list") files)"
