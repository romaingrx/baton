// Every command of the review, named once. The review runs a command when its
// key is pressed while the review has the keyboard, and when Herdr sends
// `review.<id>`. Its list of keys and the table in the guide are made from
// this list.

import { keyOf, titleOf, type Command, type ScopeTitle } from "../../kit/commands";
import { withKey } from "../../kit/keys";

/** Where a command of the review applies. */
export type ReviewScope =
  /** The keyboard is on the diff, and no comment is open. */
  | "diff"
  /** A comment is open to write. */
  | "comment"
  /** The keyboard is in the note on the whole branch. */
  | "note"
  | "anywhere";

/** The scopes in the order a list of keys shows them, with what it calls each. */
export const SCOPES: readonly ScopeTitle<ReviewScope>[] = [
  { id: "diff", title: "On the diff" },
  { id: "comment", title: "In a comment" },
  { id: "note", title: "In the note on the branch" },
  { id: "anywhere", title: "Anywhere in the review" },
];

/**
 * A key without Command, Control or Option runs its command only while no
 * text field has the keyboard: in a field it writes. `keep` and `send` have
 * one key, which sends the form the person is in, as it does on GitHub: the
 * comment from the comment, the review from the note on the branch. On the
 * diff that key is no command, so a second press after a comment is kept
 * sends no review.
 */
const LIST = [
  { id: "next-line", title: "Next line", keys: ["j", "down"], scope: "diff" },
  { id: "prev-line", title: "Previous line", keys: ["k", "up"], scope: "diff" },
  {
    id: "more-below",
    title: "Take the next line too, for a comment on several lines",
    keys: ["shift-j", "shift-down"],
    scope: "diff",
  },
  { id: "more-above", title: "Take the line above too", keys: ["shift-k", "shift-up"], scope: "diff" },
  { id: "next-file", title: "Next file", keys: ["]"], scope: "diff" },
  { id: "prev-file", title: "Previous file", keys: ["["], scope: "diff" },
  {
    id: "comment",
    title: "Write a comment on the lines, or go back to the one that is open",
    keys: ["enter", "c"],
    scope: "diff",
  },
  { id: "next-pull", title: "Next pull request of the stack", keys: ["}"], scope: "diff" },
  { id: "prev-pull", title: "Previous pull request of the stack", keys: ["{"], scope: "diff" },
  { id: "filter", title: "Filter the files", keys: ["/"], scope: "diff" },
  { id: "note", title: "Write a word on the whole branch", keys: ["m"], scope: "diff" },
  { id: "refresh", title: "Read the diff again", keys: ["r"], scope: "diff" },
  { id: "keys", title: "Show these keys, or hide them", keys: ["?"], scope: "diff" },
  { id: "close", title: "Close the review. The draft stays", keys: ["q"], scope: "diff" },
  {
    id: "keep",
    title: "Keep the comment. An answer goes where it went before: to the thread only, unless you chose GitHub",
    keys: ["cmd-enter"],
    scope: "comment",
  },
  { id: "reply", title: "Keep the answer as a reply on GitHub", keys: ["cmd-g"], scope: "comment" },
  { id: "delete", title: "Delete the open comment", keys: ["cmd-shift-backspace"], scope: "comment" },
  { id: "send", title: "Send the review to the thread", keys: ["cmd-enter"], scope: "note" },
  {
    id: "back",
    title:
      "Close the comment and keep what is typed, else leave the field, else hide these keys, else close the review",
    keys: ["escape"],
    scope: "anywhere",
  },
] as const satisfies readonly Command<string, ReviewScope>[];

export type ReviewCommand = (typeof LIST)[number]["id"];

export const COMMANDS: readonly Command<ReviewCommand, ReviewScope>[] = LIST;

/** A text field of the review. */
export type Field = "comment" | "note" | "filter";

/** What the review is in, for which commands apply. */
export interface Where {
  /** Whether a comment is open to write. */
  readonly commenting: boolean;
  /** The field that has the keyboard, if one has. */
  readonly typingIn: Field | null;
}

/**
 * The scopes that apply in a state of the review. The note comes first: a
 * person who types there sends from there, also with a comment open, which
 * the send keeps. With a comment open and the keyboard on the dialog, as
 * after a click beside the comment, the keys of the diff apply too: one of
 * them goes back to the comment.
 */
export function scopesAt(where: Where): ReviewScope[] {
  if (where.typingIn === "note") return ["note", "anywhere"];
  if (where.commenting) return where.typingIn === null ? ["comment", "diff", "anywhere"] : ["comment", "anywhere"];
  return where.typingIn === null ? ["diff", "anywhere"] : ["anywhere"];
}

/** The command of that name, for a name that Herdr sent. */
export function commandNamed(name: string): ReviewCommand | null {
  return COMMANDS.find((command) => command.id === name)?.id ?? null;
}

/** What the button of a command says: what the command does, and its key. */
export function tipOf(command: ReviewCommand): string {
  return withKey(titleOf(COMMANDS, command), keyOf(COMMANDS, command));
}
