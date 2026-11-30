// The commands of a mod. Each mod names its commands once, in one list: its
// palette entries, its section of keys.json, the hints of its tooltips and
// the lists a person reads are all made from that list.

import { formatKey, pressIs, sameKey, writesText, type Press } from "./keys";

export interface Command<Id extends string = string> {
  /** Its name after the mod's: `projects.<id>` in keys.json and in the palette. */
  readonly id: Id;
  /** What it does, in the words of the palette and of a list of keys. */
  readonly title: string;
  /** More words that the palette finds it by. */
  readonly words?: string;
  /** Its keys as shipped, in Herdr's spelling. A hint shows the first one. */
  readonly keys: readonly string[];
  /** Set for a command that the palette leaves out: one of a row of numbered ones. */
  readonly unlisted?: true;
}

/** The action that keys.json and the palette name a command by. */
export function actionOf(mod: string, id: string): string {
  return `${mod}.${id}`;
}

/** An entry of a mod's `palette`, as Herdr reads it from `mod.json`. */
export interface PaletteEntry {
  readonly title: string;
  readonly command: string;
  readonly group: string;
  readonly words?: string;
}

export function paletteOf(mod: string, group: string, commands: readonly Command[]): PaletteEntry[] {
  return commands
    .filter((command) => !command.unlisted)
    .map(({ id, title, words }) => ({ title, command: actionOf(mod, id), group, ...(words && { words }) }));
}

/** The section of keys.json that binds each key of the commands to its command. */
export function sectionOf(mod: string, commands: readonly Command[]): Record<string, string> {
  return Object.fromEntries(
    commands.flatMap((command) => command.keys.map((keys) => [keys, actionOf(mod, command.id)] as const)),
  );
}

/** The keys that more than one command of a list has, in whatever spelling. A list that is right has none. */
export function clashes(commands: readonly Command[]): string[] {
  const all = commands.flatMap((command) => command.keys);
  return all.filter((keys, index) => all.findIndex((other) => sameKey(other, keys)) < index);
}

/** What a command does, in the words of its list. */
export function titleOf<Id extends string>(commands: readonly Command<Id>[], id: Id): string {
  return commands.find((command) => command.id === id)?.title ?? id;
}

/** The first key of a command of a list, for a hint. */
export function keyOf<Id extends string>(commands: readonly Command<Id>[], id: Id): string | null {
  return commands.find((command) => command.id === id)?.keys[0] ?? null;
}

/**
 * The command that a press of a key runs. While the person types in a text
 * field, a key that writes there runs none: only a key with Command, Control
 * or Option does, and Escape.
 */
export function commandOn<Id extends string>(
  commands: readonly Command<Id>[],
  press: Press,
  typing: boolean,
): Command<Id> | null {
  if (typing && writesText(press.keystroke)) return null;
  return commands.find((command) => command.keys.some((keys) => pressIs(press, keys))) ?? null;
}

function cell(text: string): string {
  return text.replaceAll("|", "\\|");
}

/** The commands as a table of a Markdown file: the keys, the command and what it does. */
export function tableOf(mod: string, commands: readonly Command[]): string {
  const rows = commands.map(({ id, title, keys }) => {
    const shown = keys.map((key) => `\`${cell(formatKey(key))}\``).join(" or ");
    return `| ${shown} | \`${actionOf(mod, id)}\` | ${cell(title)} |`;
  });
  return ["| Key | Command | What it does |", "|---|---|---|", ...rows].join("\n");
}
