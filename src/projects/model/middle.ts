import type { Status } from "herdr";
import { leadOf, type Project } from "./projects";
import { leadPanes } from "./seats";
import type { Snapshot } from "./snapshot";
import { ownerOf, projectThreads } from "./threads";

/** A session as the header over the middle of the window names it. */
export interface MiddleSession {
  readonly project: string;
  /** "Orchestrator", or the title of a thread. */
  readonly title: string;
  readonly status: Status | null;
}

/**
 * The session that the middle of the window shows: the one that leads the
 * shown tab. Null when that tab shows no session of a project. The keyboard
 * can be elsewhere, on a thread in the panel, also one of another project.
 */
export function middleSession(snapshot: Snapshot, projects: readonly Project[]): MiddleSession | null {
  const tab = snapshot.spaces.find((space) => space.active)?.tabs.find((candidate) => candidate.active);
  const address = (tab && leadPanes(snapshot.panes).get(tab.id)?.terminal) ?? null;
  const owner = ownerOf(projects, address);
  if (!owner) return null;
  const lead = leadOf(owner);
  if (lead?.address === address) return { project: owner.name, title: "Orchestrator", status: lead.status };
  const thread = projectThreads(snapshot, owner).find((candidate) => candidate.key === address);
  return thread ? { project: owner.name, title: thread.title, status: thread.status } : null;
}
