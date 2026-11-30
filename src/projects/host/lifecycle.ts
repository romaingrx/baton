// What changes a project or a thread for good: labels on their terminals, a
// new name, an end.

import { moveMemory, sendToSession } from "./agent";
import { core, runCommand } from "../../kit/host";
import { LABELS } from "../model/agent-kit";
import { reportFailureOf } from "../../kit/notices";
import { leadOf, type Project } from "../model/projects";
import { all, DONE, type Outcome } from "../../kit/result";
import { renameStored } from "./store";
import type { Thread } from "../model/threads";

/** Sets labels on a terminal: `name=value` each, and `name=` to remove one. */
function label(address: string, labels: readonly string[]): Promise<Outcome> {
  return core(["label", address, ...labels]);
}

/**
 * Puts a thread away, or brings it back. The `resolved` label on its terminal
 * is the one record: the orchestrator sets the same label, and `threads.sh`
 * reads it.
 */
export function setResolved(thread: Thread, resolved: boolean): void {
  reportFailureOf("Could not change the thread", () => label(thread.key, [`resolved=${resolved ? "true" : ""}`]));
}

/**
 * Gives the project another name: its sessions' label, its memory folder, its
 * place in the list and the thread it had open, and a word to its orchestrator.
 */
export async function renameProject(project: Project, name: string): Promise<Outcome> {
  // The memory moves first: a folder of the new name that is already there stops the rename.
  const moved = await all(project.machines.map((on) => moveMemory(on, project.name, name)));
  if (!moved.ok) return moved;
  const labelled = await all(project.members.map((member) => label(member.address, [`project=${name}`])));
  if (!labelled.ok) return labelled;
  renameStored(project.name, name);
  const lead = leadOf(project);
  // An orchestrator whose Claude ended takes no word, and needs none: a new one reads its name from its label.
  if (!lead || !(lead.agent || lead.status !== null)) return DONE;
  return sendToSession(
    lead.address,
    `The person renamed this project to "${name}". Its memory folder has that name now.`,
  );
}

/**
 * Ends a project, once the person confirmed it: every session of it stops.
 * Its own space is closed, which ends the sessions there. `outside` are its
 * sessions elsewhere, which are ended one by one. Its memory folder stays.
 */
export async function closeProject(ownSpace: string | null, outside: readonly string[]): Promise<Outcome> {
  const closed = ownSpace ? runCommand("space.close", { id: ownSpace, confirmed: true }) : DONE;
  if (!closed.ok) return closed;
  return all(outside.map((address) => core(["kill", address])));
}

/** Takes a project apart and leaves its sessions running: they lose the labels of this setup. */
export function ungroupProject(project: Project): Promise<Outcome> {
  const cleared = LABELS.map((name) => `${name}=`);
  return all(project.members.map((member) => label(member.address, cleared)));
}
