// How the keyboard moves between the panes of the layout: the panes of the
// middle, and the thread in the right panel beside them.

/** A side to move the keyboard to. */
export type Direction = "left" | "down" | "up" | "right";

/**
 * The key of each direction in Vim's way, as the core presses it into a
 * terminal: the keys that tmux with vim-tmux-navigator moves between panes
 * with.
 */
export const VIM_KEYS: Readonly<Record<Direction, string>> = {
  left: "ctrl+h",
  down: "ctrl+j",
  up: "ctrl+k",
  right: "ctrl+l",
};

/**
 * The key that clears the screen of a terminal. The move to the right takes
 * it from the terminal, so a command of its own presses it, as `prefix l`
 * does in tmux.
 */
export const CLEAR_KEY = VIM_KEYS.right;

/**
 * The programs that move between panes of their own with those keys, by their
 * key in Herdr's table of programs. They get the key, as tmux gives it to
 * them: a move inside Neovim is not a move out of it.
 */
const OWN_PANES: readonly string[] = ["nvim", "vim", "fzf"];

/** Whether the program of the terminal with the keyboard gets Vim's keys itself. */
export function hasOwnPanes(program: string | null): boolean {
  return program !== null && OWN_PANES.includes(program);
}

/** Where a move goes: to a pane of the middle that Herdr picks, to the orchestrator, to the panel's thread, or nowhere. */
export type Move = "pane" | "orchestrator" | "thread" | "none";

/**
 * Where a move starts for. The panel's thread is at the right of the middle,
 * and Herdr's own move does not know it: from that thread, a move to the left
 * goes to the middle, and no other move goes anywhere. From a pane of the
 * middle, Herdr picks the pane on that side.
 */
export function moveFrom(direction: Direction, inPanelThread: boolean): Move {
  if (!inPanelThread) return "pane";
  return direction === "left" ? "orchestrator" : "none";
}

/**
 * Where a move goes on, once Herdr moved in the middle: `before` and `after`
 * are the panes with the keyboard. A move to the right that found no pane
 * there goes to the panel's thread, when the panel shows one.
 */
export function moveOn(
  direction: Direction,
  before: string | null,
  after: string | null,
  panelHasThread: boolean,
): Move {
  return direction === "right" && before === after && panelHasThread ? "thread" : "none";
}
