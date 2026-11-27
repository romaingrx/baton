/**
 * Where the agent kit is on a session's machine, under its home. `start.sh`
 * holds the same path, and a test checks that the two agree.
 */
export const KIT = ".local/share/baton";

/**
 * A shell script that gives the memory folder of the project `$2` the name
 * `$3`, with the kit under `$HOME/$1`. It fails when `$3` is there already.
 */
export const MOVE_MEMORY = 'exec "$HOME/$1/memory.sh" move "$2" "$3"';
