#!/usr/bin/env bash
# Starts Claude as a session of a project, in the terminal that start.sh made
# for it. The session gets the instructions of its role as an appended system
# prompt, and the file that start.sh wrote as its first message.
set -euo pipefail

[[ $# -ge 2 ]] || {
  echo "usage: launch.sh <orchestrator|thread> <name> [claude arguments]" >&2
  exit 2
}

kit=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# The settings come first: a name the person's file sets cannot replace one of this script.
# shellcheck source-path=SCRIPTDIR source=settings.sh
. "$kit/settings.sh"

role=$1
name=$2
shift 2

instructions=$(<"$kit/$role.md")
# What the person added for this role on this machine comes last.
if [[ -r $settings/$role.md ]]; then
  instructions+=$'\n\n'$(<"$settings/$role.md")
fi
# The role files name the kit's folder as `<kit>`: a session reads the real path.
# The quotes keep an `&` of the path as it is, which bash 5.2 would replace.
instructions=${instructions//<kit>/"$kit"}

# `--` ends the options: a first message can start with a dash.
run_claude --append-system-prompt "$instructions" "$@" -- "$(<"$HOME/.claude/briefs/$name.md")"
