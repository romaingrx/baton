// Work that goes on after the menu or the dialog that started it closed.
//
// Herdr drops what a copy of the mod still waits for when its overlay closes:
// the call that was sent runs, and nothing after it, with no error. So an
// overlay hands such work to the copy that stays, the project list's, which
// runs the commands of the mod.

import { actionOf } from "../../kit/commands";
import { runCommand } from "../../kit/host";
import { reportFailure } from "../../kit/notices";
import { fail, settle, type Outcome } from "../../kit/result";
import { MOD } from "../mod";
import { HAND_OVER } from "../model/commands";
import { NOT_TAKEN, takeHanded, type Handed } from "../model/handed";

type Step = () => Promise<Outcome>;

/** Work that waits: its step, and how the overlay that handed it over learns its end. */
interface Work {
  readonly run: Step;
  readonly tell: (outcome: Outcome) => void;
}

/** The work that waits. The code of the mod is loaded once for all its copies, so they share this list. */
const waiting: Handed<Work>[] = [];

/** Ends handed work: a failure is a notice, and the overlay that handed it over gets the outcome. */
function end({ failure, work }: Handed<Work>, outcome: Outcome): void {
  reportFailure(failure, outcome);
  work.tell(outcome);
}

/**
 * Hands work to the copy that stays, and wakes it with a command. A failure
 * of the work is a notice with `failure` as its title. Gives how the work
 * ended, for an overlay that stays open meanwhile.
 */
export function handOver(failure: string, run: Step): Promise<Outcome> {
  return new Promise((tell) => {
    const handed = { failure, work: { run, tell }, at: Date.now() };
    waiting.push(handed);
    const woken = runCommand(actionOf(MOD, HAND_OVER), {});
    if (woken.ok) return;
    const place = waiting.indexOf(handed);
    // Work that is no longer in the list was taken: it runs, and tells its own end.
    if (place < 0) return;
    waiting.splice(place, 1);
    end(handed, woken);
  });
}

/**
 * Runs the work that waits. The copy that stays calls it on the command, and
 * on a timer: Herdr sends a command to a copy on show only, and a timer runs
 * for a hidden copy too. So work that got no command is taken in time.
 */
export function runHanded(): void {
  const { due, late } = takeHanded(waiting.splice(0), Date.now());
  for (const handed of late) end(handed, fail(NOT_TAKEN));
  for (const handed of due) void settle(handed.work.run).then((outcome) => end(handed, outcome));
}
