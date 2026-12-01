// The commands of a mod. Each mod names its commands once, in one list: its
// palette entries, its section of keys.json, the hints of its tooltips and
// the lists a person reads are all made from that list.

import { formatKey, pressIs, sameKey, writesText, type Press } from "./keys";

export interface Command<Id extends string = string, Scope extends string = string> {
  /** Its name after the mod's: `projects.<id>` in keys.json and in the palette. */
  readonly id: Id;
  /** What it does, in the words of the palette and of a list of keys. */
  readonly title: string;
  /** More words that the palette finds it by. */
  readonly words?: string;
  /** Its keys as shipped, in Herdr's spelling. A hint shows the first one. */
  readonly keys: readonly string[];
  /**
   * Where it applies: a state of its mod, by the name the mod gives it, such
   * as "a comment is open". A list of keys shows the commands by their scope.
   */
  readonly scope: Scope;
  /** Set for a command that the palette leaves out: one of a row of numbered ones. */
  readonly unlisted?: true;
  /** Set for one of a row of commands that differ by a number: a list of keys shows the row as one line of this name. */
  readonly family?: string;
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

/**
 * The keys that more than one command has at one time, in whatever spelling.
 * `states` are the scopes that apply together, one list for each state of the
 * mod: two commands that never apply at one time can share a key. A list that
 * is right has no clash.
 */
export function clashes<Scope extends string>(
  commands: readonly Command<string, Scope>[],
  states: readonly (readonly Scope[])[],
): string[] {
  const found = states.flatMap((scopes) => {
    const all = commands.filter((command) => scopes.includes(command.scope)).flatMap((command) => command.keys);
    return all.filter((keys, index) => all.findIndex((other) => sameKey(other, keys)) < index);
  });
  return [...new Set(found)];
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
 * The command that a press of a key runs, among those whose scope applies
 * now. While the person types in a text field, a key that writes there runs
 * none: only a key with Command, Control or Option does, and Escape.
 */
export function commandOn<Id extends string, Scope extends string>(
  commands: readonly Command<Id, Scope>[],
  press: Press,
  typing: boolean,
  scopes: readonly Scope[],
): Command<Id, Scope> | null {
  if (typing && writesText(press.keystroke)) return null;
  const applies = (command: Command<Id, Scope>): boolean =>
    scopes.includes(command.scope) && command.keys.some((keys) => pressIs(press, keys));
  return commands.find(applies) ?? null;
}

function cell(text: string): string {
  return text.replaceAll("|", "\\|");
}

/** A scope of a mod, with what a list of keys calls it. */
export interface ScopeTitle<Scope extends string = string> {
  readonly id: Scope;
  readonly title: string;
}

/**
 * The commands as a table of a Markdown file: the keys, where they apply, the
 * command and what it does. Two commands can have one key, each in its scope.
 */
export function tableOf<Scope extends string>(
  mod: string,
  commands: readonly Command<string, Scope>[],
  scopes: readonly ScopeTitle<Scope>[],
): string {
  const rows = commands.map(({ id, title, keys, scope }) => {
    const shown = keys.map((key) => `\`${cell(formatKey(key))}\``).join(" or ");
    const where = scopes.find((candidate) => candidate.id === scope)?.title ?? scope;
    return `| ${shown} | ${cell(where)} | \`${actionOf(mod, id)}\` | ${cell(title)} |`;
  });
  return ["| Key | Where | Command | What it does |", "|---|---|---|---|", ...rows].join("\n");
}

/** A line of a list of keys: a command, or a family of commands as one. */
export interface KeyRow {
  /** The keys to show. None for a command that no key is bound to. */
  readonly keys: readonly string[];
  /** Set for a family with more than one key: its two keys are the first and the last of a row of keys. */
  readonly through: boolean;
  readonly title: string;
}

/** The commands of one scope, for a list of keys. */
export interface KeyGroup {
  readonly title: string;
  /** Whether the scope applies now: its commands can run. */
  readonly live: boolean;
  readonly rows: readonly KeyRow[];
}

/**
 * The line of a family: the key of its first member that has one, and of its
 * last one. A person may have a key for some of its members only.
 */
function familyRow(members: readonly (readonly string[])[], family: string): KeyRow {
  const bound = members.flatMap((keys) => keys.slice(0, 1));
  const [first] = bound;
  const last = bound[bound.length - 1];
  if (first === undefined || last === undefined) return { keys: [], through: false, title: family };
  return bound.length > 1
    ? { keys: [first, last], through: true, title: family }
    : { keys: [first], through: false, title: family };
}

/** The lines of the commands of one scope: a family is one line, where its first command is. */
function rowsOf(commands: readonly Command[], keysOf: (command: Command) => readonly string[]): KeyRow[] {
  return commands.flatMap((command) => {
    const { family } = command;
    if (family === undefined) return [{ keys: keysOf(command), through: false, title: command.title }];
    const members = commands.filter((other) => other.family === family);
    return members[0] === command ? [familyRow(members.map(keysOf), family)] : [];
  });
}

/**
 * The commands for a list of keys: one group for each scope, in the order of
 * `scopes`, with whether it applies now. `keysOf` gives the keys of a command
 * as a person has them: its shipped keys unless told.
 */
export function keyGroups<Scope extends string>(
  commands: readonly Command<string, Scope>[],
  scopes: readonly ScopeTitle<Scope>[],
  active: readonly Scope[],
  keysOf: (command: Command) => readonly string[] = (command) => command.keys,
): KeyGroup[] {
  return scopes.map((scope) => ({
    title: scope.title,
    live: active.includes(scope.id),
    rows: rowsOf(
      commands.filter((command) => command.scope === scope.id),
      keysOf,
    ),
  }));
}
