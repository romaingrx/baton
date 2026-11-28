import type { Status } from "herdr";
import type { PullStage } from "./pulls";

export type Group = "review" | "waiting" | "finished" | "working" | "landing" | "idle" | "resolved";

/** What a thread last told its orchestrator with `report.sh`. */
export type Reported = "done" | "review" | "needs-you";

export const GROUPS: readonly { readonly id: Group; readonly label: string }[] = [
  { id: "review", label: "Ready for review" },
  { id: "waiting", label: "Waiting on you" },
  { id: "finished", label: "Finished" },
  { id: "working", label: "Working" },
  { id: "landing", label: "Landing" },
  { id: "idle", label: "Idle" },
  { id: "resolved", label: "Resolved" },
];

const URGENCY: Readonly<Record<Status, number>> = { blocked: 3, done: 2, working: 1, idle: 0 };

function isStatus(word: unknown): word is Status {
  return typeof word === "string" && word in URGENCY;
}

/** Reads a status word from the core. An error needs the person, like a blocked agent. */
export function parseStatus(word: unknown): Status | null {
  if (word === "error") return "blocked";
  return isStatus(word) ? word : null;
}

export function parseReported(word: unknown): Reported | null {
  return word === "done" || word === "review" || word === "needs-you" ? word : null;
}

/**
 * A thread that asked for the person and ended its turn waits on them, though
 * its agent only says "done". Once it works again, its report is behind it.
 */
export function withReport(status: Status | null, reported: Reported | null): Status | null {
  return reported === "needs-you" && status !== "working" ? "blocked" : status;
}

export function mostUrgent(statuses: readonly (Status | null)[]): Status | null {
  let top: Status | null = null;
  for (const status of statuses) {
    if (status && (!top || URGENCY[status] > URGENCY[top])) top = status;
  }
  return top;
}

/** The status worth a mark on a project: idle says nothing there. */
export function attention(status: Status | null): Status | null {
  return status === "idle" ? null : status;
}

export function isBusy(status: Status | null): boolean {
  return status === "working" || status === "blocked";
}

/**
 * Whose move it is. An agent that waits or works says so itself. When it
 * rests, its pull request says more: one that is open for review is the
 * person's to read, one that lands needs nobody. "done" is a turn that ended
 * and that the person has not looked at yet: Herdr calls it idle once they have.
 */
export function groupOf(status: Status | null, resolved: boolean, pull: PullStage | null = null): Group {
  if (resolved) return "resolved";
  if (status === "blocked") return "waiting";
  if (status === "working") return "working";
  if (pull === "review") return "review";
  if (pull === "landing") return "landing";
  return status === "done" ? "finished" : "idle";
}

/** A session that waits on the person: its agent is blocked, and nobody put it away. */
export function isWaiting(session: { readonly status: Status | null; readonly resolved: boolean }): boolean {
  return groupOf(session.status, session.resolved) === "waiting";
}

/** The groups in which the next step is the person's: a pull request to read, a question to answer. */
const YOURS: readonly Group[] = ["review", "waiting"];

export function isYourMove(group: Group): boolean {
  return YOURS.includes(group);
}

export function groupLabel(group: Group): string {
  return GROUPS.find((candidate) => candidate.id === group)?.label ?? group;
}
