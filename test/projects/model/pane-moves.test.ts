import { describe, expect, test } from "bun:test";
import { hasOwnPanes, moveFrom, moveOn, panelShows, VIM_KEYS } from "@baton/projects/model/pane-moves";

describe("a move of the keyboard between the panes of the layout", () => {
  test("starts in the middle with the pane that Herdr picks on that side", () => {
    for (const direction of ["left", "down", "up", "right"] as const) {
      expect(moveFrom(direction, "middle")).toBe("pane");
    }
  });

  test("from the right panel goes to the orchestrator on the left, and nowhere on the other sides", () => {
    expect(moveFrom("left", "panel")).toBe("orchestrator");
    expect(moveFrom("right", "panel")).toBe("none");
    expect(moveFrom("up", "panel")).toBe("none");
    expect(moveFrom("down", "panel")).toBe("none");
  });

  test("to the right goes on to what the panel shows when Herdr found no pane there", () => {
    expect(moveOn("right", "p1", "p1", "thread")).toBe("thread");
    expect(moveOn("right", "p1", "p1", "list")).toBe("list");
    // Herdr moved to a pane of a split middle: that pane is where the move ends.
    expect(moveOn("right", "p1", "p2", "thread")).toBe("none");
    expect(moveOn("right", "p1", "p2", "list")).toBe("none");
    // The panel shows Files or Changes, or is hidden: nothing there takes the keyboard.
    expect(moveOn("right", "p1", "p1", "other")).toBe("none");
  });

  test("finds in the panel what can take the keyboard: its thread, or its thread list while that shows", () => {
    const panel = { hidden: false, active: "threads", thread: null, drawer: null };
    expect(panelShows(panel)).toBe("list");
    expect(panelShows({ ...panel, active: "thread", thread: "t7" })).toBe("thread");
    // The layout keeps the terminal of the last thread while the panel shows the list.
    expect(panelShows({ ...panel, thread: "t7" })).toBe("list");
    expect(panelShows({ ...panel, active: "files" })).toBe("other");
    expect(panelShows({ ...panel, active: "changes" })).toBe("other");
    expect(panelShows({ ...panel, hidden: true })).toBe("other");
    expect(panelShows({ ...panel, hidden: true, active: "thread", thread: "t7" })).toBe("other");
  });

  test("goes on to the panel on no other side, also when Herdr found no pane", () => {
    expect(moveOn("left", "p1", "p1", "thread")).toBe("none");
    expect(moveOn("up", "p1", "p1", "list")).toBe("none");
    expect(moveOn("down", "p1", "p1", "thread")).toBe("none");
  });
});

describe("the keys of a program with panes of its own", () => {
  test("are Control with h, j, k and l, as the core spells a key, whatever keys the layout moves on", () => {
    expect(VIM_KEYS).toEqual({ left: "ctrl+h", down: "ctrl+j", up: "ctrl+k", right: "ctrl+l" });
  });

  test("go to Neovim, Vim and fzf, as tmux gives them theirs, and to no other program", () => {
    expect(["nvim", "vim", "fzf"].map(hasOwnPanes)).toEqual([true, true, true]);
    expect(["claude", "shell", "program", "lazygit"].map(hasOwnPanes)).toEqual([false, false, false, false]);
    expect(hasOwnPanes(null)).toBe(false);
  });
});
