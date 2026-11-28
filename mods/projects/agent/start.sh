#!/usr/bin/env bash
# Start a session of a project in a Herdr terminal: its orchestrator, or a
# thread for one task. A project lives on one machine. The session gets the
# instructions of its role as an appended system prompt, and the labels that
# the sidebar groups by.
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
usage: start.sh orchestrator <project> [--cwd <dir>] [--on <machine>] [--auto]
       start.sh thread <project> <task> <task-file> [--title <text>] [--cwd <dir>] [--auto]
  <project>       lowercase letters, digits and hyphens, 16 characters at most.
  <task>          the same characters. <project>-<task> takes 32 characters at most.
  --cwd <dir>     where the session starts (default: this folder). A thread in a git repository gets its own worktree.
  --on <machine>  start the orchestrator on another machine this core knows (hc machine ls). <dir> is then a path there.
  --title <text>  a thread's name in the thread list (default: its task name).
  --auto          start it with --permission-mode auto. Only when the user asked for an unattended session,
                  and only on a machine whose settings allow it (allow_auto).

An orchestrator whose Claude ended is started again in place. Its threads start
on its own machine: run `start.sh thread` there.
EOF
  exit 2
}

fail() {
  echo "start: $1" >&2
  exit 1
}

kit=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# How long Claude may take to come up in a new terminal.
starting_seconds=60
slug='^[a-z0-9][a-z0-9-]*$'

role=${1:-}
project=${2:-}
task=
task_file=
case $role in
  orchestrator)
    [[ $# -ge 2 ]] || usage
    shift 2
    ;;
  thread)
    [[ $# -ge 4 ]] || usage
    task=$3
    task_file=$4
    shift 4
    [[ $task =~ $slug ]] || fail "a task takes lowercase letters, digits and hyphens: $task"
    [[ -s $task_file ]] || fail "the task file is missing or empty: $task_file"
    ;;
  *) usage ;;
esac
[[ $project =~ $slug && ${#project} -le 16 ]] || fail "a project takes lowercase letters, digits and hyphens, 16 at most: $project"

cwd=$PWD
machine=
title=$task
# How the session asks before it acts: `asks`, or `auto` for an unattended one.
permission=asks
claude_args=()
while [[ $# -gt 0 ]]; do
  case $1 in
    --cwd) cwd=${2:?--cwd needs a folder}; shift 2 ;;
    --on) machine=${2:?--on needs a machine}; shift 2 ;;
    --title) title=${2:?--title needs a text}; shift 2 ;;
    --auto) claude_args+=(--permission-mode auto); permission=auto; shift ;;
    *) usage ;;
  esac
done
[[ $role == orchestrator || -z $machine ]] || fail "a thread starts on its orchestrator's machine: run this there, without --on"

# The name is the terminal's name, the worktree and the file of the first message.
name=$project${task:+-$task}
((${#name} <= 32)) || fail "$name is longer than the 32 characters a terminal name takes"

# Runs one program where the session runs, with what is piped in as its input.
there() {
  hc exec ${machine:+--on "$machine"} --cwd "$cwd" --stdin -- "$@"
}

there true </dev/null 2>/dev/null || fail "cannot use the folder $cwd${machine:+ on $machine}"

# The live terminals on the session's machine, as hc lists them, filtered by what comes after.
here() {
  hc ls --json "$@" | jq -c --arg machine "$machine" '
    .terminals[]
    | select(if $machine == "" then (.address | contains("/") | not) else (.address | startswith($machine + "/")) end)'
}

# The project's orchestrator is found by its labels, not by its name: a project can be renamed.
orchestrator=$(here --label "project=$project" --label role=orchestrator | jq -sc '.[0] // empty')
lead=$(jq -r '.address // empty' <<<"$orchestrator")

# The terminal of an orchestrator whose Claude ended: the new one takes its
# place. It ends only once the machine's checks passed, further down.
leftover=
if [[ $role == orchestrator && -n $lead ]]; then
  [[ $(jq -r '.agent' <<<"$orchestrator") != claude-code ]] || fail "the orchestrator of $project is running already as $lead"
  # A terminal without Claude is a leftover shell, unless it is so new that Claude is still starting.
  age=$(hc get "$lead" --json | jq --argjson now "$(date +%s)" '$now - (.created_ms / 1000 | floor)')
  ((age > starting_seconds)) || fail "the orchestrator of $project is starting as $lead: wait a moment"
  leftover=$lead
fi
if [[ $role == thread && -z $lead ]]; then
  fail "no orchestrator of $project runs here: start it first"
fi
# hc takes one live terminal of a name. Another one with this name is not ours to end.
taken=$(here | jq -r --arg name "$name" --arg leftover "$leftover" 'select(.name == $name and .address != $leftover) | .address')
[[ -z $taken ]] || fail "a terminal named $name runs already"

# Each machine keeps its copy of this folder under its home. A session finds
# the scripts and its role there, whatever machine started it.
installed=$("$kit/put.sh" ${machine:+"$machine"})
# The session gets its role file from the kit on its machine, which can be
# newer than this one: its version is the one the session carries.
# shellcheck disable=SC2016
kit_version=$(there sh -c 'cat "$HOME/$1/version"' sh "$installed" </dev/null 2>/dev/null) ||
  fail "the kit${machine:+ on $machine} has no version: it did not arrive whole"

# A script of the kit runs in the person's login shell on that machine, which
# has their PATH. The line the shell gets is one command of plain words, which
# sh, bash, zsh and fish read alike. Each `exec` keeps the script the program
# of its terminal, so Herdr shows the status of Claude.
# shellcheck disable=SC2016
login_shell='exec "${SHELL:-sh}" -lc "$1"'
in_kit() {
  echo "exec \"\$HOME/$installed/$1\""
}

# The machine's own checks, with the settings of the person there (settings.sh).
# They get what the session is: its role, its project, and how it asks.
said=$(there sh -c "$login_shell 2>&1" sh "$(in_kit preflight.sh) $role $project $permission" </dev/null) ||
  fail "${said:-the checks before a start failed}${machine:+ (on $machine)}"
# Checks that pass say nothing. What they said is then a fault in a settings
# file that did not stop them, such as a line that bash could not run.
[[ -z $said ]] || echo "start: the checks before the start said: $said" >&2

first_message() {
  if [[ $role == orchestrator ]]; then
    echo "You are the orchestrator of the project \`$project\`. Do the steps of \"When you start\" now."
    return
  fi
  cat -- "$task_file"
}
# shellcheck disable=SC2016
first_message | there sh -c 'mkdir -p "$HOME/.claude/briefs" && cat > "$HOME/.claude/briefs/$1.md"' sh "$name"

# The `kit` label says which kit the session started with: it keeps that role
# file for as long as it runs, and the mod marks one that is not its own.
run_args=(run --json --bg --keep --name "$name" --cwd "$cwd" --label "project=$project" --label "role=$role"
  --label "kit=$kit_version")
if [[ $role == thread ]]; then
  # A thread outlives a restart of its orchestrator. Its tab is in its orchestrator's space, so
  # Herdr's own rename and close work on it.
  run_args+=(--outlive-parent --label "task=$task" --label "title=$title")
  space=$(hc get "$lead" --json | jq -r '.labels["herdr.space"] // empty')
  if there git rev-parse --git-dir </dev/null >/dev/null 2>&1; then
    claude_args+=(--worktree "$name")
  fi
else
  # An orchestrator belongs to the person, not to the session that started it. Its tab is in a space of its own.
  run_args+=(--no-parent)
  space=sp$name
fi
if [[ -n $space ]]; then
  run_args+=(--label "herdr.space=$space" --label "herdr.tab=tb$name")
fi

# The terminal of the old orchestrator ends last, once nothing before the new
# one can fail any more: a start that stops must not leave the project with none.
if [[ -n $leftover ]]; then
  hc kill "$leftover" >/dev/null
  hc rm "$leftover" >/dev/null 2>&1 || true
fi

# `${a[*]-}` gives an empty array as nothing, also in the bash 3.2 that macOS ships.
hc "${run_args[@]}" ${machine:+--on "$machine"} -- sh -c "$login_shell" sh "$(in_kit launch.sh) $role $name ${claude_args[*]-}" |
  jq -r '"started \(.name) as terminal \(.address)"'
