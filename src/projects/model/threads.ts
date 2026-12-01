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
  /** True when no session runs for it: it was resolved, or its Claude ended. Its terminal still says how to bring it back. */
  readonly ended: boolean;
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
  /** Where it shows: in its own pane in the middle, or in the right panel. Null for one whose terminal is finished: Herdr shows no such terminal. */
  readonly opens: "pane" | "panel" | null;
  /** Whose move it is. */
  readonly group: Group;
}

function note(terminal: Terminal): string | null {
  if (!terminal.activity || !isBusy(terminal.status)) return null;
  return stripGlyph(terminal.activity) || null;
}

/** Whether an agent runs there. A thread that ended can still carry the status of its last report. */
function runsAgent(terminal: Terminal): boolean {
  return !terminal.ended && (terminal.agent || terminal.status !== null);
}

/** Where a thread shows. `alone` is true for one with a pane and no orchestrator in the middle to open beside. */
function showsIn(terminal: Terminal, alone: boolean): Thread["opens"] {
  if (!terminal.live) return null;
  return alone ? "pane" : "panel";
}

/** What to say about a session's kit. One that ended says nothing: it gets the kit of the day it is resumed. */
function kitOf(terminal: Terminal): string | null {
  return terminal.ended ? null : sessionKit(terminal);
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
      agent: runsAgent(member),
      active: member.address === snapshot.focused,
      resolved: member.resolved,
      ended: member.ended,
      pane: seat?.pane.pane ?? null,
      tab: ownTab(seat),
      note: note(member),
      aside: spread ? (member.machine ?? LOCAL) : null,
      kit: kitOf(member),
      since: changedAt(member, seat),
      checkout: checkout(seat, shared),
      refs,
      pulls,
      opens: showsIn(member, seat !== undefined && !beside),
      group: groupOf(member.status, member.resolved, leadPull(pulls)?.stage),
    };
  });
}

/**
 * A step the person takes on a thread. To resolve it puts it away and ends
 * its session. To resume it brings back a session that ended. To reopen it
 * takes the mark from one that is resolved and still runs.
 */
export type Step = "resolve" | "resume" | "reopen";

/**
 * The steps a thread can take, the usual one first.
 * - One that ended is resumed. While it is not resolved, it can be put away.
 * - One that is resolved and still runs got only the mark, as from an
 *   orchestrator of an older kit: to resolve it once more ends its session.
 */
export function stepsOf(thread: Pick<Thread, "ended" | "resolved">): readonly [Step, ...Step[]] {
  if (thread.ended) return thread.resolved ? ["resume"] : ["resume", "resolve"];
  return thread.resolved ? ["resolve", "reopen"] : ["resolve"];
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
