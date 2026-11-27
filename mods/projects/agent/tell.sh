#!/usr/bin/env bash
# Writes a message to a session of a project, as `hc send` does, but only into
# a terminal where Claude runs. After a restart of the machine, or when Claude
# ended, a kept terminal is a shell: a message typed there would run as
# commands. The orchestrator, a thread's report and the mod all write through
# this script.
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
usage: tell.sh <address> [<text>]
  <address>  the terminal of the session, as `hc ls` gives it: t7, or machine/t7.
  <text>     the message. Without it, the message is what is piped in: a text
             with a `$` or a backtick then reaches the session as it is.
EOF
  exit 2
}

[[ $# -eq 1 || $# -eq 2 ]] || usage
address=$1
if [[ $# -eq 2 ]]; then
  text=$2
else
  text=$(cat)
fi

# What `hc ls` says about the terminal: its program, a tab, and its status.
terminal() {
  hc ls --json | jq -r --arg address "$address" '
    .terminals[] | select(.address == $address) | "\(.agent // "")\t\(.status // "")"'
}

# hc holds a message while the person types in that terminal, for up to a
# minute. Claude can end in that time. So hc gets the status that the terminal
# had when Claude was seen there, and types only while it is still that one: a
# shell has none. The status can also change between the look and the send,
# from idle to working: then one more look and one more send.
for attempt in first last; do
  IFS=$'\t' read -r agent status < <(terminal) || true
  [[ ${agent:-} == claude-code ]] || {
    echo "tell: no Claude runs at the address $address: it ended, it is still starting, or this is no address that \`hc ls\` gives. The message is not sent" >&2
    exit 1
  }
  condition=()
  if [[ $status == idle || $status == working ]]; then
    condition=(--if "$status")
  fi
  # `--` ends the options: a message can start with a dash.
  # `${a[@]+"${a[@]}"}` gives an empty list as nothing, also in the bash 3.2 that macOS ships.
  if refusal=$(hc send ${condition[@]+"${condition[@]}"} -- "$address" "$text" 2>&1 >/dev/null); then
    exit 0
  fi
  [[ $attempt == first ]] || break
done
echo "tell: the message to $address is not sent: $refusal" >&2
exit 1
