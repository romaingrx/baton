#!/usr/bin/env bash
# Install the projects layout and its mod into the Herdr app's folder.
# The mod is a link to this clone, so `git pull` here updates it. Run this
# again after a pull: Herdr sees a change behind a linked mod folder only when
# the link itself changes.
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
usage: install.sh [<herdr-app-folder>]
  <herdr-app-folder>  where the Herdr app keeps its files (default: ~/.config/herdr-app).
EOF
  exit 2
}

fail() {
  echo "install: $1" >&2
  exit 1
}

# The folder a path leads to, with every link on the way resolved.
physical() {
  (cd -P -- "$1" && pwd)
}

[[ $# -le 1 ]] || usage
[[ ${1:-} != -* ]] || usage

name=projects
repo=$(physical "$(dirname -- "${BASH_SOURCE[0]}")")
app=${1:-$HOME/.config/herdr-app}
source_mod=$repo/mods/$name
source_layout=$repo/layouts/$name.json
mod=$app/mods/$name
layout=$app/layouts/$name.json

[[ -d $app ]] || fail "no Herdr app folder at $app: start the Herdr app once, then run this again"
[[ -f $source_mod/main.js && -f $source_layout ]] || fail "this clone is not complete: $source_mod/main.js or $source_layout is missing"

if [[ -e $mod || -L $mod ]]; then
  [[ -d $mod && $(physical "$mod") == "$source_mod" ]] ||
    fail "$mod is not this clone's mod: move it away, then run this again"
  [[ -L $mod ]] || fail "$mod is this clone's folder, not a link to it: nothing to install"
  touch -h "$mod"
  echo "reloaded $mod"
else
  mkdir -p "$app/mods"
  ln -s "$source_mod" "$mod"
  echo "linked $mod to $source_mod"
fi

# The app owns its copy of the layout: the mod rewrites it each time a thread
# opens, and makes it again when the tree in the mod changes.
if [[ ! -e $layout ]]; then
  mkdir -p "$app/layouts"
  cp "$source_layout" "$layout"
  echo "copied the layout to $layout"
fi

for program in hc jq git gh claude; do
  command -v "$program" >/dev/null || echo "install: $program is not on the PATH. The mod needs it." >&2
done

if command -v herdr-app >/dev/null; then
  herdr-app check "$mod"
  echo "To show the layout: herdr-app do layout.switch '{\"name\":\"$name\"}'"
fi
