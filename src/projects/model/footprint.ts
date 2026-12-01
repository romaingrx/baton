import { count } from "../../kit/text";
import { leadOf, type Project } from "./projects";
import type { Snapshot } from "./snapshot";
import type { Terminal } from "./terminal";

/** The terminals of a project where something runs. That of a thread whose session ended is a record. */
export function liveMembers(project: Project): Terminal[] {
  return project.members.filter((member) => member.live);
}

/**
 * What closing a project does, in the words of its menu: it ends the
 * terminals that run, and removes the threads whose terminal is finished,
 * which can then no longer be resumed.
 */
export function closingWords(project: Project): string {
  const live = liveMembers(project).length;
  const ended = project.members.length - live;
  const ends = `End ${count(live, "session")}`;
  return ended > 0 ? `${ends}, remove ${count(ended, "thread")}` : ends;
}

/**
 * The space that is the project's own: its orchestrator sits there, and every
 * session there is one of the project's. Closing it takes nothing else away.
 * Null when the project has no such space.
 */
export function ownSpace(snapshot: Snapshot, project: Project): string | null {
  const members = new Set(liveMembers(project).map((member) => member.address));
  const spaceOfTab = new Map(snapshot.spaces.flatMap((space) => space.tabs.map((tab) => [tab.id, space] as const)));
  const sessions = snapshot.panes.filter((pane) => pane.terminal !== null);
  const lead = leadOf(project)?.address;
  const home = spaceOfTab.get(sessions.find((pane) => pane.terminal === lead)?.tab ?? "");
  const foreign = sessions.some((pane) => spaceOfTab.get(pane.tab) === home && !members.has(pane.terminal ?? ""));
  return home && !foreign ? home.id : null;
}
