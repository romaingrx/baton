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
[[ -n $text ]] || {
  echo "tell: the message is empty: nothing is sent" >&2
  exit 1
}

# Says that a session did not start on a message that hc typed, with what its
# screen shows, and ends the script.
not_taken() {
  local screen
  # A line of the screen with no letter and no digit is a rule or a blank.
  screen=$(hc read "$address" 2>/dev/null | grep '[[:alnum:]]' | tail -n 15) || true
  {
    echo "tell: the message to $address is typed, but the session did not start on it: something on its screen took the keys, such as a dialog. Send it again only after the person closed that. The screen now:"
    printf '%s\n' "${screen:-(hc cannot read the screen)}"
  } >&2
  exit 1
}

# hc holds a message while the person types in that terminal, for up to a
# minute, and Claude can end in that time.
# - For a session that is idle or at work, hc gets that status as a condition
#   (`--if`): it then types only while the terminal still has it, and a shell
#   has none. The status can change between the look and the send, from idle to
#   working: hc then ends with code 10 and types nothing, and one more look and
#   one more send follow.
# - hc takes no other status as a condition. A session that finished its turn
#   (done) or that stopped on an error gets the message after the look alone:
#   that minute stays open for it.
# hc does not see each dialog of Claude: where it sees none, it types, and the
# dialog takes the keys. So hc waits a few seconds for the session to start on
# the message, and prints `"started":false` when it did not. A line of hc that
# is no JSON says nothing, and so does an hc that prints no such word.
mismatch=10
for attempt in first last; do
  # What `hc ls` says about the terminal: its program, a tab, and its status.
  listed=$(hc ls --json)
  IFS=$'\t' read -r agent status < <(
    jq -r --arg address "$address" \
      '.terminals[] | select(.address == $address) | "\(.agent // "")\t\(.status // "")"' <<<"$listed"
  ) || true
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
  code=0
  said=$(hc send ${condition[@]+"${condition[@]}"} -- "$address" "$text" 2>&1) || code=$?
  if [[ $code -eq 0 ]]; then
    if jq -eR 'fromjson? | objects | select(.started == false)' <<<"$said" >/dev/null; then not_taken; fi
    exit 0
  fi
  # Only a status that changed is a reason for one more send: after another
  # failure the message can be typed already.
  [[ $code -eq $mismatch && $attempt == first ]] || break
done
echo "tell: the message to $address is not sent: $said" >&2
exit 1
