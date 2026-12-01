import { asRecord, isRecord, text, type Raw } from "../../kit/parse";
import type { Result } from "../../kit/result";
import { machineOf, THREAD_ROLE } from "./terminal";

// The threads whose terminal is finished. Herdr gives a mod its live
// terminals only, so the mod asks the core for the finished ones of threads
// and keeps what it read: a finished terminal changes only when someone sets
// a label on it, or removes it.

/** The label of a thread's terminal, as `hc ls --label` takes it. */
export const THREADS = `role=${THREAD_ROLE}`;
/** The label of a thread that is put away. `resolve.sh` sets it before it ends the terminal. */
export const RESOLVED = "resolved=true";

/** The fields of a terminal that the mod reads, as `hc get` gives them. */
const KEPT: readonly string[] = ["address", "name", "state", "labels", "turn", "status_ms", "created_ms"];

function isFinished(raw: Raw): boolean {
  return text(raw.address) !== null && raw.state === "finished";
}

function addressOf(raw: Raw): string {
  return String(raw.address);
}

/** The terminals in what `hc ls --json` printed. */
function listedTerminals(listed: unknown): Raw[] {
  const { terminals } = asRecord(listed);
  return Array.isArray(terminals) ? terminals.filter(isRecord).filter((raw) => text(raw.address) !== null) : [];
}

/** The addresses of the terminals in what `hc ls --all --json` printed: the live ones and the finished ones. */
export function listedAddresses(listed: unknown): string[] {
  return listedTerminals(listed).map(addressOf);
}

/**
 * The finished terminals of the threads that can come back, from two lists
 * of `hc ls --all --json`: every thread, and the resolved ones. One that was
 * killed and is not resolved is one that the person closed, with its tab:
 * that thread is gone, as it was before a finished terminal counted.
 */
export function endedAddresses(threads: unknown, resolved: unknown): string[] {
  const putAway = new Set(listedAddresses(resolved));
  return listedTerminals(threads)
    .filter(isFinished)
    .filter((terminal) => putAway.has(addressOf(terminal)) || terminal.reason !== "killed")
    .map(addressOf);
}

/** What to keep of a finished terminal that `hc get` printed. Null for anything else. */
export function endedRecord(got: unknown): Raw | null {
  const raw = asRecord(got);
  if (!isFinished(raw)) return null;
  return Object.fromEntries(KEPT.filter((field) => field in raw).map((field) => [field, raw[field]]));
}

/**
 * The record of a finished terminal after `hc get` was asked for it. A read
 * that failed tells nothing, as when its machine is away: what was known of
 * the terminal stays, since `hc ls` still lists it.
 */
export function recordAfter(got: Result<unknown>, known: Raw | undefined): Raw | null {
  return got.ok ? endedRecord(got.value) : (known ?? null);
}

/** Reads the stored records; what is no finished terminal is dropped. */
export function parseEnded(value: unknown): Raw[] {
  return Array.isArray(value) ? value.filter(isRecord).filter(isFinished) : [];
}

/** What a read of the finished terminals does: the records to keep as they are, and the addresses to ask the core for. */
export interface EndedPlan {
  readonly keep: readonly Raw[];
  readonly ask: readonly string[];
}

/**
 * Which finished terminals to read again. One that is resolved is read once:
 * a thread that was put away costs no read after that. One that is not can
 * still be resolved, by the orchestrator, so it is read at each read. With
 * `again`, all of them are read, as after a change to their labels.
 */
export function planEnded(listed: readonly string[], known: readonly Raw[], again: boolean): EndedPlan {
  const there = new Set(listed);
  const settled = (record: Raw): boolean => asRecord(record.labels).resolved === "true";
  const keep = again ? [] : known.filter((record) => there.has(addressOf(record)) && settled(record));
  const kept = new Set(keep.map(addressOf));
  return { keep, ask: listed.filter((address) => !kept.has(address)) };
}

/** A terminal's name on its machine, as one word. The core gives a name to one live terminal of a machine. */
function nameKey(raw: Raw): string | null {
  const name = text(raw.name);
  return name === null ? null : `${machineOf(addressOf(raw)) ?? ""}:${name}`;
}

/**
 * Every terminal the mod draws from: the live ones that Herdr gives, then the
 * finished ones it read. A record is behind, and left out, when its address
 * is live, or when a live terminal on its machine has its name: a thread
 * that is resumed keeps its name, and its old terminal goes a moment after
 * the new one starts.
 */
export function withEnded(live: readonly Raw[], ended: readonly Raw[]): Raw[] {
  const addresses = new Set(live.map((terminal) => terminal.address));
  const names = new Set(live.map(nameKey).filter((name) => name !== null));
  const named = (record: Raw): boolean => names.has(nameKey(record) ?? "");
  const behind = (record: Raw): boolean => addresses.has(record.address) || named(record);
  return [...live, ...ended.filter((record) => !behind(record))];
}

/** The records in the order of their addresses, so that two reads of the same terminals give the same list. */
export function orderEnded(records: readonly Raw[]): Raw[] {
  return [...records].sort((a, b) => addressOf(a).localeCompare(addressOf(b)));
}

/** Some terminals, as one word: when it changes, one of them started or ended. */
export function liveKey(addresses: readonly string[]): string {
  return [...addresses].sort().join(" ");
}
