#!/usr/bin/env bash
# Install the layouts and the mods of this repository into the Herdr app's
# folder. A mod is a link to this clone, so `git pull` here updates it. Run this
# again after a pull: Herdr sees a change behind a linked mod folder only when
# the link itself changes.
set -euo pipefail
shopt -s nullglob

usage() {
  cat >&2 <<'EOF'
usage: install.sh [--relink] [<herdr-app-folder>]
  --relink            point a mod's link that leads to another folder to this clone.
                      Without it, such a link stops the install. A folder that is no
                      link is never replaced.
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

# Says if the app's entry of a mod leads to the folder of this clone.
leads_here() {
  [[ -d $1 && $(physical "$1") == "$2" ]]
}

# Links a mod of this clone into the app, or reloads the one that is linked already.
link_mod() {
  local source=$1
  local mod=$app/mods/${source##*/}
  [[ -f $source/main.js ]] ||
    fail "$source/main.js is missing: build it with \`bun install && bun run bundle\`"
  if [[ -L $mod ]]; then
    if leads_here "$mod" "$source"; then
      touch -h "$mod"
      echo "reloaded $mod"
    else
      [[ $relink == true ]] ||
        fail "$mod is a link to another folder: run this with --relink to point it to this clone"
      ln -sfn "$source" "$mod"
      echo "linked $mod to $source, in place of the link that was there"
    fi
  elif [[ -e $mod ]]; then
    if leads_here "$mod" "$source"; then
      fail "$mod is this clone's folder, not a link to it: nothing to install"
    fi
    fail "$mod is a folder of its own: move it away, then run this again"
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
    local name=${layout##*/}
    echo "copied the layout to $layout"
    echo "To show it: herdr-app do layout.switch '{\"name\":\"${name%.json}\"}'"
  fi
}

relink=false
if [[ ${1:-} == --relink ]]; then
  relink=true
  shift
fi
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
