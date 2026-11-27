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

# The files come to a folder of their own first, and each one then takes its
# place in one step: a script that runs meanwhile never finds a file half
# written or gone. A file that this kit no longer has is removed last, so that
# the copy holds one version of the kit and no more.
# shellcheck disable=SC2016
receive='set -e
new=$HOME/$1.new.$$
trap "rm -rf \"$new\"" EXIT
mkdir -p "$new" "$HOME/$1"
tar -C "$new" -xf -
names=" $(ls "$new" | tr "\n" " ")"
for file in "$new"/*; do mv -f "$file" "$HOME/$1/"; done
for file in "$HOME/$1"/*; do
  case $names in *" ${file##*/} "*) ;; *) rm -f "$file" ;; esac
done'
COPYFILE_DISABLE=1 tar --no-xattrs -C "$kit" -cf - . |
  hc exec ${machine:+--on "$machine"} --stdin -- sh -c "$receive" sh "$installed" >&2
