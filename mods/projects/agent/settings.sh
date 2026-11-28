# shellcheck shell=bash
# What a person can change about the sessions on this machine. The scripts of
# the kit read this file. The lists here are empty; the person's own files add
# to them.
# shellcheck disable=SC2034  # the scripts that read this file use the values

# The checks that run before a session starts: each is the name of a function
# of a settings file, or of a program. A check gets the session's role and its
# project. When one fails, the session does not start, and what the check
# printed is the reason the person reads.
prestart=()

# `true` lets a session start unattended here (start.sh --auto): it then acts
# without a question to the person.
allow_auto=false

# More arguments for Claude, before those of the session.
claude_args=()

# Herdr puts its `hc` in ~/.local/bin on a machine that it reaches over ssh,
# and a login shell does not always have that folder on its PATH. The checks
# of the machine and the session need `hc` all the same.
type -P hc >/dev/null || PATH=$PATH:$HOME/.local/bin

# Each concern of a machine has a file of its own in config.d. The files are
# read in the order of their names.
readonly settings=$HOME/.config/baton
# A file that ends the script, with `exit` or with a line that bash cannot
# read, would leave a session without its checks and without a word.
trap 'echo "the settings file $settings_file stopped the script: it must not exit" >&2; exit 1' EXIT
for settings_file in "$settings"/config.d/*.sh; do
  # Without a file, the pattern itself is what the loop gets.
  [[ -e $settings_file ]] || continue
  bash -n "$settings_file"
  # A file sets values: what one of its commands returns says nothing. With
  # `|| :` after it, the bash 3.2 of macOS still ends the script. What a file
  # prints is no output of the script that reads it.
  set +e
  # shellcheck source=/dev/null
  . "$settings_file" >&2
  set -e
done
trap - EXIT
unset settings_file
