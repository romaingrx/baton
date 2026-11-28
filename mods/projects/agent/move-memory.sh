#!/usr/bin/env bash
# Gives the memory of a project another name on one machine, for the mod's
# rename. The kit goes to the machine first: it can hold an older kit, or
# none, and the kit alone knows where the memory is.
set -euo pipefail

[[ $# -ge 2 && $# -le 3 ]] || {
  echo "usage: move-memory.sh <from> <to> [<machine>]" >&2
  exit 2
}
from=$1
to=$2
machine=${3:-}
kit=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)

installed=$("$kit/put.sh" ${machine:+"$machine"})
# shellcheck disable=SC2016
hc exec ${machine:+--on "$machine"} -- sh -c '"$HOME/$1/memory.sh" move "$2" "$3"' sh "$installed" "$from" "$to"
