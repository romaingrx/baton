// The steps that the person takes on a thread from its row, its header or a
// key: to resolve it, to resume it, or to open again one that is resolved
// and runs.

import { reportFailure } from "../../kit/notices";
import { DONE, settle, type Outcome } from "../../kit/result";
import { shownThread } from "../model/layout-tree";
import { stepsOf, type Step, type Thread } from "../model/threads";
import { resolveThread, resumeThread } from "./agent";
import { readEndedThreads } from "./ended-reader";
import { label } from "./lifecycle";
import { leaveThread, showResumed } from "./navigation";
import { readPanel } from "./panel";
import { readScene } from "./snapshot";
import { publishStepping } from "./store";

/** What the person reads when a step fails. */
const FAILURE: Readonly<Record<Step, string>> = {
  resolve: "Could not resolve the thread",
  resume: "Could not resume the thread",
  reopen: "Could not open the thread again",
};

/**
 * The threads that a step runs for now, by their terminals. The code of the
 * mod is loaded once for all its copies, so they share this set, and a load
 * of the mod starts with none.
 */
const stepping = new Set<string>();

/** Says whether a step runs for a terminal, and makes every copy of the mod draw again. */
function mark(terminal: string, runs: boolean): void {
  if (runs) stepping.add(terminal);
  else stepping.delete(terminal);
  publishStepping([...stepping]);
}

/** True while a step runs for the thread: the kit takes seconds to end or to start a session. */
export function isStepping(thread: Thread): boolean {
  return stepping.has(thread.key);
}

/**
 * The session of a resumed thread is in a new terminal: the panel shows that
 * one. `typing` says that the keyboard was in the terminal that ended.
 */
async function resume(thread: Thread, typing: boolean): Promise<Outcome> {
  const resumed = await resumeThread(thread.key);
  return resumed.ok ? showResumed(thread, resumed.value, typing) : resumed;
}

function run(step: Step, thread: Thread, typing: boolean): Promise<Outcome> {
  if (step === "resolve") return resolveThread(thread.key);
  if (step === "resume") return resume(thread, typing);
  // The `resolved` label is the one record of a thread that is put away: `threads.sh` reads it.
  return label(thread.key, ["resolved="]);
}

/**
 * Takes a step of a thread, once: a click that comes while a step runs for
 * it does nothing. A failure is a notice. A step that ends or starts a
 * session changes which terminals are finished, so they are read again. The
 * thread keeps its mark until then: from the end of its terminal to that
 * read it is in no list.
 */
export async function takeStep(thread: Thread, step: Step): Promise<void> {
  if (stepping.has(thread.key)) return;
  const typing = readScene().snapshot.focused === thread.key;
  mark(thread.key, true);
  const outcome = await settle(() => run(step, thread, typing));
  reportFailure(FAILURE[step], outcome);
  const read = step === "reopen" ? DONE : await settle(() => readEndedThreads());
  mark(thread.key, false);
  reportFailure("Could not read the threads that ended", read);
}

/**
 * Takes a step of an open thread. When the panel shows it, the panel then
 * goes back to the list: the person is done with it for now. A thread that
 * is resumed stays, and the panel shows its new terminal. A thread in a pane
 * of its own leaves the panel as it is, with whatever it shows.
 */
export function stepOpen(thread: Thread, step: Step): void {
  void takeStep(thread, step);
  if (step !== "resume" && shownThread(readPanel()) === thread.key) leaveThread();
}

/**
 * Takes the usual step of the open thread, for its key: puts it away and
 * ends its session, or brings back one whose session ended.
 *
 * While a step runs, the key does nothing. The thread it was pressed for is
 * on its way out of the list, so "the open thread" is another one by then:
 * a second press would end the session of the thread that the panel shows.
 */
export function settleThread(thread: Thread): void {
  if (stepping.size > 0) return;
  stepOpen(thread, stepsOf(thread)[0]);
}
