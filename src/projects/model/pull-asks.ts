import { parseJson } from "../../kit/parse";
import { parsePull, refKey, type Pull, type PullRef } from "./pulls";
import type { Result } from "../../kit/result";
import { machineOf } from "./terminal";
import type { Thread } from "./threads";

/** One question for `gh`: which pull request to read, and where. */
export interface PullAsk {
  /** The key of the answer in the cache. */
  readonly key: string;
  /** What follows `gh pr view`: the URL, or nothing for the folder's branch. */
  readonly args: readonly string[];
  /** The folder to ask in. A URL needs none. */
  readonly cwd: string | null;
  /** The machine to ask on; null for this computer. */
  readonly on: string | null;
  /** The branch of the folder, for a question about it; null for a URL. */
  readonly branch: string | null;
  /** When the thread that asks last changed its status: an agent that opened a pull request has ended a turn since. */
  readonly since: number | null;
}

/** What `gh` says when there is no such pull request. Any other failure tells nothing about it. */
const NO_PULL = /no pull requests found|Could not resolve to a PullRequest/;

/** The question a reference of a thread makes. None for the branch of a thread that has no folder of its own. */
function askOf(thread: Thread, ref: PullRef): PullAsk | null {
  const where = { key: refKey(ref), on: machineOf(thread.key), since: thread.since };
  if (ref.kind === "declared") return { ...where, args: [ref.url], cwd: null, branch: null };
  const { checkout } = thread;
  return checkout ? { ...where, args: [], cwd: checkout.folder, branch: checkout.branch } : null;
}

/** What to ask `gh` for some threads: each pull request once, also when two threads name it. */
export function pullAsks(threads: readonly Thread[]): PullAsk[] {
  const asks = threads.flatMap((thread) => thread.refs.map((ref) => askOf(thread, ref)));
  const byKey = new Map(asks.filter((ask) => ask !== null).map((ask) => [ask.key, ask]));
  return [...byKey.values()];
}

/** What `gh pr view` said: a pull request, that there is none, or nothing, as when the machine is away. */
export type PullAnswer =
  | { readonly kind: "pull"; readonly pull: Pull }
  | { readonly kind: "none" }
  | { readonly kind: "unknown" };

export const UNKNOWN: PullAnswer = { kind: "unknown" };

/**
 * Reads what `gh pr view` printed. A failure that is not `gh` saying there is
 * no pull request, or an output that is no pull request, tells nothing.
 */
export function pullAnswer(printed: Result<string>): PullAnswer {
  if (!printed.ok) return NO_PULL.test(printed.error) ? { kind: "none" } : UNKNOWN;
  const read = parseJson(printed.value);
  const pull = read.ok ? parsePull(read.value) : null;
  return pull ? { kind: "pull", pull } : UNKNOWN;
}

/** The pull request to keep after an answer: the one read, none, or the one known before. */
export function afterAnswer(answer: PullAnswer, known: Pull | null): Pull | null {
  if (answer.kind === "pull") return answer.pull;
  return answer.kind === "none" ? null : known;
}

/** A question that `gh` last answered with no pull request: in which round, for which branch, and when its thread last changed. */
export interface Miss {
  readonly round: number;
  readonly branch: string | null;
  readonly since: number | null;
}

/** How many rounds a question that had no pull request waits before it is asked again. */
export const ASK_AGAIN_AFTER = 5;

/**
 * Whether a question goes to `gh` in this round. A merged pull request that a
 * thread declared stays merged. A question that had no pull request is asked
 * again once the folder is on another branch or its thread changed its status,
 * as an agent does when it ends the turn in which it opened one; else every
 * few rounds, as one can be opened from elsewhere.
 */
export function isDue(ask: PullAsk, known: Pull | null, miss: Miss | undefined, round: number): boolean {
  if (ask.branch === null && known?.stage === "merged") return false;
  if (miss === undefined || miss.branch !== ask.branch || miss.since !== ask.since) return true;
  return round - miss.round >= ASK_AGAIN_AFTER;
}
