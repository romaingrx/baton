import type { Terminal } from "./terminal";

/**
 * The version of the agent kit that this build of the mod goes with.
 * `agent/version` holds the same number, and a test checks that the two agree.
 * `start.sh` puts the version of the kit on a session's machine on the
 * session's terminal, as the `kit` label. A session keeps the role file it
 * started with, so the label says which kit that was. Raise both numbers when
 * a session of an older kit would get a label, a script or a rule wrong.
 */
export const KIT_VERSION = 2;

/**
 * Every label that the kit and the mod put on a terminal: Ungroup takes them
 * away. A test checks that it has each label that the kit's scripts set.
 * `task` is one that an older kit set: a session it started still has it.
 */
export const LABELS: readonly string[] = [
  "project",
  "role",
  "task",
  "title",
  "kit",
  "session",
  "folder",
  "state",
  "report",
  "report-turn",
  "handled",
  "resolved",
  "pulls",
];

/**
 * What a row says about the kit that its session started with: nothing when
 * it is the mod's own. A session without the label started before the kit had
 * a version.
 */
export function kitMark(label: string | null): string | null {
  const version = label === null ? 0 : Number(label);
  if (version === KIT_VERSION) return null;
  return version > KIT_VERSION ? "newer kit" : "old kit";
}

/** The mark of a session's kit. A terminal that a person put in a project has no role, and no kit. */
export function sessionKit(session: Pick<Terminal, "role" | "kit">): string | null {
  return session.role === null ? null : kitMark(session.kit);
}

/**
 * The machines that have a session of an older kit; null is this computer. An
 * orchestrator starts its threads from the copy of the kit on its machine, so
 * that copy is as old as the session until the mod puts its own kit there. A
 * session that ended counts for nothing: it gets the kit of the day it is
 * resumed.
 */
export function staleMachines(
  sessions: readonly Pick<Terminal, "machine" | "role" | "kit" | "ended">[],
): (string | null)[] {
  const old = sessions.filter((session) => !session.ended && sessionKit(session) === "old kit");
  return [...new Set(old.map((session) => session.machine))];
}

/** What `start.sh` prints once a session runs: its name, and the address of its terminal. */
const STARTED = /^started \S+ as terminal (\S+)$/m;

/** The address of the terminal that `start.sh` started, from what it printed. Null when it printed something else. */
export function startedAddress(printed: string): string | null {
  return STARTED.exec(printed)?.[1] ?? null;
}
