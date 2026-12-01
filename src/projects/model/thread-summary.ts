import { joinParts } from "../../kit/text";
import { age } from "../../kit/time";
import { stackLabel } from "./pulls";
import { groupLabel } from "./status";
import type { Thread } from "./threads";

/** How long a thread has been in its state. */
export function threadAge(thread: Thread, now: number): string | null {
  return thread.since === null ? null : age(now - thread.since);
}

/**
 * What to say of a thread's session where its group does not: one that ended
 * and is not resolved, and one that is resolved and runs on.
 */
export function sessionMark(thread: Pick<Thread, "ended" | "resolved">): string | null {
  if (thread.ended) return thread.resolved ? null : "ended";
  return thread.resolved ? "still running" : null;
}

/** The line under a thread's title: where it runs, a kit that is not the mod's, its session, and its pull requests. */
export function threadDetail(thread: Thread): string | null {
  return joinParts([thread.aside, thread.kit, sessionMark(thread), stackLabel(thread.pulls)]);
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
