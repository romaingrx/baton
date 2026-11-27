/**
 * The version of the agent kit that this build of the mod goes with.
 * `agent/version` holds the same number, and a test checks that the two agree.
 * `start.sh` puts it on a session's terminal as the `kit` label. A session
 * keeps the role file it started with, so the label says which kit that was.
 * Raise both numbers when a session of an older kit would get a label, a
 * script or a rule wrong.
 */
export const KIT_VERSION = 1;

/**
 * What a thread's row says about the kit that its session started with:
 * nothing when it is the mod's own. A session without the label started
 * before the kit had a version.
 */
export function kitMark(label: string | null): string | null {
  const version = label === null ? 0 : Number(label);
  if (version === KIT_VERSION) return null;
  return version > KIT_VERSION ? "newer kit" : "old kit";
}
