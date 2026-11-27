#!/usr/bin/env bash
# Install the layouts and the mods of this repository into the Herdr app's
# folder. A mod is a link to this clone, so a change of the clone changes it:
# update.sh moves the clone to a release. What is in place already is left as
# it is: a second run changes nothing.
set -euo pipefail
shopt -s nullglob

usage() {
  cat >&2 <<'EOF'
usage: install.sh [--relink] [--reload]
  --relink  point a mod's link that leads to another folder to this clone.
            Without it, such a link stops the install. A folder that is no
            link is never replaced.
  --reload  make Herdr load each mod again, after an update or a build.
            Herdr sees a change behind a linked mod folder only when the link
            itself changes.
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

# Has Herdr load a mod of this clone once, before the app gets it. A mod that
# fails stops the install, and the app keeps what it has.
check_mod() {
  if command -v herdr-app >/dev/null; then
    herdr-app check "$1"
  fi
}

# Links a mod of this clone into the app. One that is linked already is left
# alone, or loaded again with --reload.
link_mod() {
  local source=$1
  local mod=$app/mods/${source##*/}
  [[ -f $source/main.js ]] ||
    fail "$source/main.js is missing: build it with \`bun install && bun run bundle\`"
  if [[ -L $mod ]]; then
    if leads_here "$mod" "$source"; then
      [[ $reload == true ]] || return 0
      check_mod "$source"
      touch -h "$mod"
      echo "reloaded $mod"
    else
      [[ $relink == true ]] ||
        fail "$mod is a link to another folder: run this with --relink to point it to this clone"
      check_mod "$source"
      ln -sfn "$source" "$mod"
      echo "linked $mod to $source, in place of the link that was there"
    fi
  elif [[ -e $mod ]]; then
    if leads_here "$mod" "$source"; then
      fail "$mod is this clone's folder, not a link to it: nothing to install"
    fi
    fail "$mod is a folder of its own: move it away, then run this again"
  else
    check_mod "$source"
    mkdir -p "$app/mods"
    ln -s "$source" "$mod"
    echo "linked $mod to $source"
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
reload=false
for option in "$@"; do
  case $option in
    --relink) relink=true ;;
    --reload) reload=true ;;
    *) usage ;;
  esac
done

repo=$(physical "$(dirname -- "${BASH_SOURCE[0]}")")
# HERDR_APP_HOME is where the app keeps its files when it is not the usual folder.
app=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
[[ -d $app ]] || fail "no Herdr app folder at $app: start the Herdr app once, then run this again"

# The oldest Herdr app that the mods are built for. Without `herdr-app` on the
# PATH there is no version to read, and the install goes on. The version is
# the first number in what `herdr-app --version` prints, such as the 0.1.18 of
# "herdr-app 0.1.18". Nothing to read is a reason of its own: it must not look
# like an old version. `sort -V` puts the older version first.
needs_app=0.1.18
if command -v herdr-app >/dev/null; then
  printed=$(herdr-app --version 2>&1) ||
    fail "cannot read the version of the Herdr app: \`herdr-app --version\` failed: $printed"
  number='[0-9]+(\.[0-9]+)+'
  [[ $printed =~ $number ]] ||
    fail "cannot read the version of the Herdr app: \`herdr-app --version\` gave: $printed"
  has_app=${BASH_REMATCH[0]}
  [[ $(printf '%s\n' "$needs_app" "$has_app" | sort -V | head -n 1) == "$needs_app" ]] ||
    fail "the Herdr app $has_app is older than $needs_app, which the mods need: update Herdr"
fi

mods=("$repo"/mods/*/)
# Run through a link to this script, it would look for the mods beside the link.
((${#mods[@]} > 0)) || fail "no mod in $repo/mods: run the install.sh of the clone, not a link to it"
for mod in "${mods[@]}"; do
  link_mod "${mod%/}"
done
for layout in "$repo"/layouts/*.json; do
  copy_layout "$layout"
done
