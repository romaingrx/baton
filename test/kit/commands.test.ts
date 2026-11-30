import { describe, expect, test } from "bun:test";
import { clashes, commandOn, keyOf, paletteOf, sectionOf, tableOf, titleOf, type Command } from "@baton/kit/commands";

const COMMANDS: readonly Command[] = [
  { id: "open", title: "Open it", words: "show", keys: ["cmd-o"] },
  { id: "next", title: "Next one", keys: ["j", "down"] },
  { id: "back", title: "Go back", keys: ["escape"] },
  { id: "keys", title: "Show a | b", keys: ["?"] },
  { id: "select-1", title: "Show the first", keys: ["cmd-1"], unlisted: true },
];

describe("what is made from a list of commands", () => {
  test("the palette has each command but the unlisted ones, with its words when it has some", () => {
    expect(paletteOf("mod", "Group", COMMANDS)).toEqual([
      { title: "Open it", command: "mod.open", group: "Group", words: "show" },
      { title: "Next one", command: "mod.next", group: "Group" },
      { title: "Go back", command: "mod.back", group: "Group" },
      { title: "Show a | b", command: "mod.keys", group: "Group" },
    ]);
  });

  test("the section of keys.json binds each key of each command", () => {
    expect(sectionOf("mod", COMMANDS)).toEqual({
      "cmd-o": "mod.open",
      j: "mod.next",
      down: "mod.next",
      escape: "mod.back",
      "?": "mod.keys",
      "cmd-1": "mod.select-1",
    });
  });

  test("the table of a guide has a row for each command, with a bar that is no end of a cell", () => {
    expect(tableOf("mod", COMMANDS.slice(1, 4)).split("\n")).toEqual([
      "| Key | Command | What it does |",
      "|---|---|---|",
      "| `J` or `↓` | `mod.next` | Next one |",
      "| `Esc` | `mod.back` | Go back |",
      "| `?` | `mod.keys` | Show a \\| b |",
    ]);
  });

  test("a hint is the first key of a command", () => {
    expect(keyOf(COMMANDS, "next")).toBe("j");
    expect(keyOf(COMMANDS, "none")).toBeNull();
  });

  test("a key that two commands have is a clash, in whatever order its held keys are written", () => {
    expect(clashes(COMMANDS)).toEqual([]);
    expect(clashes([...COMMANDS, { id: "other", title: "Other", keys: ["down", "x"] }])).toEqual(["down"]);
    const twice: Command[] = [
      { id: "a", title: "A", keys: ["cmd-shift-r"] },
      { id: "b", title: "B", keys: ["shift-cmd-r"] },
    ];
    expect(clashes(twice)).toEqual(["shift-cmd-r"]);
  });

  test("a button says what its command does", () => {
    expect(titleOf(COMMANDS, "open")).toBe("Open it");
  });
});

describe("the command of a press", () => {
  const press = (keystroke: string, typed: string | null = null) => ({ keystroke, typed });

  test("is the one that has the key", () => {
    expect(commandOn(COMMANDS, press("down"), false)?.id).toBe("next");
    expect(commandOn(COMMANDS, press("shift-/", "?"), false)?.id).toBe("keys");
    expect(commandOn(COMMANDS, press("x", "x"), false)).toBeNull();
  });

  test("is none for a key that writes, while the person types in a field", () => {
    expect(commandOn(COMMANDS, press("j", "j"), true)).toBeNull();
    expect(commandOn(COMMANDS, press("shift-/", "?"), true)).toBeNull();
  });

  test("is still the one of Escape or of a key with Command, while the person types", () => {
    expect(commandOn(COMMANDS, press("escape"), true)?.id).toBe("back");
    expect(commandOn(COMMANDS, press("cmd-o"), true)?.id).toBe("open");
  });
});
