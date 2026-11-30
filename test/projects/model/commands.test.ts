import { describe, expect, test } from "bun:test";
import { clashes } from "@baton/kit/commands";
import { COMMANDS, namedCommand, selectedPlace } from "@baton/projects/model/commands";

describe("the commands of the projects mod", () => {
  test("each has a name of its own, and no two share a key", () => {
    const ids = COMMANDS.map((command) => command.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(clashes(COMMANDS)).toEqual([]);
  });

  test("each has a key, with Command in it or a function key: a terminal with the keyboard takes the others", () => {
    const forTerminal = /^((shift|alt)-)*cmd-.+$|^(shift-)?f\d+$/;
    expect(COMMANDS.filter((command) => command.keys.length === 0)).toEqual([]);
    expect(COMMANDS.flatMap((command) => command.keys).filter((key) => !forTerminal.test(key))).toEqual([]);
  });

  test("a name that keys.json gives is read as a command, or as none", () => {
    expect(namedCommand("resolve")).toBe("resolve");
    expect(namedCommand("select-1")).toBeNull();
    expect(namedCommand("toString")).toBeNull();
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
