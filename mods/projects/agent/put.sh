#!/usr/bin/env bash
# Puts this kit on a machine, and prints the folder it is in there, under the
# home of that machine. The sessions there, and the mod, run the kit's scripts
# from that copy.
set -euo pipefail

[[ $# -le 1 ]] || {
  echo "usage: put.sh [<machine>]" >&2
  exit 2
}
machine=${1:-}
kit=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
installed=.local/share/baton
echo "$installed"

# A thread starts from the copy itself. A copy onto itself would take files
# away, for a moment, from a session that starts at the same time.
if [[ -z $machine && $kit -ef $HOME/$installed ]]; then
  exit 0
fi

# The whole kit goes into one archive first: when a file of it cannot be read,
# nothing is sent, and the machine keeps the kit it has.
archive=$(mktemp)
trap 'rm -f "$archive"' EXIT
COPYFILE_DISABLE=1 tar --no-xattrs -C "$kit" -cf "$archive" .
files=("$kit"/*)

# What the machine does with the archive, in its plain `sh`:
# - The files come to a folder of their own first. When not all of them
#   arrived, the copy on the machine stays as it was.
# - One copy at a time looks at the kit there and changes it: two copies of
#   two versions at once would leave a mix of both. The lock is a file that
#   the shell itself makes, with the number of the copy's process in it: the
#   `mkdir` of some systems lets two callers at once both make one folder.
# - A copy takes less than a second. So a lock whose process is gone, or that
#   one process holds for ten seconds, was left by a copy that was stopped.
# - A copy removes a lock only while it holds the claim, a second file of the
#   same kind. Two copies that saw the same holder would else each remove a
#   lock: the second one, the lock that a third copy made in between.
# - A kit there that is newer stays: an older mod on another computer must not
#   take scripts away from the sessions of the newer one.
# - Each file then takes its place in one step: a script that runs meanwhile
#   never finds a file half written.
# - A file that this kit no longer has is removed last, and a folder never.
# shellcheck disable=SC2016
receive='set -e
kit=$HOME/$1
count=$2
new=$kit.new.$$
lock=$kit.lock
claim=$lock.claim
make() {
  (set -C && echo "$$" >"$1") 2>/dev/null || return 1
  holder "$1"
  [ "$pid" = "$$" ]
}
holder() {
  pid=
  { read -r pid <"$1"; } 2>/dev/null || :
}
gone() {
  case $1 in "" | *[!0-9]*) return 1 ;; esac
  ! kill -0 "$1" 2>/dev/null
}
drop() {
  make "$claim" || return 1
  holder "$lock"
  [ "$pid" != "$1" ] || rm -rf "$lock"
  rm -f "$claim"
}
unlock() {
  holder "$claim"
  [ "$pid" != "$$" ] || rm -f "$claim"
  drop "$$" || :
}
trap "unlock; rm -rf \"\$new\"" EXIT
trap "exit 1" HUP INT TERM
mkdir -p "$new" "$kit"
tar -C "$new" -xf -
set -- "$new"/*
if [ $# -ne "$count" ] || [ ! -e "$1" ]; then
  echo "the kit did not arrive whole: the copy on this machine stays as it was" >&2
  exit 1
fi
tries=0
seen=
until make "$lock"; do
  holder "$lock"
  [ "$pid" = "$seen" ] || tries=0
  seen=$pid
  tries=$((tries + 1))
  if gone "$seen" || [ "$tries" -ge 100 ]; then
    tries=0
    if drop "$seen"; then continue; fi
    holder "$claim"
    if gone "$pid"; then rm -f "$claim"; fi
  fi
  sleep 0.1
done
version() {
  number=$(cat "$1/version" 2>/dev/null) || number=0
  case $number in "" | *[!0-9]*) number=0 ;; esac
  echo "$number"
}
if [ "$(version "$kit")" -gt "$(version "$new")" ]; then
  echo "the kit on this machine is newer than this one: it stays" >&2
  exit 0
fi
set --
for file in "$kit"/*; do
  [ -e "$new/${file##*/}" ] || [ -d "$file" ] || [ ! -e "$file" ] || set -- "$@" "$file"
done
for file in "$new"/*; do mv -f "$file" "$kit/"; done
[ $# -eq 0 ] || rm -f "$@"'
hc exec ${machine:+--on "$machine"} --stdin -- sh -c "$receive" sh "$installed" "${#files[@]}" <"$archive" >&2
