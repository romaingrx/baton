#!/usr/bin/env bash
# Keeps a Mac awake while a session works. A Mac that sleeps stops the turn of
# each session on it.
# - Claude Code replaces its own `caffeinate` every four minutes. For about a
#   second, nothing keeps the Mac awake. A Mac on battery can start its sleep
#   in that second.
# - This script holds one `caffeinate` while the status of the session is
#   `working`. It holds none while the session rests.
# - It reads the status from `hc events`.
# - A closed lid sends the Mac to sleep all the same.
# Only launch.sh runs it: awake.sh <address> <process of Claude>
set -euo pipefail

# Only macOS has this `caffeinate`.
[[ $(uname) == Darwin ]] || exit 0

readonly address=$1 claude=$2
# The wait before a new `hc events`, after hc ended the last one.
readonly again_seconds=15

# The folder of the pipe, the `hc events` that writes to it, and the
# `caffeinate` that holds the Mac. Each is empty when there is none.
folder=
changes=
holder=

# Ends a program of this script and waits for it. Without the wait, bash
# prints a line about its end later.
end() {
  kill "$1" 2>/dev/null || true
  wait "$1" 2>/dev/null || true
}
release() {
  [[ -z $holder ]] || end "$holder"
  holder=
}
hang_up() {
  [[ -z $changes ]] || end "$changes"
  changes=
}
leave() {
  release
  hang_up
  [[ -z $folder ]] || rm -rf -- "$folder"
}
trap leave EXIT
# A terminal that closes sends a signal. The script then leaves as usual.
trap exit HUP TERM

alive() {
  kill -0 "$claude" 2>/dev/null
}

# Reads the lines of hc until they end, or until Claude ended. The first line
# is the terminal as it is now. Each other line is one change.
follow() {
  local change state
  while read -r change; do
    # After Claude ended, a line is about the shell that replaced it.
    alive || return 0
    # hc writes a heartbeat every 15 seconds. No program starts for it.
    [[ $change != *'"method":"heartbeat"'* ]] || continue
    # Only the first line and a change of status have a status.
    state=$(jq -rR 'fromjson? | objects | .terminals[]?.status?.state?, (.params | select(.type? == "status") | .data?.status?.state?)' <<<"$change") || continue
    case $state in
      "") ;;
      working)
        # `-w` ends the `caffeinate` with Claude, also if this script is gone.
        [[ -n $holder ]] || {
          caffeinate -i -w "$claude" &
          holder=$!
        }
        ;;
      *) release ;;
    esac
  done
}

# A pipe with a name: the script then knows the process of `hc events`, and
# can end it.
folder=$(mktemp -d "${TMPDIR:-/tmp}/baton-awake.XXXXXX")
readonly pipe=$folder/changes
mkfifo "$pipe"

while alive; do
  hc events --terminal "$address" --json >"$pipe" 2>/dev/null &
  changes=$!
  follow <"$pipe"
  # Without the lines of hc, the status is unknown: hold nothing.
  release
  hang_up
  # hc ends its lines when its core restarts, for example after an update.
  # The sessions continue, so the script asks hc again.
  ! alive || sleep "$again_seconds"
done
