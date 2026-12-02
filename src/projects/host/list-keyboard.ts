// The keyboard of the thread list, for the other copies of the mod. The copy
// in the sidebar runs the commands of the layout and the list is another
// copy: the code of the mod is loaded once for all its copies, so they share
// what is here.

import { actionOf } from "../../kit/commands";
import { runCommand } from "../../kit/host";
import { reportFailure } from "../../kit/notices";
import { MOD } from "../mod";
import { TAKE_LIST } from "../model/commands";

/** Says whether the list on show has the keyboard. Null while the layout shows no list. */
let hasKeyboard: (() => boolean) | null = null;

/** The terminal of the thread that the keyboard comes from, until the list took the keyboard. */
let comesFrom: string | null = null;

/**
 * Called by the thread list when it starts. It gives what the list calls
 * when it goes: a list that another one took the place of withdraws only
 * itself.
 */
export function offerListKeyboard(has: () => boolean): () => void {
  hasKeyboard = has;
  return () => {
    if (hasKeyboard === has) hasKeyboard = null;
  };
}

export function listHasKeyboard(): boolean {
  return hasKeyboard?.() ?? false;
}

/**
 * Gives the thread list the keyboard, on the row of the thread it comes from
 * when there is one. False when no list is there to take it.
 *
 * The list is asked with a command of the mod, not with a call: a command
 * reaches the list's own loop, which draws the list again. A change of what
 * has the keyboard draws nothing by itself.
 */
export function takeListKeyboard(from: string | null): boolean {
  if (hasKeyboard === null) return false;
  comesFrom = from;
  reportFailure("Could not move the keyboard to the thread list", runCommand(actionOf(MOD, TAKE_LIST), {}));
  return true;
}

/** Called by the thread list as it takes the keyboard: the thread to start on, once. */
export function takenFrom(): string | null {
  const from = comesFrom;
  comesFrom = null;
  return from;
}
