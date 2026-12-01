import { describe, expect, test } from "bun:test";
import { boundKey, formatKey, pressIs, sameKey, withKey, writesText, type Binding } from "@baton/kit/keys";

describe("a key in Herdr's spelling", () => {
  test("is the same key in whatever order its held keys are written", () => {
    expect(sameKey("shift-cmd-r", "cmd-shift-r")).toBe(true);
    expect(sameKey("cmd-r", "cmd-shift-r")).toBe(false);
    expect(sameKey("cmd--", "cmd--")).toBe(true);
    expect(sameKey("cmd--", "cmd-=")).toBe(false);
  });

  test("with a held key of a name that is not one is no other key", () => {
    expect(sameKey("command-r", "r")).toBe(false);
    expect(sameKey("fn-f2", "f2")).toBe(false);
    expect(sameKey("fn-cmd-r", "cmd-fn-r")).toBe(true);
  });

  test("reads as the signs of a Mac keyboard", () => {
    expect(formatKey("cmd-shift-r")).toBe("⇧⌘R");
    expect(formatKey("cmd-alt-]")).toBe("⌥⌘]");
    expect(formatKey("escape")).toBe("Esc");
    expect(formatKey("cmd-enter")).toBe("⌘↩");
    expect(formatKey("shift-f2")).toBe("⇧F2");
    expect(formatKey("cmd--")).toBe("⌘-");
    expect(formatKey("?")).toBe("?");
  });

  test("writes into a text field unless Command, Control or Option is held, or it is Escape", () => {
    expect(writesText("j")).toBe(true);
    expect(writesText("shift-j")).toBe(true);
    expect(writesText("enter")).toBe(true);
    expect(writesText("escape")).toBe(false);
    expect(writesText("f2")).toBe(false);
    expect(writesText("shift-f2")).toBe(false);
    expect(writesText("cmd-enter")).toBe(false);
    expect(writesText("alt-a")).toBe(false);
    expect(writesText("ctrl-shift-k")).toBe(false);
  });

  test("is added to a tooltip when there is one", () => {
    expect(withKey("Review its branch", "cmd-r")).toBe("Review its branch (⌘R)");
    expect(withKey("Review its branch", null)).toBe("Review its branch");
  });
});

describe("the key that a person presses for an action", () => {
  const bindings: Binding[] = [
    { section: "global", keys: "cmd-y", action: "projects.review" },
    { section: "layout:projects", keys: "cmd-r", action: "projects.review" },
    { section: "global", keys: "cmd-t", action: "tab.new" },
    { section: "global", keys: "cmd-shift-e", action: "projects.panel" },
    { section: "layout:projects", keys: "shift-cmd-e", action: "projects.resolve" },
    { section: "terminal", keys: "cmd-u", action: "projects.files" },
  ];
  const key = (action: string) => boundKey(bindings, action, "layout:projects");

  test("is the one of the mod's section, else the one of the global section", () => {
    expect(key("projects.review")).toBe("cmd-r");
    expect(key("tab.new")).toBe("cmd-t");
  });

  test("is no global key that the mod's section binds to something else: that key does not reach the action", () => {
    expect(key("projects.panel")).toBeNull();
    expect(key("projects.resolve")).toBe("shift-cmd-e");
  });

  test("is none for an action that no key is bound to, or only in a section that applies somewhere else", () => {
    expect(key("projects.changes")).toBeNull();
    expect(key("projects.files")).toBeNull();
  });
});

describe("a press", () => {
  test("is of a key with the same spelling", () => {
    expect(pressIs({ keystroke: "cmd-shift-s", typed: null }, "shift-cmd-s")).toBe(true);
    expect(pressIs({ keystroke: "j", typed: "j" }, "j")).toBe(true);
    expect(pressIs({ keystroke: "shift-j", typed: "J" }, "j")).toBe(false);
    expect(pressIs({ keystroke: "shift-j", typed: "J" }, "shift-j")).toBe(true);
  });

  test("is of a one-character key when it types that character, however the layout spells the press", () => {
    expect(pressIs({ keystroke: "shift-/", typed: "?" }, "?")).toBe(true);
    expect(pressIs({ keystroke: "?", typed: "?" }, "?")).toBe(true);
    expect(pressIs({ keystroke: "shift-]", typed: "}" }, "}")).toBe(true);
  });

  test("with Command or Option is not the key of the character it would type", () => {
    expect(pressIs({ keystroke: "alt-shift-/", typed: "?" }, "?")).toBe(false);
    expect(pressIs({ keystroke: "cmd-j", typed: "j" }, "j")).toBe(false);
  });
});
