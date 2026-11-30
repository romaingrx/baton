// Every command of the `projects` mod, named once. The palette of `mod.json`,
// the shipped `keys.json`, the key in a tooltip and the table in the guide are
// made from this list: `bun run generate` writes the files.

import type { Command } from "../../kit/commands";

/** The section of keys.json that holds the mod's keys: they apply while its layout shows. */
export const KEY_SECTION = "layout:projects";

/** The group of the mod's entries in the palette. */
export const PALETTE_GROUP = "Projects";

/**
 * The commands with a name of their own. A key has Command in it: a terminal
 * has the keyboard most of the time, and takes every other key.
 */
const NAMED = [
  { id: "new", title: "New project", words: "start orchestrator", keys: ["cmd-shift-n"] },
  {
    id: "next-waiting",
    title: "Next session that waits for you",
    words: "needs you blocked thread",
    keys: ["cmd-j"],
  },
  { id: "next", title: "Next project", keys: ["cmd-alt-]"] },
  { id: "prev", title: "Previous project", keys: ["cmd-alt-["] },
  { id: "next-thread", title: "Next thread", words: "open", keys: ["cmd-]"] },
  { id: "prev-thread", title: "Previous thread", words: "open", keys: ["cmd-["] },
  { id: "threads", title: "Thread list", words: "back all threads", keys: ["cmd-l"] },
  { id: "orchestrator", title: "Keyboard to the orchestrator", words: "focus middle", keys: ["cmd-shift-left"] },
  { id: "thread", title: "Keyboard to the open thread", words: "focus panel", keys: ["cmd-shift-right"] },
  { id: "review", title: "Review the open thread", words: "diff comment code branch", keys: ["cmd-r"] },
  {
    id: "pull-request",
    title: "Open the pull request of the open thread in the browser",
    words: "github pr",
    keys: ["cmd-o"],
  },
  { id: "resolve", title: "Resolve the open thread, or reopen it", words: "done put away", keys: ["cmd-e"] },
  { id: "rename-thread", title: "Rename the open thread", keys: ["f2"] },
  { id: "rename-project", title: "Rename the project", keys: ["shift-f2"] },
  {
    id: "files",
    title: "Files of the open thread, else of the project",
    words: "drawer panel",
    keys: ["cmd-shift-f"],
  },
  {
    id: "changes",
    title: "Changes of the open thread, else of the project",
    words: "drawer panel git",
    keys: ["cmd-shift-c"],
  },
  { id: "panel", title: "Show or hide the right panel", words: "threads toggle", keys: ["cmd-shift-b"] },
] as const satisfies readonly Command[];

/** The name of a command that has one of its own. */
export type Named = (typeof NAMED)[number]["id"];

/** How many places of the project list have a command and a key: `select-1` to `select-9`. */
const PLACES = 9;

const SELECT_PREFIX = "select-";
/** The name of a `select` command: its place is one digit, from 1. */
const SELECT_NAME = /^select-([1-9])$/;

/** `select-<n>` shows the project at that place in the list, as a number key does for a tab. */
const SELECT: readonly Command[] = Array.from({ length: PLACES }, (_, index) => ({
  id: `${SELECT_PREFIX}${index + 1}`,
  title: `Show project ${index + 1}`,
  keys: [`cmd-${index + 1}`],
  unlisted: true,
}));

export const NAMED_COMMANDS: readonly Command<Named>[] = NAMED;

export const COMMANDS: readonly Command[] = [...NAMED, ...SELECT];

/** The command of that name, when it is one with a name of its own. */
export function namedCommand(name: string): Named | null {
  return NAMED_COMMANDS.find((command) => command.id === name)?.id ?? null;
}

/** The place in the project list that a `select-<n>` command shows, counted from 0. */
export function selectedPlace(name: string): number | null {
  const digit = SELECT_NAME.exec(name)?.[1];
  return digit === undefined ? null : Number(digit) - 1;
}
