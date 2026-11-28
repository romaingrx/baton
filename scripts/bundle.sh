#!/usr/bin/env bash
# Builds the bundle of each mod. The mods share one source tree: the entry of
# the mod <name> is src/mods/<name>.ts, and Herdr loads mods/<name>/main.js.
set -euo pipefail
shopt -s nullglob

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
for entry in src/mods/*.ts; do
  name=${entry##*/}
  bun build "$entry" --outfile "mods/${name%.ts}/main.js" --format esm \
    --external gpui-kit --external gpui-base --external herdr
done
