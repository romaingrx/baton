#!/usr/bin/env bash
# What must hold on this machine before a session starts here. start.sh runs
# it where the session will run, in the person's login shell, as it runs
# Claude. A failure says why on stderr.
# start.sh alone runs it: preflight.sh <orchestrator|thread> <project> <asks|auto>
set -euo pipefail

# What the session is. A settings file that sets the same names, or that
# changes the arguments of the script that reads it, cannot give it another
# role or another way to ask.
readonly role=$1 project=$2 permission=$3

kit=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source-path=SCRIPTDIR source=settings.sh
. "$kit/settings.sh"

# Without Claude there, the terminal of the session would only say "command not found".
command -v claude >/dev/null || {
  echo "claude is not on the PATH of your login shell" >&2
  exit 1
}

# An unattended session acts without a question to the person. The person
# allows it on a machine, not the session that starts another one: so the
# reason does not say how, and any word but `asks` counts as unattended.
[[ $permission == asks || $allow_auto == true ]] || {
  echo "an unattended session (--auto) is not allowed on this machine. Only the person can allow it: ask them" >&2
  exit 1
}

# `${a[@]+"${a[@]}"}` gives an empty list as nothing, also in the bash 3.2 that macOS ships.
ran=" "
for check in ${prestart[@]+"${prestart[@]}"}; do
  # The settings files share their function names: a second file that defines
  # a check of the same name replaces the first, which then never runs.
  [[ $ran != *" $check "* ]] || {
    echo "two settings files add the check $check: give each check a name of its own" >&2
    exit 1
  }
  ran+="$check "
  # A check gets what the session is, so that it can count or refuse by it.
  "$check" "$role" "$project"
done
