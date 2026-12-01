#!/usr/bin/env bash
# Start a session of a project in a Herdr terminal: its orchestrator, a thread
# for one task, or a thread whose session ended, with its conversation. A
# project lives on one machine. The session gets the instructions of its role
# as an appended system prompt, and the labels that the sidebar groups by.
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
usage: start.sh orchestrator <project> [--cwd <dir>] [--on <machine>] [--auto]
       start.sh thread <project> <task> <task-file> [--title <text>] [--cwd <dir>] [--auto]
       start.sh resume <address> [--auto]
  <project>       lowercase letters, digits and hyphens, 16 characters at most.
  <task>          the same characters. <project>-<task> takes 32 characters at most.
  <address>       the terminal of a thread whose session ended, as `threads.sh --all` gives it.
  --cwd <dir>     where the session starts (default: this folder). A thread in a git repository gets its own worktree.
  --on <machine>  start the orchestrator on another machine this core knows (hc machine ls). <dir> is then a path there.
  --title <text>  a thread's name in the thread list (default: its task name).
  --auto          start it with --permission-mode auto. Only when the user asked for an unattended session,
                  and only on a machine whose settings allow it (allow_auto).

An orchestrator whose Claude ended is started again in place. Its threads start
on its own machine: run `start.sh thread` there.
A thread that is resumed goes on with its conversation, in its folder and on
its machine. Its new terminal takes the place of the one that ended, and the
thread is open again.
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
# The id of a conversation, as Claude Code takes it: a UUID in lowercase.
uuid='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'

role=${1:-}
project=${2:-}
task=
task_file=
# The terminal of the thread to resume.
former=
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
  resume)
    [[ $# -ge 2 ]] || usage
    role=thread
    former=$2
    shift 2
    ;;
  *) usage ;;
esac

cwd=$PWD
machine=
title=$task
# How the session asks before it acts: `asks`, or `auto` for an unattended one.
permission=asks
claude_args=()
while [[ $# -gt 0 ]]; do
  # A thread that is resumed keeps its folder, its machine and its title.
  [[ -z $former || $1 == --auto ]] || usage
  case $1 in
    --cwd) cwd=${2:?--cwd needs a folder}; shift 2 ;;
    --on) machine=${2:?--on needs a machine}; shift 2 ;;
    --title) title=${2:?--title needs a text}; shift 2 ;;
    --auto) claude_args+=(--permission-mode auto); permission=auto; shift ;;
    *) usage ;;
  esac
done
[[ $role == orchestrator || -z $machine ]] || fail "a thread starts on its orchestrator's machine: run this there, without --on"

# A thread that is resumed is what its terminal still holds after its session
# ended: its name, its folder, its labels and the id of its conversation.
session=
ended=
if [[ -n $former ]]; then
  ended=$(hc get "$former" --json 2>/dev/null) || fail "no terminal has the address $former"
  [[ $(jq -r '.labels.role // empty' <<<"$ended") == thread ]] || fail "$former is not the terminal of a thread"
  former=$(jq -r '.address' <<<"$ended")
  # The address says where the thread runs: `vps/t7` is on `vps`.
  [[ $former != */* ]] || machine=${former%%/*}
  project=$(jq -r '.labels.project // empty' <<<"$ended")
  name=$(jq -r '.name // empty' <<<"$ended")
  # A terminal of an older kit has no `folder` label. While it is finished, its folder is still the one it started in.
  cwd=$(jq -r '.labels.folder // .cwd // empty' <<<"$ended")
  title=$(jq -r '.labels.title // .name // empty' <<<"$ended")
  session=$(jq -r '.labels.session // empty' <<<"$ended")
  [[ $name =~ $slug ]] || fail "the terminal $former does not have the name of a thread"
  [[ $session =~ $uuid ]] ||
    fail "the terminal $former does not hold the id of a conversation, in its \`session\` label: the thread cannot be resumed"
else
  # The name is the terminal's name, the worktree and the file of the first message.
  name=$project${task:+-$task}
fi
[[ $project =~ $slug && ${#project} -le 16 ]] || fail "a project takes lowercase letters, digits and hyphens, 16 at most: $project"
((${#name} <= 32)) || fail "$name is longer than the 32 characters a terminal name takes"

# Runs one program where the session runs, with what is piped in as its input.
there() {
  hc exec ${machine:+--on "$machine"} --cwd "$cwd" --stdin -- "$@"
}

# The folder as the machine names it, with no link and no `.` in it: a thread
# is resumed there later, from another folder.
folder=$(there pwd -P </dev/null 2>/dev/null) || fail "cannot use the folder $cwd${machine:+ on $machine}"

# The terminals on the session's machine, as hc lists them, filtered by what
# comes after: the live ones, and with `--all` the finished ones too.
here() {
  hc ls --json "$@" | jq -c --arg machine "$machine" '
    .terminals[]
    | select(if $machine == "" then (.address | contains("/") | not) else (.address | startswith($machine + "/")) end)'
}

# Stops unless the Claude of a live terminal ended. Such a terminal is a
# leftover shell, unless it is so new that Claude is still starting.
# ended_shell <the terminal, as hc lists it> <what it is>
ended_shell() {
  local address age
  address=$(jq -r '.address' <<<"$1")
  [[ $(jq -r '.agent' <<<"$1") != claude-code ]] || fail "$2 is running already as $address"
  age=$(hc get "$address" --json | jq --argjson now "$(date +%s)" '$now - (.created_ms / 1000 | floor)')
  ((age > starting_seconds)) || fail "$2 is starting as $address: wait a moment"
}

# The project's orchestrator is found by its labels, not by its name: a project can be renamed.
orchestrator=$(here --label "project=$project" --label role=orchestrator | jq -sc '.[0] // empty')
lead=$(jq -r '.address // empty' <<<"$orchestrator")

# The terminal that the new one takes the place of: that of an orchestrator
# whose Claude ended, or that of the thread to resume. It is a `leftover`
# while a shell runs there, which ends only once the machine's checks passed,
# further down.
replaced=
leftover=
if [[ $role == orchestrator && -n $lead ]]; then
  ended_shell "$orchestrator" "the orchestrator of $project"
  replaced=$lead
  leftover=$lead
fi
if [[ $role == thread && -z $lead ]]; then
  fail "no orchestrator of $project runs here: start it first"
fi
if [[ -n $former ]]; then
  replaced=$former
  # The terminal of a thread that was resolved is finished, and hc does not
  # list it. After a restart of the machine or of the core, it is a shell.
  shell=$(here | jq -c --arg address "$former" 'select(.address == $address)')
  if [[ -n $shell ]]; then
    ended_shell "$shell" "the thread $name"
    leftover=$former
  fi
fi
# hc takes one live terminal of a name. Another one with this name is not ours to end.
taken=$(here | jq -r --arg name "$name" --arg replaced "$replaced" 'select(.name == $name and .address != $replaced) | .address')
[[ -z $taken ]] || fail "a terminal named $name runs already"
# A thread whose session ended keeps its name, and with it its worktree and
# its branch. Its terminal is finished, so hc would give the name to a new
# thread. A finished terminal that was killed and is not resolved is no such
# thread: the person closed it, with its tab (see threads.sh). The resolved
# ones are listed last: `resolve.sh` sets the label before it kills.
if [[ $role == thread && -z $former ]]; then
  finished=$(here --all --label role=thread |
    jq -r --arg name "$name" 'select(.name == $name and .state != "live") | "\(.address) \(.reason // "")"')
  resolved=$(here --all --label role=thread --label resolved=true | jq -r '.address')
  while read -r address reason; do
    [[ -n $address ]] || continue
    [[ $reason != killed || $'\n'$resolved$'\n' == *$'\n'$address$'\n'* ]] || continue
    fail "a thread that ended has the name $name, and its worktree: resume it (start.sh resume $address), or give the new thread another task name"
  done <<<"$finished"
fi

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
# They get what the session is: its role, its project, and how it asks. For a
# thread that is resumed, they look for its conversation on that machine.
said=$(there sh -c "$login_shell 2>&1" sh "$(in_kit preflight.sh) $role $project $permission${former:+ $session}" </dev/null) ||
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

# A conversation of Claude Code has an id, and the session's terminal carries
# it as its `session` label: with it, a session that ended goes on later. A
# thread that is resumed has one already, and gets no first message.
if [[ -n $former ]]; then
  claude_args+=(--resume "$session")
else
  session=$({ uuidgen || cat /proc/sys/kernel/random/uuid; } 2>/dev/null | tr '[:upper:]' '[:lower:]') || true
  [[ $session =~ $uuid ]] || fail "cannot make the id of the session: this machine has no uuidgen"
  claude_args+=(--session-id "$session")
  # shellcheck disable=SC2016
  first_message | there sh -c 'mkdir -p "$HOME/.claude/briefs" && cat > "$HOME/.claude/briefs/$1.md"' sh "$name"
fi

# The `kit` label says which kit the session started with: it keeps that role
# file for as long as it runs, and the mod marks one that is not its own.
# The `folder` label is where the session started. A thread is resumed there:
# what hc gives as the folder of a terminal follows its program, into the
# thread's worktree.
run_args=(run --json --bg --keep --name "$name" --cwd "$cwd" --label "project=$project" --label "role=$role"
  --label "kit=$kit_version" --label "session=$session" --label "folder=$folder")
if [[ $role == thread ]]; then
  # A thread outlives a restart of its orchestrator. Its tab is in its orchestrator's space, so
  # Herdr's own rename and close work on it.
  run_args+=(--outlive-parent --label "title=$title")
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
# What a thread reported stays with it: its state, its report, its pull
# requests and the orchestrator's mark on the report. `resolved` does not
# stay: a thread that is resumed is open again. Nor does `report-turn`: the
# turns of the new terminal count from zero, so the report is behind it. Each
# label is one line here: a value with a line break in it is not carried, as
# its second line would read as a label of its own.
if [[ -n $former ]]; then
  while IFS= read -r label; do
    [[ -z $label ]] || run_args+=(--label "$label")
  done < <(jq -r '.labels | to_entries[]
    | select(.key == "state" or .key == "report" or .key == "pulls" or .key == "handled")
    | select(.value | tostring | test("\n") | not)
    | "\(.key)=\(.value)"' <<<"$ended")
fi

# The shell of the terminal that is replaced ends last, once nothing before
# the new one can fail any more: a start that stops must not leave the project
# without its orchestrator. Ended, the terminal still holds its labels, so it
# is removed only once the new one exists.
if [[ -n $leftover ]]; then
  # A finished terminal that was killed and is not resolved reads as a thread
  # that the person closed. Should the new terminal not start, the marks of
  # resolve.sh keep this one a thread that can be resumed: `resolved`, and
  # `handled` for one that reported nothing.
  if [[ -n $former ]]; then
    marks=(resolved=true)
    [[ -n $(jq -r '.labels.report // empty' <<<"$ended") ]] || marks+=(handled=true)
    hc label "$leftover" "${marks[@]}" >/dev/null
  fi
  hc kill "$leftover" >/dev/null
fi

# `${a[*]-}` gives an empty array as nothing, also in the bash 3.2 that macOS ships.
hc "${run_args[@]}" ${machine:+--on "$machine"} -- sh -c "$login_shell" sh "$(in_kit launch.sh) $role $name ${claude_args[*]-}" |
  jq -r '"started \(.name) as terminal \(.address)"'
# The session runs now. A terminal that stays behind is a second record of
# the thread, so the caller is told when it cannot be removed.
if [[ -n $replaced ]]; then
  hc rm "$replaced" >/dev/null 2>&1 ||
    echo "start: the terminal $replaced, which $name took the place of, is still there: remove it with \`hc rm $replaced\`" >&2
fi
