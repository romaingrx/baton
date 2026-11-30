import { describe, expect, test } from "bun:test";
import { clashes, commandOn } from "@baton/kit/commands";
import { commandNamed, COMMANDS, tipOf } from "@baton/review/model/commands";

describe("the commands of the review", () => {
  test("each has a name of its own, and no two share a key", () => {
    const ids = COMMANDS.map((command) => command.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(clashes(COMMANDS)).toEqual([]);
  });

  test("a name that Herdr sends is read as a command, or as none", () => {
    expect(commandNamed("send")).toBe("send");
    expect(commandNamed("focus")).toBeNull();
  });

  test("a tooltip says what its command does, and names its first key", () => {
    expect(tipOf("refresh")).toBe("Read the diff again (R)");
  });

  test("while the person writes a comment, only Escape and the keys with Command run a command", () => {
    const typing = (keystroke: string, typed: string | null = null) =>
      commandOn(COMMANDS, { keystroke, typed }, true)?.id ?? null;
    expect(typing("j", "j")).toBeNull();
    expect(typing("enter")).toBeNull();
    expect(typing("shift-/", "?")).toBeNull();
    expect(typing("escape")).toBe("back");
    expect(typing("cmd-enter")).toBe("keep");
    expect(typing("cmd-g")).toBe("reply");
    expect(typing("cmd-s")).toBe("send");
  });

  test("with the keyboard on the diff, a plain key runs its command", () => {
    const pressed = (keystroke: string, typed: string | null = null) =>
      commandOn(COMMANDS, { keystroke, typed }, false)?.id ?? null;
    expect(pressed("j", "j")).toBe("next-line");
    expect(pressed("shift-down")).toBe("more-below");
    expect(pressed("shift-]", "}")).toBe("next-pull");
    expect(pressed("enter")).toBe("comment");
    expect(pressed("shift-/", "?")).toBe("keys");
  });
});
