#!/usr/bin/env bash
# The memory of a project on this machine: where its file is, and its move when
# the project gets another name.
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
usage: memory.sh file <project>
       memory.sh move <from> <to>
  file  print the path of the project's memory file. The file is made when it is missing.
  move  give the memory folder of the project <from> the name <to>. A project without one is left alone.
EOF
  exit 2
}

kit=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source-path=SCRIPTDIR source=settings.sh
. "$kit/settings.sh"

# A project's name is the name of one folder in the memory folder, and no path.
for project in "${@:2}"; do
  [[ -n $project && $project != */* && $project != .* ]] || {
    echo "a project's name is no path: $project" >&2
    exit 1
  }
done

case ${1:-} in
  file)
    [[ $# -eq 2 ]] || usage
    mkdir -p "$memory/$2"
    file=$memory/$2/MEMORY.md
    [[ -e $file ]] || : >"$file"
    echo "$file"
    ;;
  move)
    [[ $# -eq 3 ]] || usage
    [[ -d $memory/$2 ]] || exit 0
    if [[ -e $memory/$3 ]]; then
      echo "a memory folder named $3 exists already: remove it or pick another name" >&2
      exit 1
    fi
    mv -- "$memory/$2" "$memory/$3"
    ;;
  *) usage ;;
esac
