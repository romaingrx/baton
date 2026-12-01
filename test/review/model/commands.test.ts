import { describe, expect, test } from "bun:test";
import { clashes, commandOn, keyGroups } from "@baton/kit/commands";
import {
  commandNamed,
  COMMANDS,
  SCOPES,
  scopesAt,
  tipOf,
  type Field,
  type ReviewScope,
  type Where,
} from "@baton/review/model/commands";

const FIELDS: readonly (Field | null)[] = [null, "comment", "note", "filter"];
/** Every state the review can be in. */
const EVERYWHERE: readonly Where[] = [true, false].flatMap((commenting) =>
  FIELDS.map((typingIn) => ({ commenting, typingIn })),
);

const ON_DIFF: Where = { commenting: false, typingIn: null };
const IN_COMMENT: Where = { commenting: true, typingIn: "comment" };
const IN_NOTE: Where = { commenting: false, typingIn: "note" };
const IN_FILTER: Where = { commenting: false, typingIn: "filter" };

/** The command that a key runs in a state of the review. A field has the keyboard while the person types in it. */
function pressed(where: Where, keystroke: string, typed: string | null = null): string | null {
  return commandOn(COMMANDS, { keystroke, typed }, where.typingIn !== null, scopesAt(where))?.id ?? null;
}

describe("the commands of the review", () => {
  test("each has a name of its own, and no two share a key in one state of the review", () => {
    const ids = COMMANDS.map((command) => command.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(clashes(COMMANDS, EVERYWHERE.map(scopesAt))).toEqual([]);
  });

  test("each has a scope that the review's list of keys shows", () => {
    const shown: readonly ReviewScope[] = SCOPES.map((scope) => scope.id);
    expect(COMMANDS.filter((command) => !shown.includes(command.scope))).toEqual([]);
  });

  test("a name that Herdr sends is read as a command, or as none", () => {
    expect(commandNamed("send")).toBe("send");
    expect(commandNamed("focus")).toBeNull();
  });

  test("a tooltip says what its command does, and names its first key", () => {
    expect(tipOf("refresh")).toBe("Read the diff again (R)");
  });
});

describe("where a command of the review applies", () => {
  test("an open comment comes first, then the note on the branch, then the diff", () => {
    expect(scopesAt(ON_DIFF)).toEqual(["diff", "anywhere"]);
    expect(scopesAt(IN_COMMENT)).toEqual(["comment", "anywhere"]);
    expect(scopesAt({ commenting: true, typingIn: "note" })).toEqual(["comment", "anywhere"]);
    expect(scopesAt(IN_NOTE)).toEqual(["note", "anywhere"]);
    expect(scopesAt(IN_FILTER)).toEqual(["anywhere"]);
  });

  test("with the keyboard on the diff, a plain key runs its command", () => {
    expect(pressed(ON_DIFF, "j", "j")).toBe("next-line");
    expect(pressed(ON_DIFF, "shift-down")).toBe("more-below");
    expect(pressed(ON_DIFF, "shift-]", "}")).toBe("next-pull");
    expect(pressed(ON_DIFF, "enter")).toBe("comment");
    expect(pressed(ON_DIFF, "shift-/", "?")).toBe("keys");
  });

  test("while the person writes a comment, only Escape and the keys with Command run a command", () => {
    expect(pressed(IN_COMMENT, "j", "j")).toBeNull();
    expect(pressed(IN_COMMENT, "enter")).toBeNull();
    expect(pressed(IN_COMMENT, "shift-/", "?")).toBeNull();
    expect(pressed(IN_COMMENT, "escape")).toBe("back");
    expect(pressed(IN_COMMENT, "cmd-enter")).toBe("keep");
    expect(pressed(IN_COMMENT, "cmd-g")).toBe("reply");
    expect(pressed(IN_COMMENT, "cmd-shift-backspace")).toBe("delete");
  });

  test("Command with Enter sends the form the person is in: the comment, or the review from the note", () => {
    expect(pressed(IN_COMMENT, "cmd-enter")).toBe("keep");
    expect(pressed(IN_NOTE, "cmd-enter")).toBe("send");
  });

  test("Command with Enter sends no review from the diff or the filter: a second press after a comment is kept does nothing", () => {
    expect(pressed(ON_DIFF, "cmd-enter")).toBeNull();
    expect(pressed(IN_FILTER, "cmd-enter")).toBeNull();
    expect(pressed(IN_FILTER, "escape")).toBe("back");
  });

  test("the sheet of keys lights the groups of what applies now", () => {
    const live = (where: Where) =>
      keyGroups(COMMANDS, SCOPES, scopesAt(where))
        .filter((group) => group.live)
        .map((group) => group.title);
    expect(live(ON_DIFF)).toEqual(["On the diff", "Anywhere in the review"]);
    expect(live(IN_COMMENT)).toEqual(["In a comment", "Anywhere in the review"]);
    expect(live(IN_NOTE)).toEqual(["In the note on the branch", "Anywhere in the review"]);
  });
});
