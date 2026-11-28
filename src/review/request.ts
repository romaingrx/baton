import { isPullUrl } from "../kit/github";
import { asRecord, isRecord, text } from "../kit/parse";

/** A folder on a machine: where the review reads git, and asks GitHub. Null names this computer. */
export interface Place {
  readonly folder: string;
  readonly machine: string | null;
}

/** A pull request that the review can show: one layer of a stack. */
export interface Layer {
  readonly number: number;
  readonly url: string;
  readonly title: string;
  /** Where it stands, in words: "in review". */
  readonly state: string;
  /** The branch it merges into. */
  readonly base: string;
  /** Its own branch. */
  readonly head: string;
}

/** Who gets the review when it is sent: a terminal, and the program that types the message into it. */
export interface Recipient {
  readonly terminal: string;
  /**
   * The program and its first arguments: the message is the last argument.
   * Null types it with `hc send <terminal>`.
   */
  readonly command: readonly string[] | null;
}

/** All that a review needs from whoever opens it. */
export interface ReviewRequest {
  /** What the review is of, for its head: the name of a thread. */
  readonly title: string;
  readonly place: Place;
  /** The branch the folder is on. */
  readonly branch: string;
  /** The pull requests of the branch, the lowest of a stack first. None reviews the folder against the main branch. */
  readonly layers: readonly Layer[];
  /** The number of the layer to show first. */
  readonly opens: number | null;
  readonly sendTo: Recipient;
}

function parseLayer(value: unknown): Layer | null {
  if (!isRecord(value) || typeof value.number !== "number") return null;
  const url = text(value.url);
  const title = text(value.title);
  const state = text(value.state);
  const base = text(value.base);
  const head = text(value.head);
  if (!url || !isPullUrl(url) || !title || !state || !base || !head) return null;
  return { number: value.number, url, title, state, base, head };
}

function parseStrings(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const strings = value.filter((word): word is string => typeof word === "string" && word !== "");
  return strings.length === value.length ? strings : null;
}

function parseRecipient(value: unknown): Recipient | null {
  const raw = asRecord(value);
  const terminal = text(raw.terminal);
  return terminal ? { terminal, command: parseStrings(raw.command) } : null;
}

function parsePlace(value: unknown): Place | null {
  const raw = asRecord(value);
  const folder = text(raw.folder);
  return folder?.startsWith("/") ? { folder, machine: text(raw.machine) } : null;
}

/** Reads the props a review was opened with; null when one of its parts is missing. A layer that is not one is dropped. */
export function parseRequest(value: unknown): ReviewRequest | null {
  const raw = asRecord(value);
  const title = text(raw.title);
  const place = parsePlace(raw.place);
  const branch = text(raw.branch);
  const sendTo = parseRecipient(raw.sendTo);
  if (!title || !place || !branch || !sendTo) return null;
  const layers = Array.isArray(raw.layers) ? raw.layers.map(parseLayer).filter((layer) => layer !== null) : [];
  const opens = typeof raw.opens === "number" ? raw.opens : null;
  return { title, place, branch, layers, opens, sendTo };
}
