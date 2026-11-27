#!/usr/bin/env bash
# What must hold on this machine before a session starts here. start.sh runs
# it where the session will run. A failure says why on stderr.
set -euo pipefail

[[ $# -eq 0 ]] || {
  echo "usage: preflight.sh" >&2
  exit 2
}

kit=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source-path=SCRIPTDIR source=settings.sh
. "$kit/settings.sh"

# start.sh runs this in the person's login shell, as it runs Claude: without
# Claude there, the terminal of the session would only say "command not found".
command -v claude >/dev/null || {
  echo "claude is not on the PATH of your login shell" >&2
  exit 1
}

[[ $min_free_gib =~ ^[0-9]+$ ]] || {
  echo "min_free_gib takes a whole number: $min_free_gib" >&2
  exit 1
}
# `10#` reads a number with a zero in front, such as 08, as a decimal one.
if ((10#$min_free_gib > 0)) && command -v free >/dev/null; then
  free_gib=$(free -g | awk '/^Mem:/{print $7}')
  if [[ $free_gib =~ ^[0-9]+$ ]] && ((10#$free_gib < 10#$min_free_gib)); then
    echo "only $free_gib GiB of memory is free: close idle sessions first" >&2
    exit 1
  fi
fi

# `${a[@]+"${a[@]}"}` gives an empty list as nothing, also in the bash 3.2 that macOS ships.
for check in ${prestart[@]+"${prestart[@]}"}; do
  "$check"
done
