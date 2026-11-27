#!/usr/bin/env bash
# The type check reads the type files of Herdr. The app writes them into its
# own folder and replaces them on an update, so they are linked, not copied.
set -euo pipefail

[[ $# -le 1 ]] || {
  echo "usage: link-types.sh [<herdr-app-folder>]" >&2
  exit 2
}

app=${1:-$HOME/.config/herdr-app}
types=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)/types

mkdir -p "$types"
for file in herdr.d.ts gpui-kit.d.ts; do
  [[ -f $app/$file ]] || {
    echo "types: $app/$file is missing. The type check needs the Herdr app on this machine." >&2
    exit 1
  }
  ln -sf "$app/$file" "$types/$file"
done
