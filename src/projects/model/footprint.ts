import { leadOf, type Project } from "./projects";
import type { Snapshot } from "./snapshot";

/** Where a project's sessions are, for ending it. */
export interface Footprint {
  /**
   * The space that is the project's own: its orchestrator sits there, and every
   * session there is one of the project's. Closing it ends those sessions and
   * nothing else.
   */
  readonly space: string | null;
  /** The addresses of its sessions that are not in that space. */
  readonly outside: readonly string[];
}

export function projectFootprint(snapshot: Snapshot, project: Project): Footprint {
  const members = new Set(project.members.map((member) => member.address));
  const spaceOfTab = new Map(snapshot.spaces.flatMap((space) => space.tabs.map((tab) => [tab.id, space] as const)));
  const sessions = snapshot.panes.filter((pane) => pane.terminal !== null);
  const spaceOf = (address: string | undefined) =>
    spaceOfTab.get(sessions.find((pane) => pane.terminal === address)?.tab ?? "");
  const home = spaceOf(leadOf(project)?.address);
  const foreign = sessions.some((pane) => spaceOfTab.get(pane.tab) === home && !members.has(pane.terminal ?? ""));
  const space = home && !foreign ? home.id : null;
  const outside = [...members].filter((address) => space === null || spaceOf(address)?.id !== space);
  return { space, outside };
}
