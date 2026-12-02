// Where the keyboard is in the thread list: on the row of a thread, or on the
// heading of a group that is folded.

import type { ThreadGroup } from "./thread-order";
import type { Thread } from "./threads";

/** A place of the list that the keyboard stops on, from the top. */
export type Stop =
  | { readonly kind: "thread"; readonly key: string; readonly thread: Thread }
  /** A folded group: its threads do not show, so its heading stands for them. */
  | { readonly kind: "group"; readonly key: string; readonly id: string };

/** The key of the stop on a thread's row. */
export function threadStopKey(thread: Thread): string {
  return `thread:${thread.key}`;
}

/** The key of the stop on the heading of a folded group. */
export function groupStopKey(id: string): string {
  return `group:${id}`;
}

function threadStop(thread: Thread): Stop {
  return { kind: "thread", key: threadStopKey(thread), thread };
}

/**
 * The stops of the list, in the order it shows them: each thread of an open
 * group, and the heading of each folded one. The keyboard reaches every
 * thread: one in a folded group after its group is opened from its heading.
 */
export function stopsOf(groups: readonly ThreadGroup[], folded: ReadonlySet<string>): Stop[] {
  return groups.flatMap((group): Stop[] =>
    folded.has(group.id)
      ? [{ kind: "group", key: groupStopKey(group.id), id: group.id }]
      : group.threads.map(threadStop),
  );
}

/** The stop of a thread, by the thread's terminal: where the keyboard lands when it comes from that thread. */
export function stopOfThread(stops: readonly Stop[], terminal: string | null): string | null {
  return stops.find((stop) => stop.kind === "thread" && stop.thread.key === terminal)?.key ?? null;
}

/**
 * The stop that the keyboard is on, given the one it was on and that one's
 * place from the top: that one while it is still in the list, else the one
 * now at its place, else the last one. A list changes under the keyboard: a
 * thread that is resolved leaves its group, and the next row comes up.
 */
export function stopAt(stops: readonly Stop[], cursor: string | null, place = 0): Stop | null {
  return stops.find((stop) => stop.key === cursor) ?? stops[place] ?? stops.at(-1) ?? null;
}

/** The stop one step down the list, or up; at an end, the same one. */
export function steppedStop(stops: readonly Stop[], cursor: string | null, step: 1 | -1): Stop | null {
  const at = stops.findIndex((stop) => stop.key === cursor);
  if (at < 0) return stops[0] ?? null;
  return stops[at + step] ?? stops[at] ?? null;
}

/**
 * The place of a stop among the children of the list as it is drawn, from 0:
 * each group is its heading, then its threads while it is open. The list
 * scrolls to that child.
 */
export function childOf(groups: readonly ThreadGroup[], folded: ReadonlySet<string>, cursor: string): number | null {
  let place = 0;
  for (const group of groups) {
    const stops = stopsOf([group], folded);
    const at = stops.findIndex((stop) => stop.key === cursor);
    // The heading is the child of a folded group's stop; the threads of an open group come after their heading.
    if (at >= 0) return folded.has(group.id) ? place : place + 1 + at;
    place += folded.has(group.id) ? 1 : 1 + group.threads.length;
  }
  return null;
}

/**
 * The stop of a group's first thread once the group is opened from its
 * heading: the keyboard goes on where the heading was.
 */
export function stopInGroup(groups: readonly ThreadGroup[], id: string): string | null {
  const [first] = groups.find((group) => group.id === id)?.threads ?? [];
  return first ? threadStopKey(first) : null;
}

/**
 * The stop of the keyboard once a group is folded: the heading of that
 * group when the keyboard was on one of its threads, else where it was.
 */
export function stopAfterFold(groups: readonly ThreadGroup[], id: string, cursor: string | null): string | null {
  const threads = groups.find((group) => group.id === id)?.threads ?? [];
  return threads.some((thread) => threadStopKey(thread) === cursor) ? groupStopKey(id) : cursor;
}
