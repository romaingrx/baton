// The mod's shared keys. Each key has one owner here, which reads it with its
// parser and writes it: what is stored outlives the mod's code, so a value of
// another form is read as nothing rather than trusted.

import { setShared, shared } from "herdr";
import { MOD } from "../mod";
import type { Raw } from "../../kit/parse";
import { parseEnded } from "../model/ended";
import { parseOrder, renameInOrder } from "../model/projects";
import { parsePulls, type Pulls } from "../model/pulls";
import { parseViews, withRename, withView, type Views } from "../model/views";

/** The projects in the order the person dragged them into. */
const ORDER = `${MOD}.order`;
/** What each project had open in the panel. */
const VIEWS = `${MOD}.views`;
/** The pull requests of the threads, as the mod last read them. */
const PULLS = `${MOD}.pulls`;
/** The text of the layout file the app's copy of the layout was last made from. */
const APPLIED = `${MOD}.layout`;
/** The finished terminals of the threads whose session ended, as the mod last read them. */
const ENDED = `${MOD}.ended`;
/** The terminals of the threads that a step of the kit runs for now: written to make the copies draw, never read. */
const STEPPING = `${MOD}.stepping`;

export function readOrder(): string[] {
  return parseOrder(shared(ORDER));
}

export function saveOrder(order: readonly string[]): void {
  setShared(ORDER, order);
}

export function readViews(): Views {
  return parseViews(shared(VIEWS));
}

/** Records what a project has open in the panel: a thread, or null for its list. */
export function saveView(project: string, thread: string | null): void {
  const views = readViews();
  if ((views[project] ?? null) !== thread) setShared(VIEWS, withView(views, project, thread));
}

export function readPulls(): Pulls {
  return parsePulls(shared(PULLS));
}

/** Stores the pull requests when they changed: a write makes every copy of every mod draw again. */
export function savePulls(pulls: Pulls, known: Pulls): void {
  if (JSON.stringify(pulls) !== JSON.stringify(known)) setShared(PULLS, pulls);
}

export function readEnded(): Raw[] {
  return parseEnded(shared(ENDED));
}

/** Stores the finished terminals when they changed: a write makes every copy of every mod draw again. */
export function saveEnded(ended: readonly Raw[], known: readonly Raw[]): void {
  if (JSON.stringify(ended) !== JSON.stringify(known)) setShared(ENDED, ended);
}

/**
 * Tells every copy of the mod which threads a step runs for. A copy draws
 * again when a shared key changes: that is all this key is for. The set
 * itself is a value of the code (`thread-steps.ts`), which the copies share
 * and which starts empty with each load, so nothing reads the key back.
 */
export function publishStepping(terminals: readonly string[]): void {
  setShared(STEPPING, terminals);
}

/** Whether the app's copy of the layout was made from this text of the layout file. */
export function isApplied(base: string): boolean {
  return shared(APPLIED) === base;
}

export function saveApplied(base: string): void {
  setShared(APPLIED, base);
}

/** A project that got another name keeps its place in the list and the thread it had open. */
export function renameStored(from: string, to: string): void {
  saveOrder(renameInOrder(readOrder(), from, to));
  setShared(VIEWS, withRename(readViews(), from, to));
}
