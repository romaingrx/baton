import { core } from "../../kit/host";
import { parseJson, type Raw } from "../../kit/parse";
import { DONE, type Outcome, type Result } from "../../kit/result";
import { endedAddresses, orderEnded, planEnded, recordAfter, RESOLVED, THREADS } from "../model/ended";
import { readEnded, saveEnded } from "./store";

/** What the core lists of the terminals that carry these labels, the finished ones too. */
export async function listTerminals(labels: readonly string[]): Promise<Result<unknown>> {
  const listed = await core(["ls", "--all", "--json", ...labels.flatMap((label) => ["--label", label])]);
  return listed.ok ? parseJson(listed.value) : listed;
}

/** One finished terminal, as the core has it now. A read that fails keeps what was known of it. */
async function readOne(address: string, known: Raw | undefined): Promise<Raw | null> {
  const got = await core(["get", address, "--json"]);
  return recordAfter(got.ok ? parseJson(got.value) : got, known);
}

/**
 * Reads the finished terminals of the threads from the core, and stores them
 * when they changed. Herdr gives a mod its live terminals only. A thread that
 * is resolved is read once. With `again`, each one is read, as after a change
 * to their labels.
 *
 * The resolved threads are listed after all the threads: `resolve.sh` sets
 * the label before it ends the terminal, so a terminal that the first list
 * has as finished is in the second one when it was resolved.
 */
export async function readEndedThreads(again = false): Promise<Outcome> {
  const threads = await listTerminals([THREADS]);
  if (!threads.ok) return threads;
  const resolved = await listTerminals([THREADS, RESOLVED]);
  if (!resolved.ok) return resolved;
  const known = readEnded();
  const records = new Map(known.map((record) => [String(record.address), record]));
  const plan = planEnded(endedAddresses(threads.value, resolved.value), known, again);
  const asked = await Promise.all(plan.ask.map((address) => readOne(address, records.get(address))));
  saveEnded(orderEnded([...plan.keep, ...asked.filter((record) => record !== null)]), known);
  return DONE;
}
