// The keyboard between the panes of the layout, as tmux moves it: by side,
// with the arrows or with Vim's keys. The rules are in `model/pane-moves.ts`.

import type { AsyncContext } from "gpui-kit";
import { focused, panes } from "herdr";
import { core, runCommand } from "../../kit/host";
import { reportFailure, reportFailureOf } from "../../kit/notices";
import { attemptSync } from "../../kit/result";
import { shownThread } from "../model/layout-tree";
import { CLEAR_KEY, hasOwnPanes, moveFrom, moveOn, VIM_KEYS, type Direction, type Move } from "../model/pane-moves";
import { focusOrchestrator, focusPanelThread, reportView } from "./navigation";
import { readPanel } from "./panel";

/**
 * How long after its command Herdr's own move shows in what has the keyboard,
 * in ms. The app applies a command after the mod's step ends, so the pane
 * with the keyboard is read a moment later. A person does not see the wait.
 */
const SETTLE = 60;

function focusedPane(): string | null {
  return focused()?.pane ?? null;
}

function focusedTerminal(): string | null {
  return focused()?.terminal ?? null;
}

/** The program of the terminal with the keyboard, by its key in Herdr's table: "nvim", "claude", "shell". */
function focusedProgram(): string | null {
  const terminal = focusedTerminal();
  return panes().find((pane) => pane.terminal === terminal)?.program.key ?? null;
}

/** Goes where a move leads outside the panes that Herdr moves between. */
function go(move: Move): void {
  if (move === "orchestrator") focusOrchestrator();
  else if (move === "thread") focusPanelThread();
}

/**
 * Moves the keyboard to the pane on a side. Herdr moves it between the panes
 * of the middle; the thread in the right panel is a pane to the right of them
 * all, which Herdr's own move does not reach. So a move to the right that
 * Herdr could not make, since no pane is there, goes on to that thread.
 */
export function movePane(direction: Direction, cx: AsyncContext): void {
  const thread = shownThread(readPanel());
  const start = moveFrom(direction, thread !== null && focusedTerminal() === thread);
  if (start !== "pane") {
    go(start);
    return;
  }
  const before = focusedPane();
  const moved = runCommand("pane.go", { direction });
  reportView(moved);
  if (!moved.ok) return;
  cx.timer.after(SETTLE, () => {
    reportFailure(
      "Could not move the keyboard",
      attemptSync(() => go(moveOn(direction, before, focusedPane(), thread !== null))),
    );
  });
}

/** Presses a key in a terminal, through the core. */
function press(terminal: string, key: string): void {
  reportFailureOf("Could not pass the key to the terminal", () => core(["keys", terminal, key]));
}

/**
 * Moves the keyboard as tmux does on Vim's keys: a program with panes of its
 * own, such as Neovim, gets the key and moves inside itself; any other
 * terminal gives the keyboard to the pane on that side.
 */
export function movePaneAsTmux(direction: Direction, cx: AsyncContext): void {
  const terminal = focusedTerminal();
  if (terminal !== null && hasOwnPanes(focusedProgram())) press(terminal, VIM_KEYS[direction]);
  else movePane(direction, cx);
}

/** Clears the screen of the terminal with the keyboard: the key for it is one that the moves took. */
export function clearTerminal(): void {
  const terminal = focusedTerminal();
  if (terminal !== null) press(terminal, CLEAR_KEY);
}
