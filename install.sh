#!/usr/bin/env bash
# Install the layouts and the mods of this repository into the Herdr app's
# folder. A mod is a link to this clone, so `git pull` here updates it. Run this
# again after a pull: Herdr sees a change behind a linked mod folder only when
# the link itself changes.
set -euo pipefail
shopt -s nullglob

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

# Links a mod of this clone into the app, or reloads the one that is linked already.
link_mod() {
  local source=$1
  local mod=$app/mods/${source##*/}
  [[ -f $source/main.js ]] ||
    fail "$source/main.js is missing: build it with \`bun install && bun run bundle\`"
  if [[ -e $mod || -L $mod ]]; then
    [[ -d $mod && $(physical "$mod") == "$source" ]] ||
      fail "$mod is not this clone's mod: move it away, then run this again"
    [[ -L $mod ]] || fail "$mod is this clone's folder, not a link to it: nothing to install"
    touch -h "$mod"
    echo "reloaded $mod"
  else
    mkdir -p "$app/mods"
    ln -s "$source" "$mod"
    echo "linked $mod to $source"
  fi
  if command -v herdr-app >/dev/null; then
    herdr-app check "$mod"
  fi
}

# The app owns its copy of a layout: a mod can rewrite it as it runs. So a
# layout that is there, also as a link, is left as it is.
copy_layout() {
  local source=$1
  local layout=$app/layouts/${source##*/}
  if [[ ! -e $layout && ! -L $layout ]]; then
    mkdir -p "$app/layouts"
    cp "$source" "$layout"
    echo "copied the layout to $layout"
  fi
}

[[ $# -le 1 ]] || usage
[[ ${1:-} != -* ]] || usage

repo=$(physical "$(dirname -- "${BASH_SOURCE[0]}")")
app=${1:-$HOME/.config/herdr-app}
[[ -d $app ]] || fail "no Herdr app folder at $app: start the Herdr app once, then run this again"

for mod in "$repo"/mods/*/; do
  link_mod "${mod%/}"
done
for layout in "$repo"/layouts/*.json; do
  copy_layout "$layout"
done

for program in hc jq git gh claude; do
  command -v "$program" >/dev/null || echo "install: $program is not on the PATH. The mods need it." >&2
done

for layout in "$repo"/layouts/*.json; do
  name=${layout##*/}
  echo "To show the layout: herdr-app do layout.switch '{\"name\":\"${name%.json}\"}'"
done
