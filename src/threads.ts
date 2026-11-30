import type { AgentInfo, PaneInfo, SpaceInfo, Status, TabInfo } from "herdr";
import { sessionKit } from "./kit";
import { leadOf, LOCAL, threadsOf, type Project } from "./projects";
import { leadPull, refsOf, stackLabel, stackOf, type PullRef, type Pulls, type Stack } from "./pulls";
import { GROUPS, groupLabel, groupOf, isBusy, type Group } from "./status";
import { machineOf, type Terminal } from "./terminal";
import { joinParts, stripGlyph } from "./text";
import { age } from "./time";

/** What the app reports, read once per render. */
export interface Snapshot {
  readonly spaces: readonly SpaceInfo[];
  readonly panes: readonly PaneInfo[];
  readonly agents: readonly AgentInfo[];
  readonly terminals: readonly Terminal[];
  readonly pulls: Pulls;
  /** The address of the terminal that has the keyboard. */
  readonly focused: string | null;
}

/** A tab that one session owns: Herdr's rename, close and settle apply to it. */
export interface OwnTab {
  readonly id: string;
  readonly space: string;
}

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
  readonly checkout: { readonly folder: string; readonly branch: string } | null;
  /** The pull requests to ask for on its behalf: the ones it declared, else the one of its branch. */
  readonly refs: readonly PullRef[];
  /** Those pull requests as last read, the lowest of a stack first. */
  readonly pulls: Stack;
  /** Where a click shows it: in its own pane in the middle, or in the right panel. */
  readonly opens: "pane" | "panel";
  /** Whose move it is. */
  readonly group: Group;
}

export interface ThreadGroup {
  readonly id: Group;
  readonly label: string;
  readonly threads: readonly Thread[];
}

/** Where a session sits in the app: its pane, and its tab when it leads that tab. */
interface Seat {
  readonly pane: PaneInfo;
  readonly home: { readonly tab: TabInfo; readonly space: SpaceInfo } | null;
}

function note(terminal: Terminal): string | null {
  if (!terminal.activity || !isBusy(terminal.status)) return null;
  return stripGlyph(terminal.activity) || null;
}

/** A tab's first agent pane, else its first terminal pane. */
function leadPanes(panes: readonly PaneInfo[]): Map<string, PaneInfo> {
  const leads = new Map<string, PaneInfo>();
  for (const pane of panes) {
    if (!pane.terminal) continue;
    const current = leads.get(pane.tab);
    if (!current || (!current.program.agent && pane.program.agent)) leads.set(pane.tab, pane);
  }
  return leads;
}

function seats(snapshot: Snapshot): Map<string, Seat> {
  const leads = leadPanes(snapshot.panes);
  const homes = new Map(snapshot.spaces.flatMap((space) => space.tabs.map((tab) => [tab.id, { tab, space }] as const)));
  const seated = new Map<string, Seat>();
  for (const pane of snapshot.panes) {
    if (!pane.terminal) continue;
    const home = leads.get(pane.tab) === pane ? homes.get(pane.tab) : undefined;
    seated.set(pane.terminal, { pane, home: home ?? null });
  }
  return seated;
}

/** The name someone gave a session in Herdr: its pane's name, else the name of the tab it owns. */
function givenName(seat: Seat): string | null {
  if (seat.pane.name) return seat.pane.name;
  // Herdr names a new tab after the program it starts: that is not a name someone gave.
  const tab = seat.home?.tab;
  return tab?.named && tab.name !== seat.pane.program.name ? tab.name : null;
}

/** The name a session has by itself: the title its orchestrator gave it, then what the terminal says. */
function ownName(terminal: Terminal): string {
  return terminal.heading ?? terminal.name ?? (stripGlyph(terminal.title) || terminal.address);
}

/** The name of a session, for every place that shows one. A name given in Herdr wins. */
function sessionTitle(terminal: Terminal, seat: Seat | undefined): string {
  return (seat && givenName(seat)) ?? ownName(terminal);
}

/** The tab a session owns, as Herdr's commands name it. */
function ownTab(seat: Seat | undefined): OwnTab | null {
  const home = seat?.home;
  return home ? { id: home.tab.id, space: home.space.id } : null;
}

/** When a session's status last changed: the tab it owns knows, else its terminal. */
function changedAt(terminal: Terminal, seat: Seat | undefined): number | null {
  return seat?.home?.tab.changed_at ?? terminal.since;
}

/** A folder on a machine, as one word. */
function place(pane: PaneInfo): string | null {
  return pane.terminal && pane.cwd ? `${machineOf(pane.terminal) ?? ""}:${pane.cwd}` : null;
}

/**
 * The folders that more than one session of a project works in. The branch
 * there belongs to none of them. A plain shell in a thread's folder is no
 * such session.
 */
function sharedFolders(snapshot: Snapshot): ReadonlySet<string> {
  const sessions = new Set(
    snapshot.terminals.filter((terminal) => terminal.project).map((terminal) => terminal.address),
  );
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const pane of snapshot.panes) {
    const key = sessions.has(pane.terminal ?? "") ? place(pane) : null;
    if (key === null) continue;
    (seen.has(key) ? shared : seen).add(key);
  }
  return shared;
}

function checkout(seat: Seat | undefined, shared: ReadonlySet<string>): Thread["checkout"] {
  const { cwd, branch } = seat?.pane ?? {};
  if (!seat || !cwd || !branch || shared.has(place(seat.pane) ?? "")) return null;
  return { folder: cwd, branch };
}

/** How long a thread has been in its state. */
export function threadAge(thread: Thread, now: number): string | null {
  return thread.since === null ? null : age(now - thread.since);
}

/** The line under a thread's title: where it runs, a kit that is not the mod's, and its pull requests. */
export function threadDetail(thread: Thread): string | null {
  return joinParts([thread.aside, thread.kit, stackLabel(thread.pulls)]);
}

/** A thread's state, for a place that shows one thread. */
export interface ThreadSummary {
  /** Whose move it is, in words. */
  readonly state: string;
  /** For how long, then the line under its title. */
  readonly rest: string | null;
}

export function threadSummary(thread: Thread, now: number): ThreadSummary {
  return { state: groupLabel(thread.group), rest: joinParts([threadAge(thread, now), threadDetail(thread)]) };
}

/** Where the sessions of a snapshot sit, and the folders they share. */
interface Places {
  readonly seated: ReadonlyMap<string, Seat>;
  readonly shared: ReadonlySet<string>;
}

/** The places of each snapshot, worked out once: a render asks for the threads of every project. */
const placesOf = new WeakMap<Snapshot, Places>();

function places(snapshot: Snapshot): Places {
  const known = placesOf.get(snapshot);
  if (known) return known;
  const found = { seated: seats(snapshot), shared: sharedFolders(snapshot) };
  placesOf.set(snapshot, found);
  return found;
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
function ownerOf(projects: readonly Project[], address: string | null): Project | undefined {
  return projects.find((project) => project.members.some((member) => member.address === address));
}

/** The thread of a terminal, whatever project is on show. Undefined for a terminal that is no thread. */
export function threadAt(snapshot: Snapshot, projects: readonly Project[], address: string | null): Thread | undefined {
  const owner = ownerOf(projects, address);
  return owner && projectThreads(snapshot, owner).find((thread) => thread.key === address);
}

/** The terminal a click on a project goes to: its orchestrator, else its first session, when that one has a pane. */
export function projectHome(snapshot: Snapshot, project: Project): string | null {
  const { seated } = places(snapshot);
  return project.members.find((member) => seated.has(member.address))?.address ?? null;
}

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

/** The one that has been in its state longest comes first; one without a time comes last. */
export function longestFirst(a: { readonly since: number | null }, b: { readonly since: number | null }): number {
  return (a.since ?? Number.POSITIVE_INFINITY) - (b.since ?? Number.POSITIVE_INFINITY);
}

/** The groups whose threads the person takes in the order they came: they are a queue. */
const QUEUES: readonly Group[] = ["review", "waiting", "finished"];

/** The groups that have threads, in the order a person acts on them. */
export function groupThreads(threads: readonly Thread[]): ThreadGroup[] {
  return GROUPS.map((group) => {
    const members = threads.filter((thread) => thread.group === group.id);
    return { ...group, threads: QUEUES.includes(group.id) ? members.sort(longestFirst) : members };
  }).filter((group) => group.threads.length > 0);
}

/** Agent addresses in the order the list shows them; agents the list leaves out keep their order after. */
export function agentOrder(agents: readonly AgentInfo[], shown: readonly Thread[]): string[] {
  const place = new Map(shown.map((thread, index) => [thread.key, index]));
  const rank = (agent: AgentInfo) => place.get(agent.address) ?? Number.POSITIVE_INFINITY;
  return [...agents].sort((a, b) => rank(a) - rank(b)).map((agent) => agent.address);
}
