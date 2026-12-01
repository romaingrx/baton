#!/usr/bin/env bash
# Resolves a thread: puts it away, and ends its session, so that it costs
# nothing that runs. Its terminal stays as a finished one, with its labels and
# the id of its conversation: `start.sh resume` brings the thread back. The
# orchestrator and the mod both resolve a thread through this script.
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
usage: resolve.sh <address>
  <address>  the terminal of the thread, as `threads.sh` gives it: t7, or machine/t7.
EOF
  exit 2
}

fail() {
  echo "resolve: $1" >&2
  exit 1
}

[[ $# -eq 1 ]] || usage
# The id of a conversation, as Claude Code takes it: a UUID in lowercase.
uuid='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
# How long Claude may take to come up in a new terminal, as in start.sh.
starting_seconds=60

thread=$(hc get "$1" --json 2>/dev/null) || fail "no terminal has the address $1"
[[ $(jq -r '.labels.role // empty' <<<"$thread") == thread ]] || fail "$1 is not the terminal of a thread"
address=$(jq -r '.address' <<<"$thread")

# The labels that put the thread away. A thread that reported nothing has
# nothing for the orchestrator to handle: `threads.sh` lists a resolved thread
# until its report is handled.
marks=(resolved=true)
[[ -n $(jq -r '.labels.report // empty' <<<"$thread") ]] || marks+=(handled=true)

if [[ $(jq -r '.state' <<<"$thread") != live ]]; then
  hc label "$address" "${marks[@]}" >/dev/null
  echo "resolved. Its session had ended already."
  exit 0
fi

# hc gives the status of a terminal where Claude runs, with its name.
claude_runs=$(jq -r '(.status | type) == "object" and .status.app == "claude-code"' <<<"$thread")

# A thread that still starts has no conversation yet: ended now, it could
# never be resumed.
age=$(jq --argjson now "$(date +%s)" '$now - ((.created_ms // 0) / 1000 | floor)' <<<"$thread")
[[ $claude_runs == true ]] || ((age > starting_seconds)) || fail "the thread is starting as $address: wait a moment"

# The id of the conversation that runs there now, as Claude Code records it
# for its process. After a `/clear` it is another one than at the start, and a
# thread of an older kit got none at its start. Nothing, when there is no such
# record: the id from the start then stays.
running_session() {
  local pid machine=
  pid=$(jq -r '.foreground.pid // empty' <<<"$thread")
  [[ $pid =~ ^[0-9]+$ ]] || return 0
  # The address says where the thread runs: `vps/t7` is on `vps`.
  [[ $address != */* ]] || machine=${address%%/*}
  # shellcheck disable=SC2016
  hc exec ${machine:+--on "$machine"} -- sh -c 'cat "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/sessions/$1.json"' sh "$pid" 2>/dev/null |
    jq -r '.sessionId // empty' 2>/dev/null || true
}
# Only the record of a Claude that runs counts. A shell that took its place
# can have the process number of another Claude, which ended without removing
# its record.
session=
[[ $claude_runs != true ]] || session=$(running_session)
[[ $session =~ $uuid ]] || session=$(jq -r '.labels.session // empty' <<<"$thread")

# Without the id, an end would be for good: the thread could not go on later.
# The thread is put away all the same, and the failure says that it still runs.
if [[ ! $session =~ $uuid ]]; then
  hc label "$address" "${marks[@]}" >/dev/null
  fail "the thread is marked as resolved, but its session runs on: its terminal holds no id of its conversation, so the thread could not be resumed. Only \`hc kill $address\` ends it, for good: that is for the person to decide"
fi

hc label "$address" "${marks[@]}" "session=$session" >/dev/null
hc kill "$address" >/dev/null
# A report of the thread in its last moment takes the `resolved` label away
# (report.sh). Without it, the finished terminal would read as a thread that
# the person closed.
hc label "$address" resolved=true >/dev/null
echo "resolved, and its session ended. \`start.sh resume $address\` brings it back."
