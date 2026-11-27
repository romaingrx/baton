# shellcheck shell=bash
# What a person can change about the sessions on this machine. The scripts of
# the kit read this file. The values here are the defaults; the person's own
# files come last and win.
# shellcheck disable=SC2034  # the scripts that read this file use the values

# start.sh starts no session when less memory than this is free. 0 is no limit.
# Read with `free`, so a machine without it has no limit.
min_free_gib=0

# The folder that holds one memory folder for each project.
memory=$HOME/.claude/projects-memory

# The checks that run before a session starts: each is the name of a function
# of a settings file, or of a program. When one fails, the session does not
# start, and what the check printed is the reason the person reads.
prestart=()

# More arguments for Claude, before those of the session.
claude_args=()

# Each concern of a machine has a file of its own in config.d. The files are
# read in the order of their names, and a file adds to the lists above.
settings=$HOME/.config/baton
for settings_file in "$settings"/config.d/*.sh; do
  # Without a file, the pattern itself is what the loop gets.
  [[ -r $settings_file ]] || continue
  # A file that bash cannot read stops the script, with the line that is wrong.
  bash -n "$settings_file"
  # A file sets values: what one of its commands returns says nothing. With
  # `|| :` after it, the bash 3.2 of macOS still ends the script.
  set +e
  # shellcheck source=/dev/null
  . "$settings_file"
  set -e
done
unset settings_file
