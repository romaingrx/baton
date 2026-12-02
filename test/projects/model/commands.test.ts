import { describe, expect, test } from "bun:test";
import { clashes, keyGroups } from "@baton/kit/commands";
import {
  COMMANDS,
  HAND_OVER,
  namedCommand,
  namesOf,
  SCOPES,
  scopesAt,
  selectedPlace,
} from "@baton/projects/model/commands";

describe("the commands of the projects mod", () => {
  test("each has a name of its own, and no two share a key", () => {
    const ids = COMMANDS.map((command) => command.id);
    expect(new Set(ids).size).toBe(ids.length);
    // The keys are in one section of keys.json, where a key has one command, whatever applies.
    expect(clashes(COMMANDS, [SCOPES.map((scope) => scope.id)])).toEqual([]);
  });

  test("each has a key, with Command in it or a function key: a terminal with the keyboard takes the others", () => {
    const forTerminal = /^((shift|alt)-)*cmd-.+$|^(shift-)?f\d+$/;
    expect(COMMANDS.filter((command) => command.keys.length === 0)).toEqual([]);
    expect(COMMANDS.flatMap((command) => command.keys).filter((key) => !forTerminal.test(key))).toEqual([]);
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

describe("the sheet of the layout's keys", () => {
  test("lights the group of the open thread only when it is told that there is one", () => {
    const live = (threadOpen: boolean) => keyGroups(COMMANDS, SCOPES, scopesAt(threadOpen)).map((group) => group.live);
    expect(live(false)).toEqual([true, false]);
    expect(live(true)).toEqual([true, true]);
  });

  test("shows every command: each has a scope that the sheet has a group for", () => {
    const shown: readonly string[] = SCOPES.map((scope) => scope.id);
    expect(COMMANDS.filter((command) => !shown.includes(command.scope))).toEqual([]);
  });

  test("has the commands on the open thread in a group of their own, and the nine select commands as one line", () => {
    const [layout, thread] = keyGroups(COMMANDS, SCOPES, scopesAt(true));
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
    // Each family is one line: the nine select commands, and the four moves as in tmux.
    const lines = (layout?.rows.length ?? 0) + (thread?.rows.length ?? 0);
    expect(lines).toBe(COMMANDS.filter((command) => !command.family).length + 2);
  });
});
