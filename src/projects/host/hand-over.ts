// The project list's copy is the one that stays: it takes the work that an
// overlay handed over (`src/kit/hand-over.ts`), of this mod and of the review.

import type { AsyncContext } from "gpui-kit";
import { actionOf } from "../../kit/commands";
import { runHanded, stay } from "../../kit/hand-over";
import { TAKEN_WITHIN, type Wake } from "../../kit/handed";
import { runCommand } from "../../kit/host";
import { MOD } from "../mod";
import { HAND_OVER } from "../model/commands";

/** What the person reads of work that waited too long. */
const NOT_TAKEN = "The project list did not take the step in time. Show the project list, then try again.";

/** What the person reads of work that this copy ran when it went. */
const GONE = "The project list closed before the step ended. Check what the step did, then try again.";

/** Wakes the copy that stays, with a command of the mod. The copies of one build share it. */
const wake: Wake = () => runCommand(actionOf(MOD, HAND_OVER), {});

/** Runs the work that waits for this copy. */
export function takeHandedWork(): void {
  runHanded(wake, NOT_TAKEN);
}

/**
 * Offers this copy as the one that stays. A command of the mod wakes it.
 * Herdr sends a command to a copy on show only, and a timer runs for a hidden
 * copy too: so work that got no command is taken on a timer, well within the
 * time it can wait. Gives what ends the offer, for when the copy goes: the
 * work that it runs then ends with a failure.
 */
export function stayForHandedWork(cx: AsyncContext): () => void {
  cx.timer.every(TAKEN_WITHIN / 2, takeHandedWork);
  return stay(wake, GONE);
}
