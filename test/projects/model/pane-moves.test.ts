import { describe, expect, test } from "bun:test";
import { CLEAR_KEY, hasOwnPanes, moveFrom, moveOn, VIM_KEYS } from "@baton/projects/model/pane-moves";

describe("a move of the keyboard between the panes of the layout", () => {
  test("starts in the middle with the pane that Herdr picks on that side", () => {
    for (const direction of ["left", "down", "up", "right"] as const) {
      expect(moveFrom(direction, false)).toBe("pane");
    }
  });

  test("from the panel's thread goes to the orchestrator on the left, and nowhere on the other sides", () => {
    expect(moveFrom("left", true)).toBe("orchestrator");
    expect(moveFrom("right", true)).toBe("none");
    expect(moveFrom("up", true)).toBe("none");
    expect(moveFrom("down", true)).toBe("none");
  });

  test("to the right goes on to the panel's thread when Herdr found no pane there", () => {
    expect(moveOn("right", "p1", "p1", true)).toBe("thread");
    // Herdr moved to a pane of a split middle: that pane is where the move ends.
    expect(moveOn("right", "p1", "p2", true)).toBe("none");
    // The panel shows a list, or is hidden: there is no thread to go to.
    expect(moveOn("right", "p1", "p1", false)).toBe("none");
  });

  test("goes on to no thread on another side, also when Herdr found no pane", () => {
    expect(moveOn("left", "p1", "p1", true)).toBe("none");
    expect(moveOn("up", "p1", "p1", true)).toBe("none");
    expect(moveOn("down", "p1", "p1", true)).toBe("none");
  });
});

describe("Vim's keys for a move", () => {
  test("are Control with h, j, k and l, as the core spells a key", () => {
    expect(VIM_KEYS).toEqual({ left: "ctrl+h", down: "ctrl+j", up: "ctrl+k", right: "ctrl+l" });
  });

  test("go to a program that has panes of its own, as tmux gives them to Neovim and fzf", () => {
    expect(["nvim", "vim", "fzf"].map(hasOwnPanes)).toEqual([true, true, true]);
    expect(["claude", "shell", "program", "lazygit"].map(hasOwnPanes)).toEqual([false, false, false, false]);
    expect(hasOwnPanes(null)).toBe(false);
  });

  test("take the key that clears a terminal's screen, which a command of its own presses", () => {
    expect(CLEAR_KEY).toBe(VIM_KEYS.right);
  });
});
