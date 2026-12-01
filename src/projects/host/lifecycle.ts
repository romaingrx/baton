// What changes a project or a thread for good: labels on their terminals, a
// new name, an end.

import { moveMemory, sendToSession } from "./agent";
import { core, runCommand } from "../../kit/host";
import { LABELS } from "../model/agent-kit";
import { listTerminals, readEndedThreads } from "./ended-reader";
import { listedAddresses } from "../model/ended";
import { liveMembers } from "../model/footprint";
import { leadOf, type Project } from "../model/projects";
import { all, DONE, ok, type Outcome, type Result } from "../../kit/result";
import { renameStored } from "./store";

/** Sets labels on a terminal: `name=value` each, and `name=` to remove one. */
export function label(address: string, labels: readonly string[]): Promise<Outcome> {
  return core(["label", address, ...labels]);
}

/**
 * Gives the project another name: its sessions' label, its memory folder, its
 * place in the list and the thread it had open, and a word to its orchestrator.
 */
export async function renameProject(project: Project, name: string): Promise<Outcome> {
  // The core says which terminals the project has, the finished ones too: what the mod read of those can be behind.
  const terminals = await terminalsOf(project.name);
  if (!terminals.ok) return terminals;
  // The memory moves first: a folder of the new name that is already there stops the rename.
  const moved = await all(project.machines.map((on) => moveMemory(on, project.name, name)));
  if (!moved.ok) return moved;
  const labelled = await all(terminals.value.map((address) => label(address, [`project=${name}`])));
  // The project keeps its place and its open thread from the moment it shows under its new name.
  if (labelled.ok) renameStored(project.name, name);
  // The threads whose session ended have the new label, or some of them when a label failed: each is read again.
  const read = await readEndedThreads(true);
  if (!labelled.ok) return labelled;
  const told = await tellRenamed(project, name);
  return told.ok ? read : told;
}

/** Tells a project's orchestrator its new name. */
function tellRenamed(project: Project, name: string): Promise<Outcome> | Outcome {
  const lead = leadOf(project);
  // An orchestrator whose Claude ended takes no word, and needs none: a new one reads its name from its label.
  if (!lead || !(lead.agent || lead.status !== null)) return DONE;
  return sendToSession(
    lead.address,
    `The person renamed this project to "${name}". Its memory folder has that name now.`,
  );
}

/** Every terminal that the core has of a project, the finished ones too. */
async function terminalsOf(project: string): Promise<Result<string[]>> {
  const listed = await listTerminals([`project=${project}`]);
  return listed.ok ? ok(listedAddresses(listed.value)) : listed;
}

/** Ends a terminal and removes it from the core. `hc kill` waits for the end, also of one that ended already. */
async function endAndRemove(address: string): Promise<Outcome> {
  const ended = await core(["kill", address]);
  return ended.ok ? core(["rm", address]) : ended;
}

/**
 * Ends a project, once the person confirmed it: every session of it stops,
 * and its threads can no longer be resumed. `space` is the space that is its
 * own, which is closed. Its memory folder stays, and so does what Claude Code
 * keeps of each conversation.
 *
 * The core ends and removes each terminal of the project. A terminal of the
 * kit stays in the core after its end, with its labels, as the record of a
 * thread to resume: a project that is closed leaves none, so that a later
 * project of its name starts without a thread. Herdr ends the terminals of a
 * space it closes a moment later, and removes none.
 *
 * The terminals are listed before anything ends: when the core cannot list
 * them, nothing is closed. Each terminal is then ended and removed whatever
 * happens to the others, and the first failure is the one told.
 */
export async function closeProject(project: string, space: string | null): Promise<Outcome> {
  const terminals = await terminalsOf(project);
  if (!terminals.ok) return terminals;
  const closed = space ? runCommand("space.close", { id: space, confirmed: true }) : DONE;
  if (!closed.ok) return closed;
  const removed = await all(terminals.value.map(endAndRemove));
  const read = await readEndedThreads();
  return removed.ok ? read : removed;
}

/**
 * Takes a project apart and leaves its terminals running: they lose the
 * labels of this setup. The finished terminal of a thread keeps its labels:
 * they are all that brings the thread back, in a project of this name.
 */
export function ungroupProject(project: Project): Promise<Outcome> {
  const cleared = LABELS.map((name) => `${name}=`);
  return all(liveMembers(project).map((member) => label(member.address, cleared)));
}
