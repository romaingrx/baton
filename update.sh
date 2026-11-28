#!/usr/bin/env bash
# Moves this clone to the newest release of Baton, and makes Herdr load it. A
# release is a tag `v<number>` that origin has: `main` itself can hold work
# that no release has yet. Before the first release, it installs what the
# clone holds.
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
# Run through a link to this script, or as a copy inside another repository,
# it would move that repository. `-ef` says that two paths are one folder,
# also when they differ in the case of a letter, as macOS lets them.
top=$(git -C "$repo" rev-parse --show-toplevel 2>/dev/null) || top=
[[ -f $repo/install.sh && -d $repo/mods && $top -ef $repo ]] ||
  fail "run the update.sh of a clone of Baton, not a link to it"

# A checkout would carry a change along, or stop halfway on it. A file that
# git does not track is in no one's way.
changes=$(git -C "$repo" status --porcelain --untracked-files=no)
[[ -z $changes ]] ||
  fail "this clone has changes of its own: take them away, or keep them on a branch, first"$'\n'"$changes"
# After an update the clone is on a tag and on no branch: a commit made there
# would be left behind by the next one.
stray=$(git -C "$repo" rev-list -n 1 HEAD --not --branches --tags --remotes)
[[ -z $stray ]] ||
  fail "this clone has a commit that is on no branch: keep it with \`git branch <name>\` first"

# The releases are the tags `v<number>` that origin has now. A tag of this
# clone alone is none, and neither is one for a trial, such as v1.0-rc1.
# `sort -V` puts the highest version last: v0.1.10 is newer than v0.1.9.
tags=$(git -C "$repo" ls-remote --tags --refs origin)
release=$(awk '{ sub("^refs/tags/", "", $2) } $2 ~ /^v[0-9]+(\.[0-9]+)*$/ { print $2 }' <<<"$tags" | sort -V | tail -n 1)

previous=$(git -C "$repo" symbolic-ref --quiet --short HEAD || git -C "$repo" rev-parse HEAD)
if [[ -z $release ]]; then
  echo "Baton has no release yet: this clone stays as it is"
else
  # `--force` takes a tag that origin moved; the full name keeps a branch of
  # the same name out of the way.
  git -C "$repo" fetch --quiet --force origin "refs/tags/$release:refs/tags/$release"
  git -C "$repo" checkout --quiet --detach "refs/tags/$release"
fi

if ! "$repo/install.sh" --reload; then
  # The app must not get, at its next start, a release that the installer refused.
  [[ -z $release ]] || git -C "$repo" checkout --quiet "$previous" ||
    fail "the install failed, and the clone could not go back to $previous: it is at $release"
  fail "the install failed: this clone is where it was before"
fi
[[ -z $release ]] || echo "Baton is at $release"
