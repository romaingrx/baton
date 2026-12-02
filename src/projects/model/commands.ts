// Every command of the `projects` mod, named once. The palette of `mod.json`,
// the shipped `keys.json`, the key in a tooltip, the sheet of keys and the
// table in the guide are made from this list: `bun run generate` writes the
// files.

import type { Command, ScopeTitle } from "../../kit/commands";

/** The section of keys.json that holds the mod's keys: they apply while its layout shows. */
export const KEY_SECTION = "layout:projects";

/** The group of the mod's entries in the palette. */
export const PALETTE_GROUP = "Projects";

/** Where a command of the mod applies. */
export type ProjectScope =
  /** While the layout shows. */
  | "layout"
  /** While a thread is open: the one with the keyboard, else the one the right panel shows. The command is on it. */
  | "thread"
  /** While the thread list has the keyboard: the command is on the row that the keyboard is on. */
  | "list";

/** The scopes in the order a list of keys has them, with what it calls each. */
export const SCOPES: readonly ScopeTitle<ProjectScope>[] = [
  { id: "layout", title: "In the layout" },
  { id: "thread", title: "On the open thread" },
  { id: "list", title: "In the thread list, once it has the keyboard" },
];

/** What the layout is in, for which commands apply. */
export interface Where {
  /** Whether a thread is open: one has the keyboard, or the right panel shows one. */
  readonly threadOpen: boolean;
  /** Whether the thread list has the keyboard. */
  readonly inList: boolean;
}

/** The scopes that apply now. The keys of the layout always do: Herdr takes them wherever the keyboard is. */
export function scopesAt(where: Where): ProjectScope[] {
  const open: ProjectScope[] = where.threadOpen ? ["layout", "thread"] : ["layout"];
  return where.inList ? [...open, "list"] : open;
}

/**
 * The scopes in the order the sheet of keys shows them now. The thread list
 * comes first while it has the keyboard: its keys are what a press runs
 * then, and the sheet takes no keyboard to scroll down to them.
 */
export function scopesShown(where: Where): readonly ScopeTitle<ProjectScope>[] {
  if (!where.inList) return SCOPES;
  return [...SCOPES.filter((scope) => scope.id === "list"), ...SCOPES.filter((scope) => scope.id !== "list")];
}

/**
 * What the four moves on Vim's keys share. The palette leaves them out: it
 * has the two moves by side, and a move from the palette passes no key to
 * Neovim. A list of keys shows the four as one line.
 */
const VIM = {
  unlisted: true,
  family: "Keyboard to the pane on that side, on Vim's keys: Neovim and fzf get their own key instead",
} as const;

/**
 * The commands with a name of their own. A key has Command in it, or is a
 * function key: a terminal has the keyboard most of the time, and takes every
 * other key. Where another app has a key for the same thing, the key is that
 * one: Files and the right panel as in VS Code, the list of keys as in Slack,
 * and the keys that Herdr has for a tab, an agent and a space for a project
 * and a thread.
 *
 * The keyboard moves between panes on Herdr's keys for the pane on the left
 * and on the right, which here also reach the thread in the right panel, and
 * on Vim's four letters with the same two keys held: one rule for a move,
 * whatever names its side. tmux has those letters on Control; here that
 * would take four keys from every terminal, and the hand that presses the
 * letter would also hold Control on some keyboards.
 */
const NAMED = [
  { id: "new", title: "New project", words: "start orchestrator", keys: ["cmd-shift-n"], scope: "layout" },
  {
    id: "next-waiting",
    title: "Next session that waits for you",
    words: "needs you blocked thread",
    keys: ["cmd-j"],
    scope: "layout",
  },
  { id: "next", title: "Next project", keys: ["cmd-alt-]"], scope: "layout" },
  { id: "prev", title: "Previous project", keys: ["cmd-alt-["], scope: "layout" },
  { id: "next-thread", title: "Next thread", words: "open", keys: ["cmd-]"], scope: "layout" },
  { id: "prev-thread", title: "Previous thread", words: "open", keys: ["cmd-["], scope: "layout" },
  {
    id: "threads",
    title: "Thread list, with the keyboard in it",
    words: "back all threads rows",
    keys: ["cmd-l"],
    scope: "layout",
  },
  {
    id: "left",
    title: "Keyboard to the pane on the left. From the right panel: to the orchestrator",
    words: "focus middle orchestrator",
    keys: ["cmd-alt-left"],
    scope: "layout",
  },
  {
    id: "right",
    title: "Keyboard to the pane on the right. From the last pane of the middle: to the right panel",
    words: "focus panel thread list",
    keys: ["cmd-alt-right"],
    scope: "layout",
  },
  { id: "vim-left", title: "Pane on the left, on Vim's key", keys: ["cmd-alt-h"], scope: "layout", ...VIM },
  { id: "vim-down", title: "Pane below, on Vim's key", keys: ["cmd-alt-j"], scope: "layout", ...VIM },
  { id: "vim-up", title: "Pane above, on Vim's key", keys: ["cmd-alt-k"], scope: "layout", ...VIM },
  { id: "vim-right", title: "Pane on the right, on Vim's key", keys: ["cmd-alt-l"], scope: "layout", ...VIM },
  { id: "rename-project", title: "Rename the project", keys: ["shift-f2"], scope: "layout" },
  {
    id: "files",
    title: "Files, under the thread in the right panel, else in the panel's tab",
    words: "drawer panel explorer",
    keys: ["cmd-shift-e"],
    scope: "layout",
  },
  {
    id: "changes",
    title: "Changes, under the thread in the right panel, else in the panel's tab",
    words: "drawer panel git",
    keys: ["cmd-shift-g"],
    scope: "layout",
  },
  { id: "panel", title: "Show or hide the right panel", words: "threads toggle", keys: ["cmd-alt-b"], scope: "layout" },
  { id: "keys", title: "Show these keys, or hide them", words: "shortcuts help", keys: ["cmd-/"], scope: "layout" },
  {
    id: "review",
    title: "Review the open thread",
    words: "diff comment code branch",
    keys: ["cmd-r"],
    scope: "thread",
  },
  {
    id: "pull-request",
    title: "Open the pull request of the open thread in the browser",
    words: "github pr",
    keys: ["cmd-o"],
    scope: "thread",
  },
  {
    id: "resolve",
    title: "Resolve the open thread, or resume it when its session ended",
    words: "done put away archive end session continue",
    keys: ["cmd-e"],
    scope: "thread",
  },
  { id: "rename-thread", title: "Rename the open thread", keys: ["f2"], scope: "thread" },
] as const satisfies readonly Command<string, ProjectScope>[];

/** The name of a command that has one of its own. */
export type Named = (typeof NAMED)[number]["id"];

/** How many places of the project list have a command and a key: `select-1` to `select-9`. */
const PLACES = 9;

const SELECT_PREFIX = "select-";
/** The name of a `select` command: its place is one digit, from 1. */
const SELECT_NAME = /^select-([1-9])$/;

/** `select-<n>` shows the project at that place in the list, as a number key does for a tab. */
const SELECT: readonly Command<string, ProjectScope>[] = Array.from({ length: PLACES }, (_, index) => ({
  id: `${SELECT_PREFIX}${index + 1}`,
  title: `Show project ${index + 1}`,
  keys: [`cmd-${index + 1}`],
  scope: "layout",
  unlisted: true,
  family: "Show the project at that place of the list",
}));

/**
 * The commands of the thread list. The list reads their keys itself while it
 * has the keyboard, as the review does, so they are plain keys: no terminal
 * has the keyboard then. They are in no keys.json, where a plain key would
 * be taken from every terminal. The letters are the ones of the commands on
 * the open thread, and Vim's for a move.
 */
const LIST = [
  { id: "list-down", title: "Next row", keys: ["j", "down"], scope: "list", unlisted: true },
  { id: "list-up", title: "Previous row", keys: ["k", "up"], scope: "list", unlisted: true },
  {
    id: "list-open",
    title: "Open the thread, or resume it when its session ended. On a folded group: open it",
    keys: ["enter", "l", "right"],
    scope: "list",
    unlisted: true,
  },
  {
    id: "list-resolve",
    title: "Resolve the thread, or resume it when its session ended",
    keys: ["e"],
    scope: "list",
    unlisted: true,
  },
  { id: "list-review", title: "Review the thread", keys: ["r"], scope: "list", unlisted: true },
  {
    id: "list-pull-request",
    title: "Open the pull request of the thread in the browser",
    keys: ["o"],
    scope: "list",
    unlisted: true,
  },
  {
    id: "list-leave",
    title: "Keyboard back to the orchestrator",
    keys: ["escape", "h", "left"],
    scope: "list",
    unlisted: true,
  },
] as const satisfies readonly Command<string, ProjectScope>[];

/** The name of a command of the thread list. */
export type ListCommand = (typeof LIST)[number]["id"];

export const NAMED_COMMANDS: readonly Command<Named, ProjectScope>[] = NAMED;

export const LIST_COMMANDS: readonly Command<ListCommand, ProjectScope>[] = LIST;

/** The commands that Herdr binds a key to and the palette lists: those of the layout and of the open thread. */
export const BOUND_COMMANDS: readonly Command<string, ProjectScope>[] = [...NAMED, ...SELECT];

/** Every command of the mod, for a list of keys. */
export const COMMANDS: readonly Command<string, ProjectScope>[] = [...BOUND_COMMANDS, ...LIST];

/** The command of the thread list of that name. */
export function listCommand(name: string): ListCommand | null {
  return LIST_COMMANDS.find((command) => command.id === name)?.id ?? null;
}

/**
 * What one copy of the mod sends to the thread list to give it the keyboard.
 * It is no command of a person: no key and no palette entry has it. A key of
 * the layout that leads to the list sends it.
 */
export const TAKE_LIST = "list-take";

/**
 * The names that a command had in an earlier version. A person's keys.json
 * may still bind them, and the installer never changes a key that is bound:
 * each runs the command that took its place, and shows as its key.
 */
const EARLIER: ReadonlyMap<string, Named> = new Map([
  ["orchestrator", "left"],
  ["thread", "right"],
]);

/** The command of that name, or of that earlier name, when it is one with a name of its own. */
export function namedCommand(name: string): Named | null {
  const id = EARLIER.get(name) ?? name;
  return NAMED_COMMANDS.find((command) => command.id === id)?.id ?? null;
}

/** Every name that a keys.json may bind a command by: its own first, then the earlier ones. */
export function namesOf(id: string): string[] {
  return [id, ...[...EARLIER].filter(([, now]) => now === id).map(([was]) => was)];
}

/**
 * The command by which an overlay of the mod wakes the copy that stays, to
 * run the work it handed over. It is no command of the person: no palette,
 * no key and no list has it.
 */
export const HAND_OVER = "hand-over";

/** The place in the project list that a `select-<n>` command shows, counted from 0. */
export function selectedPlace(name: string): number | null {
  const digit = SELECT_NAME.exec(name)?.[1];
  return digit === undefined ? null : Number(digit) - 1;
}
