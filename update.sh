#!/usr/bin/env bash
# Moves this clone to the newest release of Baton, and makes Herdr load it. A
# release is a tag `v<number>` on `main`: `main` itself can hold work that no
# release has yet.
set -euo pipefail

fail() {
  echo "update: $1" >&2
  exit 1
}

[[ $# -eq 0 ]] || {
  echo "usage: update.sh" >&2
  exit 2
}

repo=$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# A checkout would carry the changes along, or stop halfway on one of them.
[[ -z $(git -C "$repo" status --porcelain) ]] ||
  fail "this clone has changes of its own: commit them or take them away first"

git -C "$repo" fetch --quiet --tags origin
# The highest version first: v0.1.10 is newer than v0.1.9.
read -r release < <(git -C "$repo" tag --list 'v*' --sort=-version:refname) ||
  fail "Baton has no release yet: stay on main"
git -C "$repo" checkout --quiet "$release"
echo "Baton is at $release"
"$repo/install.sh" --reload
