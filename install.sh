#!/usr/bin/env bash
# Install the layouts and the mods of this repository into the Herdr app's
# folder. A mod is a link to this clone, so a change of the clone changes it:
# update.sh moves the clone to a release. The keys of this clone are added to
# the app's keys.json. What is in place already is left as it is: a second run
# changes nothing.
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

# What the install does with a mod of this clone: `link` it into the app,
# `relink` a link that leads to another folder, `reload` one that is linked
# already, or `none`. It refuses what is in the way, before anything changes.
step_for() {
  local source=$1
  local mod=$app/mods/${source##*/}
  [[ -f $source/main.js ]] ||
    fail "$source/main.js is missing: build it with \`bun install && bun run bundle\`"
  if [[ -L $mod ]]; then
    if ! leads_here "$mod" "$source"; then
      [[ $relink == true ]] ||
        fail "$mod is a link to another folder: run this with --relink to point it to this clone"
      echo relink
    elif [[ $reload == true ]]; then
      echo reload
    else
      echo none
    fi
  elif [[ -e $mod ]]; then
    if leads_here "$mod" "$source"; then
      fail "$mod is this clone's folder, not a link to it: nothing to install"
    fi
    fail "$mod is a folder of its own: move it away, then run this again"
  else
    echo link
  fi
}

# Does the step that step_for chose for a mod.
take_step() {
  local step=$1 source=$2
  local mod=$app/mods/${source##*/}
  case $step in
    link)
      mkdir -p "$app/mods"
      ln -s "$source" "$mod"
      echo "linked $mod to $source"
      ;;
    relink)
      ln -sfn "$source" "$mod"
      echo "linked $mod to $source, in place of the link that was there"
      ;;
    reload)
      touch -h "$mod"
      echo "reloaded $mod"
      ;;
    none) ;;
  esac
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

# What jq makes of the person's keys.json and the one of this clone: the keys
# to add, and the person's file with them. Their file is theirs: a key that it
# binds in a section stays, and a command that it binds to a key, in any
# section, gets no second key. So a second run adds nothing, and a key that
# the person changed is never changed back. A key is bound to a command by its
# name, or by an object that names it as its `command`. jq reads every value
# of the file (`-s`): a file that is not one object is not read as keys. The
# names with a `$` are jq's.
# shellcheck disable=SC2016
merge_keys='
  def actions: [.[] | objects | .[] | (strings, (objects | .command | strings))];
  (if length == 1 and (.[0] | type) == "object" then .[0] else error("it does not hold one object") end) as $mine
  | ($mine | actions) as $bound
  | [ $shipped[0] | to_entries[] | .key as $section | .value | to_entries[]
      | .key as $key | .value as $action
      | select((($mine[$section] // {}) | has($key) | not) and (any($bound[]; . == $action) | not))
      | { section: $section, key: $key, action: $action } ] as $added
  | { added: $added, merged: (reduce $added[] as $one ($mine; .[$one.section][$one.key] = $one.action)) }
'

# Adds the keys of this clone to the app's keys.json. A file that is a link is
# kept somewhere else, and one that is not there or cannot be read is not this
# script's to make: each is left alone, with a word on what to do by hand. The
# mods are installed all the same.
add_keys() {
  local shipped=$repo/keys.json keys=$app/keys.json result added
  [[ -f $shipped ]] || return 0
  if [[ -L $keys ]]; then
    echo "left $keys alone, since it is a link: add the keys of $shipped where that file is kept"
    return 0
  fi
  if [[ ! -f $keys ]]; then
    echo "added no key, since $keys is not there: start the Herdr app once, then run this again"
    return 0
  fi
  if ! command -v jq >/dev/null; then
    echo "added no key, since jq is not installed: add the keys of $shipped to $keys by hand"
    return 0
  fi
  if ! result=$(jq -s --slurpfile shipped "$shipped" "$merge_keys" "$keys" 2>&1); then
    echo "left $keys alone, since jq cannot read it ($result): add the keys of $shipped by hand"
    return 0
  fi
  added=$(jq -r '.added[] | "  \(.section)  \(.key)  \(.action)"' <<<"$result")
  [[ -n $added ]] || return 0
  # The new file has the mode of the old one, and takes its place in one step:
  # Herdr never reads half of it. A file that cannot be written stays as it is.
  if ! { cp -p "$keys" "$keys.new" && jq '.merged' <<<"$result" >"$keys.new" && mv "$keys.new" "$keys"; }; then
    rm -f "$keys.new"
    echo "left $keys alone, since it cannot be written: add the keys of $shipped by hand"
    return 0
  fi
  echo "added these keys to $keys:"
  echo "$added"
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
  # A warning on stderr is not read: a number in it is no version.
  printed=$(herdr-app --version 2>/dev/null) ||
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

# Three rounds, so that the app gets all the mods of this clone or none of
# them. First what to do with each mod, which refuses what is in the way.
# Then Herdr loads each mod that will change, once, from this clone: one that
# fails stops the install, and the app keeps what it has. Then the changes.
steps=()
for mod in "${mods[@]}"; do
  step=$(step_for "${mod%/}")
  steps+=("$step")
done
if command -v herdr-app >/dev/null; then
  for index in "${!mods[@]}"; do
    [[ ${steps[$index]} == none ]] || herdr-app check "${mods[$index]%/}"
  done
fi
for index in "${!mods[@]}"; do
  take_step "${steps[$index]}" "${mods[$index]%/}"
done
for layout in "$repo"/layouts/*.json; do
  copy_layout "$layout"
done
add_keys
