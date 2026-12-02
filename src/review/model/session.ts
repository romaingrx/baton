import { DONE, fail, type Outcome, type Result } from "../../kit/result";
import type { BranchDiff } from "./diff";
import type { Discussion } from "./discussions";
import {
  duePosts,
  isEmpty,
  NO_DRAFT,
  reviewMessage,
  withNote,
  withPosted,
  type About,
  type Comment,
  type Draft,
  type Posting,
  type Written,
} from "./draft";
import type { Layer } from "../request";
import type { Target } from "./target";

/** What the review shows of a layer: its diff, and the open discussions of its pull request. */
export interface Contents {
  /** Null before a diff of the layer was read. */
  readonly diff: BranchDiff | null;
  readonly discussions: readonly Discussion[];
}

/** The contents of a layer that nothing was read of yet. */
export const NOTHING_READ: Contents = { diff: null, discussions: [] };

/**
 * How far the read of the layer on show is. Each read has a round, one more
 * than the read before it: an answer of an older round is dropped. The diff
 * and the discussions are read side by side, and each one shows as soon as it
 * is there. While a read goes on, or after it failed, what was read before
 * still shows.
 */
export type ReadState =
  | { readonly kind: "unread" }
  | {
      readonly kind: "reading";
      readonly round: number;
      /** What was read before this round. */
      readonly last: Contents;
      /** The answers of this round so far: null while one is still awaited. */
      readonly diff: Result<BranchDiff> | null;
      readonly discussions: Result<readonly Discussion[]> | null;
    }
  | {
      readonly kind: "read";
      readonly round: number;
      readonly diff: BranchDiff;
      readonly discussions: readonly Discussion[];
    }
  | { readonly kind: "failed"; readonly round: number; readonly why: string; readonly last: Contents };

export type Reading = Extract<ReadState, { kind: "reading" }>;

export const UNREAD: ReadState = { kind: "unread" };

/** The round of the last read; 0 before any. */
export function roundOf(state: ReadState): number {
  return state.kind === "unread" ? 0 : state.round;
}

/** A new read, of the next round. `last` shows until its answers come. */
export function startRead(state: ReadState, last: Contents): Reading {
  return { kind: "reading", round: roundOf(state) + 1, last, diff: null, discussions: null };
}

/** The value of an answer that came and was good, else what was there before. */
function valueOr<T>(answer: Result<T> | null, before: T): T {
  return answer?.ok ? answer.value : before;
}

/** Why a part of a read failed: the diff's reason first. */
function failureOf(reading: Reading): string | null {
  if (reading.diff?.ok === false) return reading.diff.error;
  return reading.discussions?.ok === false ? reading.discussions.error : null;
}

/** What the review shows now: what this read gave so far, else what was read before. */
export function contentsOf(state: ReadState): Contents {
  if (state.kind === "unread") return NOTHING_READ;
  if (state.kind === "failed") return state.last;
  if (state.kind === "read") return { diff: state.diff, discussions: state.discussions };
  return {
    diff: valueOr(state.diff, state.last.diff),
    discussions: valueOr(state.discussions, state.last.discussions),
  };
}

/** A read whose two answers came: it is read when both are good, else failed with the first reason. */
function ended(reading: Reading): ReadState {
  const { round, diff, discussions } = reading;
  if (!diff || !discussions) return reading;
  const failed = (why: string): ReadState => ({ kind: "failed", round, why, last: contentsOf(reading) });
  if (!diff.ok) return failed(diff.error);
  if (!discussions.ok) return failed(discussions.error);
  return { kind: "read", round, diff: diff.value, discussions: discussions.value };
}

/** The read with the answer for the diff. An answer of another round changes nothing. */
export function withDiff(state: ReadState, round: number, diff: Result<BranchDiff>): ReadState {
  if (state.kind !== "reading" || state.round !== round) return state;
  return ended({ ...state, diff });
}

/** The read with the answer for the discussions. An answer of another round changes nothing. */
export function withDiscussions(
  state: ReadState,
  round: number,
  discussions: Result<readonly Discussion[]>,
): ReadState {
  if (state.kind !== "reading" || state.round !== round) return state;
  return ended({ ...state, discussions });
}

/**
 * Whether the diff on show changed from one state to the next: another layer,
 * or the new diff of the same one. Rows built from the diff before are built
 * again.
 */
export function showsAnotherDiff(before: ReadState, after: ReadState): boolean {
  return contentsOf(before).diff !== contentsOf(after).diff;
}

/**
 * The read of `round` ended with a failure, for a reason of its own: what it
 * showed stays. A read of another round changes nothing.
 */
export function failedRead(state: ReadState, round: number, why: string): ReadState {
  if (state.kind === "unread" || state.round !== round) return state;
  return { kind: "failed", round, why, last: contentsOf(state) };
}

export function isReading(state: ReadState): boolean {
  return state.kind === "reading";
}

/** Why the last read failed, also while its other part is still read. Null when nothing failed. */
export function readFailure(state: ReadState): string | null {
  if (state.kind === "failed") return state.why;
  return state.kind === "reading" ? failureOf(state) : null;
}

/** The key that what was read of a layer is kept under: its URL. The folder of a branch without one has its own. */
export function layerKey(layer: Layer | null): string {
  return layer?.url ?? "";
}

/** What was read last of a layer, to show while it is read again. */
export function lastRead(kept: ReadonlyMap<string, Contents>, layer: Layer | null): Contents {
  return kept.get(layerKey(layer)) ?? NOTHING_READ;
}

/** What the review says while it has no file, where the diff would be. Before the first diff, it says why the read failed. */
export function emptyText(state: ReadState): string {
  const { diff } = contentsOf(state);
  const why = readFailure(state);
  if (why !== null && !diff) return why;
  if (!diff) return isReading(state) ? "Reading the branch…" : "No branch to review.";
  return `Nothing changed against ${diff.base}.`;
}

/** How far the send of the review is. */
export type SendState =
  | { readonly kind: "idle" }
  | { readonly kind: "sending" }
  | { readonly kind: "failed"; readonly why: string };

export const NOT_SENT: SendState = { kind: "idle" };
export const SENDING: SendState = { kind: "sending" };

export function sendFailed(why: string): SendState {
  return { kind: "failed", why };
}

/**
 * What the foot says went wrong: the last Send, else the read once a diff
 * shows (before, the file list says it), else a file whose rows could not be
 * built. Null when nothing did.
 */
export function footError(read: ReadState, broken: string | null, send: SendState): string | null {
  if (send.kind === "failed") return send.why;
  const why = contentsOf(read).diff ? readFailure(read) : null;
  return why ?? broken;
}

/** What Send says it does: how many comments go to the thread, and how many of them to GitHub too. */
export function sendLabel(draft: Draft, send: SendState): string {
  if (send.kind === "sending") return "Sending…";
  const comments = draft.comments.length;
  const replies = duePosts(draft).length;
  if (comments === 0) return "Send review";
  return replies > 0 ? `Send review · ${comments} · ${replies} to GitHub` : `Send review · ${comments}`;
}

/** Send takes no click while a send goes on, or while there is nothing to send: no comment, and no note typed. */
export function sendDisabled(draft: Draft, note: string, send: SendState): boolean {
  return send.kind === "sending" || isEmpty(withNote(draft, note));
}

/** What a button of the composer does. */
export type ComposerAction =
  | { readonly kind: "delete" }
  | { readonly kind: "address" }
  | { readonly kind: "cancel" }
  /** Keeps what is typed, with where it posts. */
  | { readonly kind: "keep"; readonly post: Posting };

export interface ComposerButton {
  readonly id: string;
  readonly label: string;
  readonly primary: boolean;
  readonly action: ComposerAction;
}

const DELETE: ComposerButton = { id: "review-delete", label: "Delete", primary: false, action: { kind: "delete" } };
const ADDRESS: ComposerButton = {
  id: "review-address",
  label: "Ask to address it",
  primary: false,
  action: { kind: "address" },
};
const CANCEL: ComposerButton = { id: "review-cancel", label: "Cancel", primary: false, action: { kind: "cancel" } };

function keep(label: string, post: Posting, primary: boolean): ComposerButton {
  return { id: `review-keep-${post}`, label, primary, action: { kind: "keep", post } };
}

/** The buttons under the comment being written, from the left. */
export function composerButtons(target: Pick<Target, "written" | "about">): ComposerButton[] {
  const first = target.written ? [DELETE] : [];
  // On a line with a discussion, the person says where the answer goes: nothing is posted without that click.
  // An answer that is posted already has nowhere else to go.
  if (target.about && target.about.post !== "done") {
    const ask = target.written ? [] : [ADDRESS];
    return [...ask, ...first, CANCEL, keep("To the thread only", "none", false), keep("Reply on GitHub", "due", true)];
  }
  return [...first, CANCEL, keep(target.written ? "Save" : "Comment", "none", true)];
}

/**
 * What a comment answers: the discussion it was kept with, else the one on its
 * line now. A comment keeps what it answers when the discussions could not be
 * read, or when its discussion was settled meanwhile: it may be posted there
 * already.
 */
export function answerOf(stored: Comment | undefined, live: About | null): About | null {
  return stored?.about ?? live;
}

/**
 * What a written comment answers once the person moved it to other lines: the
 * discussion on its new lines. It keeps what it was kept with while that is
 * the same discussion, or when it is posted already: it is on GitHub, wherever
 * it is in the draft.
 */
export function movedAnswer(stored: Comment | undefined, live: About | null): About | null {
  const kept = stored?.about;
  if (kept?.post === "done") return kept;
  return kept && kept.discussion === live?.discussion ? kept : live;
}

/**
 * Where an answer posts once it is kept. Without a choice (another line is
 * picked, the dialog closes), it goes where it went before: never to GitHub
 * by itself. An answer that is posted already stays posted, whatever is chosen:
 * it is on GitHub, and a second "Reply on GitHub" would post it twice.
 */
export function postingOf(stored: Comment | undefined, chosen: Posting | undefined): Posting {
  const before = stored?.about?.post ?? "none";
  return before === "done" ? before : (chosen ?? before);
}

/**
 * The comment to keep from what the person typed on the open lines. `stored`
 * is the comment those lines had in the draft, `chosen` where the person said
 * the answer goes, if they did.
 */
export function keptComment(
  target: Pick<Target, "code" | "about">,
  body: string,
  stored: Comment | undefined,
  chosen?: Posting,
): Written {
  const about = answerOf(stored, target.about);
  return { code: target.code, body, about: about && { ...about, post: postingOf(stored, chosen) } };
}

/** What a send needs from the world: the draft it sends, GitHub, and the thread. */
export interface Courier {
  readonly read: () => Draft;
  readonly save: (draft: Draft) => void;
  /** Posts an answer as a reply in its discussion on GitHub. */
  readonly post: (layer: Layer, about: About, body: string) => Promise<Outcome>;
  /** Types the message into the thread. */
  readonly send: (message: string) => Promise<Outcome>;
}

/**
 * Posts the answers that are replies on GitHub, one by one, up to the first
 * one that fails. Each is marked once it is there, so a second try posts
 * none twice.
 */
export async function postReplies(courier: Courier, layer: Layer | null): Promise<Outcome> {
  for (const comment of duePosts(courier.read())) {
    // An answer is in a discussion, and a discussion is of the pull request under review.
    if (!comment.about || !layer) continue;
    const posted = await courier.post(layer, comment.about, comment.body);
    if (!posted.ok) return posted;
    courier.save(withPosted(courier.read(), comment));
  }
  return DONE;
}

/**
 * Sends a draft: its replies to GitHub, then one message to the thread.
 * GitHub comes first: when a reply fails, the thread has no message yet, and
 * another Send goes on from there. Once the thread has the message, the draft
 * is gone: a send can end after the review that started it closed.
 */
export async function sendReview(courier: Courier, layer: Layer | null, paths: readonly string[]): Promise<Outcome> {
  const posted = await postReplies(courier, layer);
  if (!posted.ok) {
    return fail(`${posted.error}. Nothing went to the thread: send again, or keep that answer for the thread only.`);
  }
  const told = await courier.send(reviewMessage(courier.read(), paths, layer));
  if (told.ok) courier.save(NO_DRAFT);
  return told;
}
