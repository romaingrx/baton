// Work that goes on after the menu or the dialog that started it closed.
//
// Herdr drops what a copy of a mod still waits for when its overlay closes:
// the call that was sent runs, and nothing after it, with no error. So an
// overlay hands such work to a copy that stays, which a mod offers with
// `stay`. Each mod has its own bundle of this module, and Herdr runs them all
// with one `globalThis`: the desk is kept there, so the overlay of one mod
// reaches the copy of another. The rules of the desk are in `handed.ts`.

import { emptyDesk, hand, offer, stays, take, type Desk, type Step, type Wake } from "./handed";
import { reportFailure } from "./notices";
import { settle, type Outcome } from "./result";

declare global {
  /** The number is the version of `Desk`: a build that changes `Desk` or `Handed` takes the next one. */
  var batonHandOver1: Desk | undefined;
}

function desk(): Desk {
  return (globalThis.batonHandOver1 ??= emptyDesk());
}

/**
 * Offers a copy that stays: `wake` makes it call `runHanded` at once. Gives
 * what ends the offer, for when the copy goes: the work that it runs then
 * ends with `gone` as its failure.
 */
export function stay(wake: Wake, gone: string): () => void {
  return offer(desk(), wake, gone);
}

/** Whether a copy stays: handed work then goes on after the overlay that handed it over closed. */
export function someoneStays(): boolean {
  return stays(desk());
}

/** No overlay shows how the work ends: a failure is always a notice. */
const unseen = (): boolean => false;

/**
 * Hands work to the copy that stays, and wakes it. Gives how the work ended,
 * for an overlay that stays open meanwhile. A failure of the work is a notice
 * with `failure` as its title, unless `shown` says that an overlay shows it.
 * While no copy stays, the work runs here, and loses its end when this copy
 * closes.
 */
export function handOver(failure: string, step: Step, shown: () => boolean = unseen): Promise<Outcome> {
  return new Promise((resolve) => {
    const tell = (outcome: Outcome): void => {
      if (!shown()) reportFailure(failure, outcome);
      resolve(outcome);
    };
    if (!hand(desk(), { run: step, tell, at: Date.now() })) void settle(step).then(tell);
  });
}

/**
 * Runs the work that waits, in the copy that `wake` wakes. That copy calls it
 * when it is woken, and on a timer. `notTaken` is what the person reads of
 * work that waited too long.
 */
export function runHanded(wake: Wake, notTaken: string): void {
  take(desk(), wake, Date.now(), notTaken);
}
