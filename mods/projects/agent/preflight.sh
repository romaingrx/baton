#!/usr/bin/env bash
# What must hold on this machine before a session starts here. start.sh runs
# it where the session will run, in the person's login shell, as it runs
# Claude. A failure says why on stderr.
# start.sh alone runs it: preflight.sh <orchestrator|thread> <project> <asks|auto> [<session>]
#   <session>  the id of the conversation that a resumed thread goes on with.
set -euo pipefail

# What the session is. A settings file that sets the same names, or that
# changes the arguments of the script that reads it, cannot give it another
# role, another way to ask or another conversation.
readonly role=$1 project=$2 permission=$3 session=${4:-}

kit=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source-path=SCRIPTDIR source=settings.sh
. "$kit/settings.sh"

# The functions of this script have a name that starts with `baton_`: a
# settings file shares its names with this script, and its checks have names
# of their own.
baton_refuse() {
  echo "$1" >&2
  exit 1
}

# The first version number in what a program prints for `--version`, such as
# the 0.1.22 of "hc 0.1.22". Nothing to read is a reason of its own: it must
# not look like an old version. A warning on stderr is not read: a number in
# it is no version. `command` runs the program, not a function of that name
# in a settings file.
baton_version_of() {
  local printed number='[0-9]+(\.[0-9]+)+'
  printed=$(command "$1" --version 2>/dev/null) ||
    baton_refuse "cannot read the version of $1: \`$1 --version\` failed: $printed"
  [[ $printed =~ $number ]] || baton_refuse "cannot read the version of $1: \`$1 --version\` gave: $printed"
  echo "${BASH_REMATCH[0]}"
}

# What a session needs on this machine. In a function, so that its names are
# not those of a check in a settings file.
baton_ready() {
  local program help flag has_hc needs_hc=0.1.21

  # A program, not a function of a settings file: launch.sh runs `claude` itself.
  # Without Claude, the session's terminal would only say "command not found".
  # A thread opens and reads its pull requests with gh.
  for program in claude gh hc; do
    type -P "$program" >/dev/null || baton_refuse "$program is not on the PATH of your login shell"
  done

  # The flags that start.sh and launch.sh give Claude Code. An older one would
  # end in the session's terminal with "unknown option". After each flag comes
  # a blank, so that `--append-system-prompt-file` alone does not count.
  help=$(command claude --help 2>&1) ||
    baton_refuse "cannot read the flags of Claude Code: \`claude --help\` failed: $help"
  for flag in --append-system-prompt --worktree --permission-mode --session-id --resume; do
    [[ $help == *"$flag"[[:space:]]* ]] || baton_refuse "this Claude Code has no $flag: update it"
  done
  [[ $permission == asks || $help == *'"auto"'* ]] ||
    baton_refuse "this Claude Code has no permission mode \"auto\", which an unattended session needs: update it"

  # The oldest hc that Baton is tested with. `sort -V` puts the older version first.
  has_hc=$(baton_version_of hc)
  [[ $(printf '%s\n' "$needs_hc" "$has_hc" | sort -V | head -n 1) == "$needs_hc" ]] ||
    baton_refuse "hc $has_hc is older than $needs_hc, the oldest that Baton is tested with: update Herdr"
}
baton_ready

# A thread that is resumed goes on with a conversation, which Claude Code
# keeps on the machine of the session, as a file with the name of its id.
# Without it Claude would end at once, in a terminal that nobody looks at.
baton_conversation() {
  local id='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' kept=${CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects
  [[ $session =~ $id ]] || baton_refuse "this is not the id of a conversation: $session"
  compgen -G "$kept/*/$session.jsonl" >/dev/null ||
    baton_refuse "Claude Code has no conversation $session under $kept: the thread cannot be resumed"
}
[[ -z $session ]] || baton_conversation

# An unattended session acts without a question to the person. The person
# allows it on a machine, not the session that starts another one: so the
# reason does not say how, and any word but `asks` counts as unattended.
[[ $permission == asks || $allow_auto == true ]] ||
  baton_refuse "an unattended session (--auto) is not allowed on this machine. Only the person can allow it: ask them"

# `${a[@]+"${a[@]}"}` gives an empty list as nothing, also in the bash 3.2 that macOS ships.
ran=" "
for check in ${prestart[@]+"${prestart[@]}"}; do
  # The settings files share their function names: a second file that defines
  # a check of the same name replaces the first, which then never runs.
  [[ $ran != *" $check "* ]] ||
    baton_refuse "two settings files add the check $check: give each check a name of its own"
  ran+="$check "
  # A check gets what the session is, so that it can count or refuse by it.
  "$check" "$role" "$project"
done
