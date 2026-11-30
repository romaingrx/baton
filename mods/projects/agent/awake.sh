#!/usr/bin/env bash
# Keeps a Mac awake while a session is at work: a Mac that goes to sleep stops
# the turn of each session on it.
# - Claude Code holds the Mac awake itself, with a `caffeinate` that it
#   replaces every four minutes. For the second between two of them nothing
#   holds the Mac: one that the person left for longer than its sleep time
#   starts its sleep then.
# - This script holds the Mac with one `caffeinate` for as long as the session
#   has the status `working`, and with none while it rests: a session that
#   waits for days keeps no Mac awake.
# - It reads the status from the lines of `hc events`. hc writes one every 15
#   seconds when nothing changes: the script starts no program for it.
# - A lid that closes sends the Mac to sleep all the same.
# launch.sh alone runs it: awake.sh <address> <process of Claude>
set -euo pipefail

# Only macOS has this `caffeinate`: another system has nothing to keep awake.
[[ $(uname) == Darwin ]] || exit 0

readonly address=$1 claude=$2
# How long the script waits before it asks hc again, after hc ended its lines.
readonly again_seconds=15

# The folder of the pipe, the `hc events` that writes to it, and the
# `caffeinate` that holds the Mac now: each is empty when there is none.
folder=
changes=
holder=

# Ends a program that this script started, and waits for its end: without the
# wait, that end would be news that bash prints later.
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
# A terminal that closes ends this script with a signal: it leaves all the same.
trap exit HUP TERM

alive() {
  kill -0 "$claude" 2>/dev/null
}

# Reads the lines of hc until they end, or until Claude ended. hc gives the
# terminal as it is now, then one line for each change of it.
follow() {
  local change state
  while read -r change; do
    # A line after the end of Claude is about the shell that took its place.
    alive || return 0
    [[ $change != *'"method":"heartbeat"'* ]] || continue
    # The status is in the first line, and in each change of the status. A
    # line without one, or one that jq cannot read, gives no word.
    state=$(jq -rR 'fromjson? | objects | .terminals[]?.status?.state?, (.params | select(.type? == "status") | .data?.status?.state?)' <<<"$change") || continue
    case $state in
      "") ;;
      working)
        # `-w` ends the `caffeinate` with Claude, also when this script is gone.
        [[ -n $holder ]] || {
          caffeinate -i -w "$claude" &
          holder=$!
        }
        ;;
      *) release ;;
    esac
  done
}

# The lines come through a pipe with a name: the `hc events` that writes them
# has a number then, and this script can end it.
folder=$(mktemp -d "${TMPDIR:-/tmp}/baton-awake.XXXXXX")
readonly pipe=$folder/changes
mkfifo "$pipe"

while alive; do
  hc events --terminal "$address" --json >"$pipe" 2>/dev/null &
  changes=$!
  follow <"$pipe"
  # Without the lines of hc, nothing says that the session is still at work.
  release
  hang_up
  # hc ends its lines when its core starts again, as after an update: the
  # programs of its terminals run on, and the new core has their status.
  ! alive || sleep "$again_seconds"
done
