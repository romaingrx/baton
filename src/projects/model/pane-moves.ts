// How the keyboard moves between the panes of the layout: the panes of the
// middle, and the right panel beside them, with its thread or its thread list.

import { shownThread, THREAD_LIST, type PanelState } from "./layout-tree";

/** A side to move the keyboard to. */
export type Direction = "left" | "down" | "up" | "right";

/**
 * The key that a program with panes of its own moves to each side with, as
 * the core presses it into a terminal: Control with Vim's letter, the keys of
 * vim-tmux-navigator. They are that program's keys, whatever keys the layout
 * has for its own moves.
 */
export const VIM_KEYS: Readonly<Record<Direction, string>> = {
  left: "ctrl+h",
  down: "ctrl+j",
  up: "ctrl+k",
  right: "ctrl+l",
};

/**
 * The programs that move between panes of their own with those keys, by their
 * key in Herdr's table of programs. They get their key, as tmux gives it to
 * them: a move inside Neovim is not a move out of it.
 */
const OWN_PANES: readonly string[] = ["nvim", "vim", "fzf"];

/** Whether the program of the terminal with the keyboard gets Vim's keys itself. */
export function hasOwnPanes(program: string | null): boolean {
  return program !== null && OWN_PANES.includes(program);
}

/**
 * Where a move goes: to a pane of the middle that Herdr picks, to the
 * orchestrator, to what the right panel shows (a thread, or the thread list),
 * or nowhere.
 */
export type Move = "pane" | "orchestrator" | "thread" | "list" | "none";

/** Where the keyboard is: in a pane of the middle, or in the right panel. */
export type Place = "middle" | "panel";

/** What the right panel shows that can take the keyboard: a thread, the thread list, or neither. */
export type PanelShows = "thread" | "list" | "other";

/** What the panel shows now. A hidden panel, and Files or Changes, take no keyboard. */
export function panelShows(panel: PanelState): PanelShows {
  if (shownThread(panel) !== null) return "thread";
  return !panel.hidden && panel.active === THREAD_LIST ? "list" : "other";
}

/**
 * Where a move starts for. The right panel is at the right of the middle, and
 * Herdr's own move does not know it: from the panel, a move to the left goes
 * to the middle, and no other move goes anywhere. From a pane of the middle,
 * Herdr picks the pane on that side.
 */
export function moveFrom(direction: Direction, place: Place): Move {
  if (place === "middle") return "pane";
  return direction === "left" ? "orchestrator" : "none";
}

/**
 * Where a move goes on, once Herdr moved in the middle: `before` and `after`
 * are the panes with the keyboard. A move to the right that found no pane
 * there goes to what the panel shows, when that can take the keyboard.
 */
export function moveOn(direction: Direction, before: string | null, after: string | null, panel: PanelShows): Move {
  if (direction !== "right" || before !== after || panel === "other") return "none";
  return panel;
}
