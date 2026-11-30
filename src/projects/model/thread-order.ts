import type { AgentInfo } from "herdr";
import { neighbor } from "../../kit/step";
import { GROUPS, type Group } from "./status";
import type { Thread } from "./threads";

export interface ThreadGroup {
  readonly id: Group;
  readonly label: string;
  readonly threads: readonly Thread[];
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

/**
 * The thread one step further in the order of the list, or one step back;
 * around the ends. A thread that is put away is stepped over. The step starts
 * at the thread that has the keyboard, else at the one the panel shows, `open`,
 * else before the first one. The thread with the keyboard comes first: a
 * thread in a pane of its own takes the keyboard and leaves the panel as it was.
 */
export function steppedThread(threads: readonly Thread[], open: string | null, step: 1 | -1): Thread | undefined {
  const order = groupThreads(threads)
    .flatMap((group) => group.threads)
    .filter((thread) => !thread.resolved);
  const typing = order.findIndex((thread) => thread.active);
  const at = typing >= 0 ? typing : order.findIndex((thread) => thread.key === open);
  return neighbor(order, at < 0 ? null : at, step);
}
