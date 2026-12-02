import { describe, expect, test } from "bun:test";
import { clashes, commandOn, keyGroups, paletteOf, sectionOf } from "@baton/kit/commands";
import { writesText } from "@baton/kit/keys";
import {
  BOUND_COMMANDS,
  COMMANDS,
  HAND_OVER,
  LIST_COMMANDS,
  listCommand,
  namedCommand,
  namesOf,
  SCOPES,
  scopesAt,
  scopesShown,
  selectedPlace,
  TAKE_LIST,
  type Where,
} from "@baton/projects/model/commands";

const NO_THREAD: Where = { threadOpen: false, inList: false };
const THREAD_OPEN: Where = { threadOpen: true, inList: false };
const IN_LIST: Where = { threadOpen: false, inList: true };
/** Every state the layout can be in. */
const EVERYWHERE: readonly Where[] = [true, false].flatMap((threadOpen) =>
  [true, false].map((inList) => ({ threadOpen, inList })),
);

describe("the commands of the projects mod", () => {
  test("each has a name of its own, and no two share a key in one state of the layout", () => {
    const ids = COMMANDS.map((command) => command.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(clashes(COMMANDS, EVERYWHERE.map(scopesAt))).toEqual([]);
    // The keys that Herdr binds are in one section of keys.json, where a key has one command, whatever applies.
    expect(clashes(BOUND_COMMANDS, [SCOPES.map((scope) => scope.id)])).toEqual([]);
  });

  test("each that Herdr binds has a key, with Command in it or a function key: a terminal with the keyboard takes the others", () => {
    const forTerminal = /^((shift|alt)-)*cmd-.+$|^(shift-)?f\d+$/;
    expect(COMMANDS.filter((command) => command.keys.length === 0)).toEqual([]);
    expect(BOUND_COMMANDS.flatMap((command) => command.keys).filter((key) => !forTerminal.test(key))).toEqual([]);
  });

  test("the moves on Vim's letters hold the same two keys as the moves on the arrows", () => {
    const keyOf = (id: string) => COMMANDS.find((command) => command.id === id)?.keys;
    expect([keyOf("left"), keyOf("right")]).toEqual([["cmd-alt-left"], ["cmd-alt-right"]]);
    const vim = COMMANDS.filter((command) => command.id.startsWith("vim-"));
    expect(vim.map((command) => [command.id, command.keys])).toEqual([
      ["vim-left", ["cmd-alt-h"]],
      ["vim-down", ["cmd-alt-j"]],
      ["vim-up", ["cmd-alt-k"]],
      ["vim-right", ["cmd-alt-l"]],
    ]);
    // The palette has the two moves by side; a move from the palette passes no key to Neovim.
    expect(vim.every((command) => command.unlisted === true)).toBe(true);
  });

  test("a name that keys.json gives is read as a command, or as none", () => {
    expect(namedCommand("resolve")).toBe("resolve");
    expect(namedCommand("select-1")).toBeNull();
    expect(namedCommand("toString")).toBeNull();
    expect(namedCommand("list-down")).toBeNull();
  });

  test("the command that hands work over is no command of the person", () => {
    expect(namedCommand(HAND_OVER)).toBeNull();
    expect(selectedPlace(HAND_OVER)).toBeNull();
    expect(COMMANDS.map((command) => command.id)).not.toContain(HAND_OVER);
  });

  test("a name that a command had before still runs the command that took its place", () => {
    expect(namedCommand("orchestrator")).toBe("left");
    expect(namedCommand("thread")).toBe("right");
    expect(namesOf("left")).toEqual(["left", "orchestrator"]);
    expect(namesOf("right")).toEqual(["right", "thread"]);
    expect(namesOf("resolve")).toEqual(["resolve"]);
  });

  test("select-1 to select-9 name a place of the project list, counted from 0", () => {
    expect(selectedPlace("select-1")).toBe(0);
    expect(selectedPlace("select-9")).toBe(8);
    const none = ["select-0", "select-10", "select-", "select-1.5", "select-x", "resolve"];
    const loose = ["select-01", "select-1.0", "select- 1", "select-1e0", "select-0x1", "select-+2", " select-1"];
    for (const name of [...none, ...loose]) expect(selectedPlace(name)).toBeNull();
  });

  test("each select command of the list names its own place", () => {
    const places = COMMANDS.map((command) => selectedPlace(command.id)).filter((place) => place !== null);
    expect(places).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe("the commands of the thread list", () => {
  test("have plain keys, which the list reads itself: none is in keys.json or in the palette", () => {
    expect(LIST_COMMANDS.flatMap((command) => command.keys).filter((key) => !writesText(key))).toEqual(["escape"]);
    const bound = Object.values(sectionOf("projects", BOUND_COMMANDS));
    expect(bound.filter((action) => action.startsWith("projects.list-"))).toEqual([]);
    expect(Object.keys(sectionOf("projects", BOUND_COMMANDS)).filter(writesText)).toEqual([]);
    expect(paletteOf("projects", "Projects", COMMANDS).filter((entry) => entry.command.includes(".list-"))).toEqual([]);
  });

  test("run on Vim's letters and the arrows, and on the letters of the commands on the open thread", () => {
    const pressed = (keystroke: string) =>
      commandOn(LIST_COMMANDS, { keystroke, typed: null }, false, ["list"])?.id ?? null;
    expect([pressed("j"), pressed("down")]).toEqual(["list-down", "list-down"]);
    expect([pressed("k"), pressed("up")]).toEqual(["list-up", "list-up"]);
    expect([pressed("enter"), pressed("l"), pressed("right")]).toEqual(["list-open", "list-open", "list-open"]);
    expect([pressed("escape"), pressed("h"), pressed("left")]).toEqual(["list-leave", "list-leave", "list-leave"]);
    // The same letters as Command with E, R and O on the open thread.
    expect([pressed("e"), pressed("r"), pressed("o")]).toEqual(["list-resolve", "list-review", "list-pull-request"]);
    expect(pressed("x")).toBeNull();
  });

  test("run on the plain key only: the same letter with Shift or Command held is no key of the list", () => {
    const pressed = (keystroke: string, typed: string | null) =>
      commandOn(LIST_COMMANDS, { keystroke, typed }, false, ["list"])?.id ?? null;
    expect(pressed("j", "j")).toBe("list-down");
    expect(pressed("shift-j", "J")).toBeNull();
    expect(pressed("cmd-e", null)).toBeNull();
    expect(pressed("shift-enter", null)).toBeNull();
  });

  test("are told apart from the commands of the layout by their name", () => {
    expect(listCommand("list-open")).toBe("list-open");
    expect(listCommand("resolve")).toBeNull();
    // What gives the list the keyboard is no command of a person.
    expect(listCommand(TAKE_LIST)).toBeNull();
    expect(namedCommand(TAKE_LIST)).toBeNull();
  });
});

describe("the sheet of the layout's keys", () => {
  const live = (where: Where) => keyGroups(COMMANDS, SCOPES, scopesAt(where)).map((group) => group.live);

  test("lights the group of the open thread only when it is told that there is one", () => {
    expect(live(NO_THREAD)).toEqual([true, false, false]);
    expect(live(THREAD_OPEN)).toEqual([true, true, false]);
  });

  test("lights the group of the thread list only while the list has the keyboard, beside the keys of the layout", () => {
    expect(live(IN_LIST)).toEqual([true, false, true]);
    expect(live({ threadOpen: true, inList: true })).toEqual([true, true, true]);
  });

  test("has the group of the thread list first while the list has the keyboard, and last else", () => {
    const order = (where: Where) => scopesShown(where).map((scope) => scope.id);
    expect(order(NO_THREAD)).toEqual(["layout", "thread", "list"]);
    expect(order(THREAD_OPEN)).toEqual(["layout", "thread", "list"]);
    expect(order(IN_LIST)).toEqual(["list", "layout", "thread"]);
  });

  test("shows every command: each has a scope that the sheet has a group for", () => {
    const shown: readonly string[] = SCOPES.map((scope) => scope.id);
    expect(COMMANDS.filter((command) => !shown.includes(command.scope))).toEqual([]);
  });

  test("has the commands on the open thread in a group of their own, and the nine select commands as one line", () => {
    const [layout, thread, list] = keyGroups(COMMANDS, SCOPES, scopesAt(THREAD_OPEN));
    expect(thread?.rows.map((row) => row.title)).toEqual([
      "Review the open thread",
      "Open the pull request of the open thread in the browser",
      "Resolve the open thread, or resume it when its session ended",
      "Rename the open thread",
    ]);
    expect(layout?.rows.at(-1)).toEqual({
      keys: ["cmd-1", "cmd-9"],
      through: true,
      title: "Show the project at that place of the list",
    });
    const vim = layout?.rows.find((row) => row.title.startsWith("Keyboard to the pane on that side"));
    expect([vim?.keys, vim?.through]).toEqual([["cmd-alt-h", "cmd-alt-l"], true]);
    expect(list?.rows.map((row) => row.keys[0])).toEqual(["j", "k", "enter", "e", "r", "o", "escape"]);
    // Each family is one line: the nine select commands, and the four moves on Vim's letters.
    const lines = (layout?.rows.length ?? 0) + (thread?.rows.length ?? 0) + (list?.rows.length ?? 0);
    expect(lines).toBe(COMMANDS.filter((command) => !command.family).length + 2);
  });
});
