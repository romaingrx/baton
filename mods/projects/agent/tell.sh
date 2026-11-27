#!/usr/bin/env bash
# Writes a message to a session of a project, as `hc send` does, but only into
# a terminal where Claude runs. After a restart of the machine, or when Claude
# ended, a kept terminal is a shell: a message typed there would run as
# commands. The orchestrator and the mod both write through this script.
set -euo pipefail

[[ $# -eq 2 ]] || {
  echo "usage: tell.sh <address> <text>" >&2
  exit 2
}
address=$1
text=$2

agent=$(hc ls --json | jq -r --arg address "$address" '.terminals[] | select(.address == $address) | .agent // empty')
[[ $agent == claude-code ]] || {
  echo "tell: no Claude runs in $address: its session ended, so the message is not sent" >&2
  exit 1
}
hc send "$address" "$text" >/dev/null
