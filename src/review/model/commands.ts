// Every command of the review, named once. The review runs a command when its
// key is pressed while the review has the keyboard, and when Herdr sends
// `review.<id>`. Its list of keys and the table in the guide are made from
// this list.

import { keyOf, titleOf, type Command } from "../../kit/commands";
import { withKey } from "../../kit/keys";

/**
 * A key without Command, Control or Option runs its command only while no
 * text field has the keyboard: in a field it writes.
 */
const LIST = [
  { id: "next-line", title: "Next line", keys: ["j", "down"] },
  { id: "prev-line", title: "Previous line", keys: ["k", "up"] },
  {
    id: "more-below",
    title: "Take the next line too, for a comment on several lines",
    keys: ["shift-j", "shift-down"],
  },
  { id: "more-above", title: "Take the line above too", keys: ["shift-k", "shift-up"] },
  { id: "next-file", title: "Next file", keys: ["]"] },
  { id: "prev-file", title: "Previous file", keys: ["["] },
  { id: "comment", title: "Write a comment on the lines, or open the one that is there", keys: ["enter", "c"] },
  {
    id: "keep",
    title: "Keep the comment. An answer goes where it went before: to the thread only, unless you chose GitHub",
    keys: ["cmd-enter"],
  },
  { id: "reply", title: "Keep the answer as a reply on GitHub", keys: ["cmd-g"] },
  { id: "delete", title: "Delete the open comment", keys: ["cmd-shift-backspace"] },
  {
    id: "back",
    title: "Close the comment and keep what is typed, else leave the field, else close the review",
    keys: ["escape"],
  },
  { id: "next-pull", title: "Next pull request of the stack", keys: ["}"] },
  { id: "prev-pull", title: "Previous pull request of the stack", keys: ["{"] },
  { id: "filter", title: "Filter the files", keys: ["/"] },
  { id: "note", title: "Write a word on the whole branch", keys: ["m"] },
  { id: "refresh", title: "Read the diff again", keys: ["r"] },
  { id: "send", title: "Send the review to the thread", keys: ["cmd-s"] },
  { id: "keys", title: "Show these keys, or the diff again", keys: ["?"] },
  { id: "close", title: "Close the review. The draft stays", keys: ["q"] },
] as const satisfies readonly Command[];

export type ReviewCommand = (typeof LIST)[number]["id"];

export const COMMANDS: readonly Command<ReviewCommand>[] = LIST;

/** The command of that name, for a name that Herdr sent. */
export function commandNamed(name: string): ReviewCommand | null {
  return COMMANDS.find((command) => command.id === name)?.id ?? null;
}

/** What the button of a command says: what the command does, and its key. */
export function tipOf(command: ReviewCommand): string {
  return withKey(titleOf(COMMANDS, command), keyOf(COMMANDS, command));
}
