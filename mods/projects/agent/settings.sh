# shellcheck shell=bash
# What a person can change about the sessions on this machine. The scripts of
# the kit read this file. The values here are the defaults; the person's own
# file comes last and wins.
# shellcheck disable=SC2034  # the scripts that read this file use the values

# start.sh starts no session when less memory than this is free. 0 is no limit.
# Read with `free`, so a machine without it has no limit.
min_free_gib=0

# The folder that holds one memory folder for each project.
memory=$HOME/.claude/projects-memory

# Runs before a session starts. When it fails, the session does not start, and
# what it printed is the reason the person reads.
prestart() { :; }

# Starts Claude with the arguments of a session. `exec` keeps Claude the
# terminal's program, so that Herdr shows its status.
run_claude() { exec claude "$@"; }

settings=$HOME/.config/baton
if [[ -r $settings/config.sh ]]; then
  # A file that bash cannot read stops the script, with the line that is wrong.
  bash -n "$settings/config.sh"
  # The file sets values: what one of its commands returns says nothing. With
  # `|| :` after it, the bash 3.2 of macOS still ends the script.
  set +e
  # shellcheck source=/dev/null
  . "$settings/config.sh"
  set -e
fi
