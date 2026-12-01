#!/usr/bin/env bash
# The threads of a project, with what each one last reported. The orchestrator
# reads this when it starts and each time it wakes: the labels and the report
# files hold the state, not its context. A thread that is put away (resolved,
# with nothing left to handle) is not listed, and not read, unless it is asked
# for.
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
usage: threads.sh <project> [--all]
  --all  list the threads that are put away too: resolved, with no report left to handle.
EOF
  exit 2
}

[[ $# -eq 1 || ($# -eq 2 && $2 == --all) ]] || usage
project=$1
all=${2:-}
# How long Claude may take to come up in a new terminal, as in start.sh.
starting_seconds=60

# What hc lists of the project's threads, or of those that carry some labels
# more. A thread whose session ended has a finished terminal, which hc lists
# only with `--all`.
threads() {
  hc ls --all --json --label "project=$project" --label role=thread "$@"
}
addresses() {
  jq -r '.terminals[].address'
}
# True when a list of addresses, one on each line, has the address.
has() {
  [[ $'\n'$1$'\n' == *$'\n'$2$'\n'* ]]
}

listed=$(threads)
# A finished terminal that was killed and is not resolved is one that the
# person closed, with its tab: that thread is gone, as it was before a
# finished terminal counted. `resolve.sh` sets the label before it kills, so
# the resolved threads are listed after the killed ones: one that is resolved
# in between is then in both lists.
killed=$(jq -r '.terminals[] | select(.state != "live" and .reason == "killed") | .address' <<<"$listed")
resolved=$(threads --label resolved=true | addresses)
put_away=$(threads --label resolved=true --label handled=true | addresses)

addresses <<<"$listed" | while read -r address; do
  if has "$killed" "$address" && ! has "$resolved" "$address"; then continue; fi
  if [[ -z $all ]] && has "$put_away" "$address"; then continue; fi
  # A terminal can go between the list and this read, as one does that is
  # resumed. The orchestrator is told, since the list is then one short.
  got=$(hc get "$address" --json 2>/dev/null) || {
    echo "threads: cannot read $address: it is gone, or the core did not answer" >&2
    continue
  }
  # A session ended when its terminal is finished, and when a shell is all
  # that runs there: `start.sh resume` brings both back.
  jq -r --argjson starting "$starting_seconds" '
    [ .address,
      (.labels.title // .name),
      "now: " + (if .state != "live" then "ended"
        elif (.status | type) == "object" and .status.state then .status.state
        elif (.status | type) == "string" then .status
        elif now - .created_ms / 1000 > $starting then "ended"
        else "starting" end),
      "reported: " + (.labels.state // "nothing"),
      (if .labels.report then "report: " + .labels.report else "no report" end),
      (if .labels.pulls then "pulls: " + .labels.pulls else "no pull request" end),
      (if .labels.handled == "true" then "handled" else "not handled" end),
      (if .labels.resolved == "true" then "resolved" else "open" end)
    ] | join(" | ")' <<<"$got"
done

if [[ -z $all && -n $put_away ]]; then
  echo "$(wc -l <<<"$put_away" | tr -d ' ') resolved, not listed: \`threads.sh $project --all\` lists them, and \`start.sh resume <address>\` brings one back."
fi
