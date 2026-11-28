import type { Status } from "herdr";
import { sessionKit } from "./kit";
import { leadOf, type Project } from "./projects";
import { attention, groupOf, isYourMove, mostUrgent, type Group } from "./status";
import { joinParts } from "./text";

/** The line under a project's name, in the two tones it is drawn in. */
export interface Detail {
  /** What in the project is the person's move: who waits on them, and what is theirs to review. */
  readonly yours: string | null;
  /** What needs nobody: who finished and who works, else how many threads the project has. */
  readonly rest: string | null;
}

/** One row of the project list. */
export interface Entry {
  readonly id: string;
  readonly name: string;
  /** Where the project runs when that is not this computer, and a kit of its orchestrator that is not the mod's. */
  readonly aside: string | null;
  readonly detail: Detail;
  /** True for a project with no open thread and no orchestrator that waits. */
  readonly quiet: boolean;
  /** The most urgent state of its sessions that are not put away. */
  readonly status: Status | null;
  readonly selected: boolean;
}

function count(amount: number, noun: string): string {
  return `${amount} ${noun}${amount === 1 ? "" : "s"}`;
}

function place(project: Project, offline: boolean): string | null {
  const [machine] = project.machines;
  const where = project.machines.length > 1 ? count(project.machines.length, "machine") : (machine ?? null);
  // The orchestrator is the session that lives longest, and the one that starts the threads.
  const lead = leadOf(project);
  const kit = lead ? sessionKit(lead) : null;
  return joinParts([where, offline ? "offline" : null, kit]);
}

/** The groups a project's row counts, in the order it names them. */
const COUNTED: readonly { readonly group: Group; readonly words: string }[] = [
  { group: "review", words: "to review" },
  { group: "waiting", words: "waiting" },
  { group: "finished", words: "finished" },
  { group: "working", words: "working" },
];

/** How many threads each counted group has: of the groups that are the person's move, or of the others. */
function tally(open: readonly Group[], yours: boolean): string[] {
  return COUNTED.filter(({ group }) => isYourMove(group) === yours)
    .map(({ group, words }) => ({ amount: open.filter((candidate) => candidate === group).length, words }))
    .filter(({ amount }) => amount > 0)
    .map(({ amount, words }) => `${amount} ${words}`);
}

function detail(project: Project, open: readonly Group[]): Detail {
  const lead = leadOf(project);
  const waits = lead && groupOf(lead.status, lead.resolved) === "waiting" ? "orchestrator waits" : null;
  const yours = joinParts([waits, ...tally(open, true)]);
  const rest = joinParts(tally(open, false));
  if (yours !== null || rest !== null) return { yours, rest };
  return { yours, rest: open.length > 0 ? count(open.length, "thread") : "No thread" };
}

/** What a row is drawn from, beside the project itself. */
export interface EntryContext {
  readonly selected: boolean;
  /** True when a machine the project runs on cannot be reached: what the row shows is then old. */
  readonly offline: boolean;
  /** Whose move each thread of the project is. */
  readonly groups: readonly Group[];
}

export function projectEntry(project: Project, { selected, offline, groups }: EntryContext): Entry {
  const open = groups.filter((group) => group !== "resolved");
  const line = detail(project, open);
  const live = project.members.filter((member) => !member.resolved);
  return {
    id: `project-${project.name}`,
    name: project.name,
    aside: place(project, offline),
    detail: line,
    quiet: open.length === 0 && line.yours === null,
    status: attention(mostUrgent(live.map((member) => member.status))),
    selected,
  };
}
