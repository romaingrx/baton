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

# Reports a message that hc typed, but that the session did not start on.
# Prints the last lines of its screen, then ends the script.
not_taken() {
  local screen
  # Keep only the lines with a letter or a digit.
  screen=$(hc read "$address" 2>/dev/null | grep '[[:alnum:]]' | tail -n 15) || true
  {
    echo "tell: hc typed the message to $address, but the session did not start on it. Something on its screen took the keys, for example a dialog. Send the message again only after the person closed it. The screen now:"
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
# hc does not see each dialog of Claude. It types there, and the dialog takes
# the keys. hc then prints `"started":false`: the session did not start on the
# message in a few seconds. Output of hc without that word is not a failure.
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
