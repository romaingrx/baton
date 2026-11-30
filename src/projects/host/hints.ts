import { keys } from "herdr";
import { actionOf, titleOf } from "../../kit/commands";
import { boundKey, withKey } from "../../kit/keys";
import { MOD } from "../mod";
import { KEY_SECTION, NAMED_COMMANDS, type Named } from "../model/commands";

/**
 * Adds to what a button says it does the key of the command that does the
 * same. Without words of its own, the button says what the command's list
 * says of it.
 */
export type Hint = (tip: string | null, command: Named) => string;

/**
 * The hints of one render. A key is the one that the person's keys.json binds
 * now, not the one that was shipped. A command without a key there gets no
 * hint.
 */
export function readHint(): Hint {
  const bound = keys();
  return (tip, command) =>
    withKey(tip ?? titleOf(NAMED_COMMANDS, command), boundKey(bound, actionOf(MOD, command), KEY_SECTION));
}
