#!/usr/bin/env bash
# What must hold on this machine before a session starts here. start.sh runs
# it where the session will run, in the person's login shell, as it runs
# Claude. A failure says why on stderr.
set -euo pipefail

kit=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source-path=SCRIPTDIR source=settings.sh
. "$kit/settings.sh"

# Without Claude there, the terminal of the session would only say "command not found".
command -v claude >/dev/null || {
  echo "claude is not on the PATH of your login shell" >&2
  exit 1
}

# `${a[@]+"${a[@]}"}` gives an empty list as nothing, also in the bash 3.2 that macOS ships.
for check in ${prestart[@]+"${prestart[@]}"}; do
  "$check"
done
