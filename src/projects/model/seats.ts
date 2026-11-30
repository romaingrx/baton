import type { PaneInfo, SpaceInfo, TabInfo } from "herdr";
import type { Snapshot } from "./snapshot";
import { machineOf, type Terminal } from "./terminal";

/** A tab that one session owns: Herdr's rename, close and settle apply to it. */
export interface OwnTab {
  readonly id: string;
  readonly space: string;
}

/** A session's folder and the git branch there, when it works in a repository folder of its own. */
export interface Checkout {
  readonly folder: string;
  readonly branch: string;
}

/** Where a session sits in the app: its pane, and its tab when it leads that tab. */
export interface Seat {
  readonly pane: PaneInfo;
  readonly home: { readonly tab: TabInfo; readonly space: SpaceInfo } | null;
}

/** A tab's first agent pane, else its first terminal pane. */
export function leadPanes(panes: readonly PaneInfo[]): Map<string, PaneInfo> {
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

/** The tab a session owns, as Herdr's commands name it. */
export function ownTab(seat: Seat | undefined): OwnTab | null {
  const home = seat?.home;
  return home ? { id: home.tab.id, space: home.space.id } : null;
}

/** When a session's status last changed: the tab it owns knows, else its terminal. */
export function changedAt(terminal: Terminal, seat: Seat | undefined): number | null {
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

export function checkout(seat: Seat | undefined, shared: ReadonlySet<string>): Checkout | null {
  const { cwd, branch } = seat?.pane ?? {};
  if (!seat || !cwd || !branch || shared.has(place(seat.pane) ?? "")) return null;
  return { folder: cwd, branch };
}

/** Where the sessions of a snapshot sit, and the folders they share. */
export interface Places {
  readonly seated: ReadonlyMap<string, Seat>;
  readonly shared: ReadonlySet<string>;
}

/** The places of each snapshot, worked out once: a render asks for the threads of every project. */
const placesOf = new WeakMap<Snapshot, Places>();

export function places(snapshot: Snapshot): Places {
  const known = placesOf.get(snapshot);
  if (known) return known;
  const found = { seated: seats(snapshot), shared: sharedFolders(snapshot) };
  placesOf.set(snapshot, found);
  return found;
}
