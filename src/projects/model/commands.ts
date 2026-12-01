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
  | "thread";

/** The scopes in the order the sheet of keys shows them, with what it calls each. */
export const SCOPES: readonly ScopeTitle<ProjectScope>[] = [
  { id: "layout", title: "In the layout" },
  { id: "thread", title: "On the open thread" },
];

/** The scopes that apply now: those of the open thread only while there is one. */
export function scopesAt(threadOpen: boolean): ProjectScope[] {
  return threadOpen ? ["layout", "thread"] : ["layout"];
}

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
 * on Vim's four keys with Control, as tmux with vim-tmux-navigator has them.
 * Those four are the only keys without Command: a terminal loses them, as it
 * does in tmux, and `clear` gives back the one that a shell misses most.
 */
/**
 * What the four moves on Vim's keys share. The palette leaves them out: it
 * has the two moves by side, and a move from the palette passes no key to
 * Neovim. A list of keys shows the four as one line.
 */
const VIM = {
  unlisted: true,
  family: "Keyboard to the pane on that side, as in tmux: Neovim and fzf get the key instead",
} as const;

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
  { id: "threads", title: "Thread list", words: "back all threads", keys: ["cmd-l"], scope: "layout" },
  {
    id: "left",
    title: "Keyboard to the pane on the left. From the thread in the right panel: to the orchestrator",
    words: "focus middle orchestrator",
    keys: ["cmd-alt-left"],
    scope: "layout",
  },
  {
    id: "right",
    title: "Keyboard to the pane on the right. From the last pane of the middle: to the thread in the right panel",
    words: "focus panel thread",
    keys: ["cmd-alt-right"],
    scope: "layout",
  },
  { id: "vim-left", title: "Pane on the left, as in tmux", keys: ["ctrl-h"], scope: "layout", ...VIM },
  { id: "vim-down", title: "Pane below, as in tmux", keys: ["ctrl-j"], scope: "layout", ...VIM },
  { id: "vim-up", title: "Pane above, as in tmux", keys: ["ctrl-k"], scope: "layout", ...VIM },
  { id: "vim-right", title: "Pane on the right, as in tmux", keys: ["ctrl-l"], scope: "layout", ...VIM },
  {
    id: "clear",
    title: "Clear the screen of the terminal",
    words: "redraw",
    keys: ["cmd-k"],
    scope: "layout",
  },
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

export const NAMED_COMMANDS: readonly Command<Named, ProjectScope>[] = NAMED;

export const COMMANDS: readonly Command<string, ProjectScope>[] = [...NAMED, ...SELECT];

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

/** The place in the project list that a `select-<n>` command shows, counted from 0. */
export function selectedPlace(name: string): number | null {
  const digit = SELECT_NAME.exec(name)?.[1];
  return digit === undefined ? null : Number(digit) - 1;
}
