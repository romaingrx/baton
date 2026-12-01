import { describe, expect, test } from "bun:test";
import {
  clashes,
  commandOn,
  keyGroups,
  keyOf,
  paletteOf,
  sectionOf,
  tableOf,
  titleOf,
  type Command,
} from "@baton/kit/commands";

type Scope = "list" | "field" | "anywhere";

const COMMANDS: readonly Command<string, Scope>[] = [
  { id: "open", title: "Open it", words: "show", keys: ["cmd-o"], scope: "anywhere" },
  { id: "next", title: "Next one", keys: ["j", "down"], scope: "list" },
  { id: "back", title: "Go back", keys: ["escape"], scope: "anywhere" },
  { id: "keys", title: "Show a | b", keys: ["?"], scope: "list" },
  { id: "pick", title: "Pick it", keys: ["cmd-enter"], scope: "list" },
  { id: "send", title: "Send it", keys: ["cmd-enter"], scope: "field" },
  { id: "select-1", title: "Show the first", keys: ["cmd-1"], scope: "anywhere", unlisted: true, family: "Show one" },
  { id: "select-2", title: "Show the second", keys: ["cmd-2"], scope: "anywhere", unlisted: true, family: "Show one" },
  { id: "select-3", title: "Show the third", keys: ["cmd-3"], scope: "anywhere", unlisted: true, family: "Show one" },
];

/** The scopes that apply together: on the list, or in the field. */
const STATES: readonly (readonly Scope[])[] = [
  ["list", "anywhere"],
  ["field", "anywhere"],
];

describe("what is made from a list of commands", () => {
  test("the palette has each command but the unlisted ones, with its words when it has some", () => {
    expect(paletteOf("mod", "Group", COMMANDS.slice(0, 4))).toEqual([
      { title: "Open it", command: "mod.open", group: "Group", words: "show" },
      { title: "Next one", command: "mod.next", group: "Group" },
      { title: "Go back", command: "mod.back", group: "Group" },
      { title: "Show a | b", command: "mod.keys", group: "Group" },
    ]);
    expect(paletteOf("mod", "Group", COMMANDS.slice(6))).toEqual([]);
  });

  test("the section of keys.json binds each key of each command", () => {
    expect(sectionOf("mod", [...COMMANDS.slice(0, 4), ...COMMANDS.slice(6, 7)])).toEqual({
      "cmd-o": "mod.open",
      j: "mod.next",
      down: "mod.next",
      escape: "mod.back",
      "?": "mod.keys",
      "cmd-1": "mod.select-1",
    });
  });

  test("the table of a guide has a row for each command, with where it applies and a bar that is no end of a cell", () => {
    const scopes = [
      { id: "list", title: "On the list" },
      { id: "anywhere", title: "Any | where" },
    ] as const;
    expect(tableOf("mod", COMMANDS.slice(1, 4), scopes).split("\n")).toEqual([
      "| Key | Where | Command | What it does |",
      "|---|---|---|---|",
      "| `J` or `↓` | On the list | `mod.next` | Next one |",
      "| `Esc` | Any \\| where | `mod.back` | Go back |",
      "| `?` | On the list | `mod.keys` | Show a \\| b |",
    ]);
  });

  test("a hint is the first key of a command, and a button says what its command does", () => {
    expect(keyOf(COMMANDS, "next")).toBe("j");
    expect(keyOf(COMMANDS, "none")).toBeNull();
    expect(titleOf(COMMANDS, "open")).toBe("Open it");
  });
});

describe("a clash of keys", () => {
  test("is a key that two commands have at one time", () => {
    expect(clashes(COMMANDS, STATES)).toEqual([]);
    const other: Command<string, Scope> = { id: "other", title: "Other", keys: ["down", "x"], scope: "list" };
    expect(clashes([...COMMANDS, other], STATES)).toEqual(["down"]);
  });

  test("is none for two commands that never apply at one time", () => {
    // `pick` and `send` share a key: one is of the list, the other of the field.
    expect(clashes(COMMANDS, STATES)).toEqual([]);
    expect(clashes(COMMANDS, [["list", "field"]])).toEqual(["cmd-enter"]);
  });

  test("is found in whatever order the held keys are written, and with a command that applies anywhere", () => {
    const twice: Command<string, Scope>[] = [
      { id: "a", title: "A", keys: ["cmd-shift-r"], scope: "anywhere" },
      { id: "b", title: "B", keys: ["shift-cmd-r"], scope: "field" },
    ];
    expect(clashes(twice, STATES)).toEqual(["shift-cmd-r"]);
  });
});

describe("the command of a press", () => {
  const press = (keystroke: string, typed: string | null = null) => ({ keystroke, typed });
  const onList = STATES[0] ?? [];
  const inField = STATES[1] ?? [];

  test("is the one that has the key", () => {
    expect(commandOn(COMMANDS, press("down"), false, onList)?.id).toBe("next");
    expect(commandOn(COMMANDS, press("shift-/", "?"), false, onList)?.id).toBe("keys");
    expect(commandOn(COMMANDS, press("x", "x"), false, onList)).toBeNull();
  });

  test("is one whose scope applies now: the same key runs another command in another state", () => {
    expect(commandOn(COMMANDS, press("cmd-enter"), false, onList)?.id).toBe("pick");
    expect(commandOn(COMMANDS, press("cmd-enter"), true, inField)?.id).toBe("send");
    expect(commandOn(COMMANDS, press("down"), false, inField)).toBeNull();
    expect(commandOn(COMMANDS, press("cmd-enter"), false, ["anywhere"])).toBeNull();
  });

  test("is none for a key that writes, while the person types in a field", () => {
    expect(commandOn(COMMANDS, press("j", "j"), true, onList)).toBeNull();
    expect(commandOn(COMMANDS, press("shift-/", "?"), true, onList)).toBeNull();
  });

  test("is still the one of Escape or of a key with Command, while the person types", () => {
    expect(commandOn(COMMANDS, press("escape"), true, inField)?.id).toBe("back");
    expect(commandOn(COMMANDS, press("cmd-o"), true, inField)?.id).toBe("open");
  });
});

describe("the commands for a sheet of keys", () => {
  const scopes = [
    { id: "list", title: "On the list" },
    { id: "field", title: "In the field" },
    { id: "anywhere", title: "Anywhere" },
  ] as const;
  const groups = keyGroups(COMMANDS, scopes, ["list", "anywhere"]);

  test("are in one group for each scope, in the order given, with whether the scope applies now", () => {
    expect(groups.map(({ title, live }) => [title, live])).toEqual([
      ["On the list", true],
      ["In the field", false],
      ["Anywhere", true],
    ]);
    expect(groups[0]?.rows.map((row) => row.title)).toEqual(["Next one", "Show a | b", "Pick it"]);
    expect(groups[1]?.rows).toEqual([{ keys: ["cmd-enter"], through: false, title: "Send it" }]);
  });

  test("show a family of commands as one line, from its first key to its last, where its first command is", () => {
    expect(groups[2]?.rows).toEqual([
      { keys: ["cmd-o"], through: false, title: "Open it" },
      { keys: ["escape"], through: false, title: "Go back" },
      { keys: ["cmd-1", "cmd-3"], through: true, title: "Show one" },
    ]);
  });

  test("show the keys that a person has for a command, when told how to find them", () => {
    const mine = keyGroups(COMMANDS, scopes, [], (command) => (command.id === "next" ? ["cmd-y"] : []));
    expect(mine[0]?.rows[0]).toEqual({ keys: ["cmd-y"], through: false, title: "Next one" });
    expect(mine[0]?.rows[1]?.keys).toEqual([]);
    // A family of commands without a key has none to show either.
    expect(mine[2]?.rows[2]).toEqual({ keys: [], through: false, title: "Show one" });
    expect(mine.every((group) => !group.live)).toBe(true);
  });

  test("show a family from the first of its commands that has a key to the last one that has", () => {
    const family = (bound: readonly string[]) =>
      keyGroups(COMMANDS, scopes, [], (command) => (bound.includes(command.id) ? command.keys : []))[2]?.rows[2];
    expect(family(["select-2", "select-3"])).toEqual({ keys: ["cmd-2", "cmd-3"], through: true, title: "Show one" });
    expect(family(["select-1", "select-2"])).toEqual({ keys: ["cmd-1", "cmd-2"], through: true, title: "Show one" });
    // One key is no row of keys.
    expect(family(["select-2"])).toEqual({ keys: ["cmd-2"], through: false, title: "Show one" });
  });

  test("leave out a command whose scope is not one of the sheet's: a test of each mod refuses such a command", () => {
    const some = keyGroups(COMMANDS, scopes.slice(0, 1), ["list"]);
    expect(some.flatMap((group) => group.rows).map((row) => row.title)).toEqual(["Next one", "Show a | b", "Pick it"]);
  });
});
