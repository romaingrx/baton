# shellcheck shell=bash
# What a person can change about the sessions on this machine. The scripts of
# the kit read this file after they set `kit`, the folder they are in. The
# values here are the defaults; the person's own file comes last and wins.
# shellcheck disable=SC2034  # the scripts that read this file use the values
: "${kit:?set kit to the folder of the kit before this file is read}"

# start.sh starts no session when less memory than this is free. 0 is no limit.
# Read with `free`, so a machine without it has no limit.
min_free_gib=0

# The folder that holds one memory folder for each project.
memory=$HOME/.claude/projects-memory

# Runs before a session starts. When it fails, the session does not start, and
# what it wrote to stderr is the reason the person reads.
prestart() { :; }

# Starts Claude with the arguments of a session. `exec` keeps Claude the
# terminal's program, so that Herdr shows its status.
run_claude() { exec claude "$@"; }

# The person's folder has the name of the kit's folder.
settings=${XDG_CONFIG_HOME:-$HOME/.config}/${kit##*/}
if [[ -r $settings/config.sh ]]; then
  # shellcheck source=/dev/null
  . "$settings/config.sh"
fi
