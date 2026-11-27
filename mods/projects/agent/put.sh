#!/usr/bin/env bash
# Puts this kit on a machine, in a folder under its home. The sessions there,
# and the mod, run the kit's scripts from that copy.
set -euo pipefail

[[ $# -ge 1 && $# -le 2 ]] || {
  echo "usage: put.sh <folder-under-home> [<machine>]" >&2
  exit 2
}
installed=$1
machine=${2:-}
kit=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)

# shellcheck disable=SC2016
COPYFILE_DISABLE=1 tar --no-xattrs -C "$kit" -cf - . |
  hc exec ${machine:+--on "$machine"} --stdin -- sh -c 'mkdir -p "$HOME/$1" && tar -C "$HOME/$1" -xf -' sh "$installed"
