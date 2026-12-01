// Keys, in Herdr's spelling: "cmd-shift-r", "escape", "f2". It is the spelling
// of keys.json, of `keys()` and of a key event's `keystroke`, so a key is
// written one way everywhere.

/** A key as it is pressed: the keys held with it, and the key itself. */
interface Chord {
  readonly held: readonly string[];
  readonly key: string;
}

/** The keys that are held with another one, in the order a person reads them on a Mac. */
const HELD = ["ctrl", "alt", "shift", "cmd"] as const;

const HELD_SIGNS: Readonly<Record<string, string>> = { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘" };

const KEY_SIGNS: Readonly<Record<string, string>> = {
  enter: "↩",
  escape: "Esc",
  backspace: "⌫",
  tab: "⇥",
  space: "Space",
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
};

/** Takes a key apart. The key itself can be "-": "cmd--" is Command with the minus key. */
function chordOf(keys: string): Chord {
  const cut = keys.endsWith("-") ? keys.length - 2 : keys.lastIndexOf("-");
  if (cut < 0) return { held: [], key: keys };
  return { held: keys.slice(0, cut).split("-"), key: keys.slice(cut + 1) };
}

/**
 * A key in one spelling: the held keys in one order, whatever order they were
 * written in. A held key of a name that is not one stays in the spelling: a
 * key that is written wrong is then no other key.
 */
function spelled(keys: string): string {
  const { held, key } = chordOf(keys);
  const known: readonly string[] = HELD.filter((name) => held.includes(name));
  const others = held.filter((name) => !known.includes(name)).sort();
  return [...known, ...others, key].join("-");
}

/** Whether two spellings name the same key: "shift-cmd-r" is "cmd-shift-r". */
export function sameKey(a: string, b: string): boolean {
  return spelled(a) === spelled(b);
}

/** A key that no text field uses: Escape, and the function keys. */
const NEVER_WRITES = /^(escape|f\d+)$/;

/**
 * Whether a key writes into a text field that has the keyboard, or moves in
 * it: a letter, a sign, Enter, an arrow. A key with Command, Control or Option
 * does not, and Escape and a function key do not. Such a key can run a command
 * while the person types.
 */
export function writesText(keys: string): boolean {
  const { held, key } = chordOf(keys);
  return !NEVER_WRITES.test(key) && held.every((name) => name === "shift");
}

/** A key as a person reads it: "cmd-shift-r" is "⇧⌘R". */
export function formatKey(keys: string): string {
  const { held, key } = chordOf(keys);
  const signs = HELD.filter((name) => held.includes(name)).map((name) => HELD_SIGNS[name] ?? name);
  return `${signs.join("")}${KEY_SIGNS[key] ?? key.toUpperCase()}`;
}

/** What a tooltip says: what its button does, then the key that does the same, when one does. */
export function withKey(tip: string, keys: string | null): string {
  return keys === null ? tip : `${tip} (${formatKey(keys)})`;
}

/** A key of keys.json, as `keys()` gives it. */
export interface Binding {
  readonly section: string;
  readonly keys: string;
  readonly action: string;
}

/** The section of keys.json whose keys apply where no other section has the key. */
const GLOBAL = "global";

/**
 * The key that a person presses for an action while `section` applies: the
 * one that section binds to it, else the one the global section binds to it.
 * A global key that `section` binds to something else does not reach the
 * action, so it is not the answer.
 */
export function boundKey(bindings: readonly Binding[], action: string, section: string): string | null {
  const own = bindings.filter((binding) => binding.section === section);
  const direct = own.find((binding) => binding.action === action);
  if (direct) return direct.keys;
  const reaches = (binding: Binding): boolean => !own.some((other) => sameKey(other.keys, binding.keys));
  const general = bindings.find(
    (binding) => binding.section === GLOBAL && binding.action === action && reaches(binding),
  );
  return general?.keys ?? null;
}

/** A key that was pressed: its whole spelling, and the character it types when it types one. */
export interface Press {
  readonly keystroke: string;
  readonly typed: string | null;
}

/**
 * Whether a press is of a key. A key that is one character, such as "?" or
 * "}", is also the press that types it: which key that is depends on the
 * keyboard's layout, and its spelling with Shift is not the same everywhere.
 */
export function pressIs(press: Press, keys: string): boolean {
  if (sameKey(press.keystroke, keys)) return true;
  return keys.length === 1 && press.typed === keys && writesText(press.keystroke);
}
