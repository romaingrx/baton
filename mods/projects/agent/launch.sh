#!/usr/bin/env bash
# Starts Claude as a session of a project, in the terminal that start.sh made
# for it. The session gets the instructions of its role as an appended system
# prompt, and the file that start.sh wrote as its first message. A session
# that is resumed (`--resume <id>` in its arguments) gets no first message.
# start.sh alone runs it: launch.sh <orchestrator|thread> <name> [claude arguments]
set -euo pipefail

# What the session is, and where the kit is. A settings file that sets the
# same names, or that changes the arguments of the script that reads it,
# cannot give the session another role, name, argument or kit.
kit=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
role=$1
name=$2
shift 2
session_args=("$@")
readonly kit role name session_args

# shellcheck source-path=SCRIPTDIR source=settings.sh
. "$kit/settings.sh"

# preflight.sh refuses an unattended session where the machine does not allow
# one. A start that did not go through it gets the same answer here, for each
# argument that changes how Claude asks before it acts. The person's own
# arguments, in a settings file, are not looked at: they are the person's.
# `${a[@]+"${a[@]}"}` gives an empty list as nothing, also in the bash 3.2 that macOS ships.
resumed=false
for argument in ${session_args[@]+"${session_args[@]}"}; do
  if [[ $argument == --permission-mode* || $argument == --dangerously-skip-permissions ]]; then
    [[ $allow_auto == true ]] || {
      echo "an unattended session is not allowed on this machine. Only the person can allow it: ask them" >&2
      exit 1
    }
  fi
  # A session that goes on with its conversation gets no first message.
  [[ $argument != --resume ]] || resumed=true
done

# awake.sh keeps a Mac awake while the session works. Claude replaces this
# script further down, and keeps its process number. The subshell ends at
# once, so awake.sh is not a child of Claude.
("$kit/awake.sh" "$HC_TERMINAL_ID" $$ </dev/null >/dev/null 2>&1 &)

instructions=$(<"$kit/$role.md")
# What the person added for this role on this machine comes last, a file for
# each concern, in the order of their names.
for addition in "$settings/$role.d"/*.md; do
  # Without a file, the pattern itself is what the loop gets.
  [[ -e $addition ]] || continue
  instructions+=$'\n\n'$(<"$addition")
done
# The role files name the kit's folder as `<kit>`: a session reads the real path.
# The quotes keep an `&` of the path as it is, which bash 5.2 would replace.
instructions=${instructions//<kit>/"$kit"}

# `exec` keeps Claude the terminal's program, so that Herdr shows its status.
if [[ $resumed == true ]]; then
  exec claude ${claude_args[@]+"${claude_args[@]}"} --append-system-prompt "$instructions" \
    ${session_args[@]+"${session_args[@]}"}
fi

# On a line of its own, a first message that is missing stops the script. As
# an argument of `exec`, it would start Claude with no message.
brief=$(<"$HOME/.claude/briefs/$name.md")

# `--` ends the options: a first message can start with a dash.
exec claude ${claude_args[@]+"${claude_args[@]}"} --append-system-prompt "$instructions" \
  ${session_args[@]+"${session_args[@]}"} -- "$brief"
