// Work that goes on after the menu or the dialog that started it closed.
//
// Herdr drops what a copy of the mod still waits for when its overlay closes:
// the call that was sent runs, and nothing after it, with no error. So an
// overlay hands such work to the copy that stays, the project list's, which
// runs the commands of the mod.

import { actionOf } from "../../kit/commands";
import { runCommand } from "../../kit/host";
import { reportFailure, reportFailureOf } from "../../kit/notices";
import { fail, type Outcome } from "../../kit/result";
import { MOD } from "../mod";
import { HAND_OVER } from "../model/commands";
import { NOT_TAKEN, takeHanded, type Handed } from "../model/handed";

type Work = () => Promise<Outcome>;

/** The work that waits. The code of the mod is loaded once for all its copies, so they share this list. */
const waiting: Handed<Work>[] = [];

/**
 * Hands work to the copy that stays, and wakes it with a command. A failure
 * of the work is a notice with `failure` as its title.
 */
export function handOver(failure: string, work: Work): void {
  const handed = { failure, work, at: Date.now() };
  waiting.push(handed);
  const woken = runCommand(actionOf(MOD, HAND_OVER), {});
  if (woken.ok) return;
  waiting.splice(waiting.indexOf(handed), 1);
  reportFailure(failure, woken);
}

/** Runs the work that waits. The copy that runs the commands calls it. */
export function runHanded(): void {
  const { due, late } = takeHanded(waiting.splice(0), Date.now());
  for (const { failure } of late) reportFailure(failure, fail(NOT_TAKEN));
  for (const { failure, work } of due) reportFailureOf(failure, work);
}
