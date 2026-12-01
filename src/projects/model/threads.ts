import type { Status } from "herdr";
import { stripGlyph } from "../../kit/text";
import { sessionKit } from "./agent-kit";
import { sessionTitle } from "./naming";
import { leadOf, LOCAL, threadsOf, type Project } from "./projects";
import { leadPull, refsOf, stackOf, type PullRef, type Stack } from "./pulls";
import { changedAt, checkout, ownTab, places, type Checkout, type OwnTab } from "./seats";
import type { Snapshot } from "./snapshot";
import { groupOf, isBusy, type Group } from "./status";
import type { Terminal } from "./terminal";

/** One row of the thread list: a session that does a project's work. */
export interface Thread {
  /** Its terminal's address. */
  readonly key: string;
  readonly project: string;
  readonly title: string;
  readonly status: Status | null;
  readonly agent: boolean;
  readonly active: boolean;
  readonly resolved: boolean;
  /** Its pane, when it has one. */
  readonly pane: string | null;
  /** The tab it owns, when it leads one. */
  readonly tab: OwnTab | null;
  /** What a working or blocked agent says it is doing. */
  readonly note: string | null;
  /** Where it runs, when its project is on more than one machine. */
  readonly aside: string | null;
  /** What to say about the kit its session started with, when that is not the mod's own. */
  readonly kit: string | null;
  /** When its status last changed, in ms since the epoch. */
  readonly since: number | null;
  /** Its folder and the git branch there, when it works in a repository folder of its own. */
  readonly checkout: Checkout | null;
  /** The pull requests to ask for on its behalf: the ones it declared, else the one of its branch. */
  readonly refs: readonly PullRef[];
  /** Those pull requests as last read, the lowest of a stack first. */
  readonly pulls: Stack;
  /** Where a click shows it: in its own pane in the middle, or in the right panel. */
  readonly opens: "pane" | "panel";
  /** Whose move it is. */
  readonly group: Group;
}

function note(terminal: Terminal): string | null {
  if (!terminal.activity || !isBusy(terminal.status)) return null;
  return stripGlyph(terminal.activity) || null;
}

/** The threads of a project. Its orchestrator is not one of them: it is the project's own session. */
export function projectThreads(snapshot: Snapshot, project: Project): Thread[] {
  const { seated, shared } = places(snapshot);
  const spread = project.machines.length > 1;
  // With the orchestrator in the middle, a thread opens beside it; without one, in its own pane.
  const lead = leadOf(project);
  const beside = lead !== undefined && seated.has(lead.address);
  return threadsOf(project).map((member) => {
    const seat = seated.get(member.address);
    const refs = refsOf(member.address, member.declared);
    const pulls = stackOf(refs, snapshot.pulls);
    return {
      key: member.address,
      project: project.name,
      title: sessionTitle(member, seat),
      status: member.status,
      agent: member.agent || member.status !== null,
      active: member.address === snapshot.focused,
      resolved: member.resolved,
      pane: seat?.pane.pane ?? null,
      tab: ownTab(seat),
      note: note(member),
      aside: spread ? (member.machine ?? LOCAL) : null,
      kit: sessionKit(member),
      since: changedAt(member, seat),
      checkout: checkout(seat, shared),
      refs,
      pulls,
      opens: seat && !beside ? "pane" : "panel",
      group: groupOf(member.status, member.resolved, leadPull(pulls)?.stage),
    };
  });
}

/** The project that a terminal is a session of. */
export function ownerOf(projects: readonly Project[], address: string | null): Project | undefined {
  return projects.find((project) => project.members.some((member) => member.address === address));
}

/** The thread of a terminal, whatever project is on show. Undefined for a terminal that is no thread. */
export function threadAt(snapshot: Snapshot, projects: readonly Project[], address: string | null): Thread | undefined {
  const owner = ownerOf(projects, address);
  return owner && projectThreads(snapshot, owner).find((thread) => thread.key === address);
}

/**
 * The thread that a command "on the open thread" is on: the one that has the
 * keyboard, else the one the panel shows, by its terminal `shown`. The one
 * with the keyboard comes first: without an orchestrator in the middle a
 * thread opens in a pane of its own, and the panel keeps another one.
 */
export function openThreadOf(
  snapshot: Snapshot,
  projects: readonly Project[],
  shown: string | null,
): Thread | undefined {
  return threadAt(snapshot, projects, snapshot.focused) ?? threadAt(snapshot, projects, shown);
}

/** The terminal a click on a project goes to: its orchestrator, else its first session, when that one has a pane. */
export function projectHome(snapshot: Snapshot, project: Project): string | null {
  const { seated } = places(snapshot);
  return project.members.find((member) => seated.has(member.address))?.address ?? null;
}
