/**
 * Where `start.sh` puts the agent kit on a session's machine, under its home.
 * `start.sh` holds the same path, and a test checks that the two agree.
 */
export const KIT = ".local/share/herdr-projects";

/**
 * A shell script that gives the memory folder of the project `$2` the name
 * `$3`, with the kit under `$HOME/$1`. It fails when `$3` is there already.
 * A machine without the kit started no session, so it holds no memory.
 */
export const MOVE_MEMORY = `[ -x "$HOME/$1/memory.sh" ] || exit 0
exec "$HOME/$1/memory.sh" move "$2" "$3"`;
