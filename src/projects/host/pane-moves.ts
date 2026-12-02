// The keyboard between the panes of the layout, as tmux moves it: by side,
// with the arrows or with Vim's keys. The rules are in `model/pane-moves.ts`.

import type { AsyncContext } from "gpui-kit";
import { focused, panes } from "herdr";
import { core, runCommand } from "../../kit/host";
import { reportFailure, reportFailureOf } from "../../kit/notices";
import { attemptSync } from "../../kit/result";
import { shownThread, type PanelState } from "../model/layout-tree";
import {
  hasOwnPanes,
  moveFrom,
  moveOn,
  panelShows,
  VIM_KEYS,
  type Direction,
  type Move,
  type Place,
} from "../model/pane-moves";
import { listHasKeyboard, takeListKeyboard } from "./list-keyboard";
import { focusOrchestrator, focusPanelThread, reportView } from "./navigation";
import { readPanel, SETTLE } from "./panel";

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

/** Where the keyboard is: in the right panel when its thread or the thread list has it. */
function placeOf(panel: PanelState): Place {
  const thread = shownThread(panel);
  const inThread = thread !== null && focusedTerminal() === thread;
  return inThread || listHasKeyboard() ? "panel" : "middle";
}

/** Goes where a move leads outside the panes that Herdr moves between. */
function go(move: Move): void {
  if (move === "orchestrator") focusOrchestrator();
  else if (move === "thread") focusPanelThread();
  else if (move === "list") takeListKeyboard(null);
}

/**
 * Moves the keyboard to the pane on a side. Herdr moves it between the panes
 * of the middle; the right panel is a pane to the right of them all, which
 * Herdr's own move does not reach. So a move to the right that Herdr could
 * not make, since no pane is there, goes on to the panel: to its thread, or
 * to the thread list.
 */
export function movePane(direction: Direction, cx: AsyncContext): void {
  const panel = readPanel();
  const start = moveFrom(direction, placeOf(panel));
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
      attemptSync(() => go(moveOn(direction, before, focusedPane(), panelShows(panel)))),
    );
  });
}

/** Presses a key in a terminal, through the core. */
function press(terminal: string, key: string): void {
  reportFailureOf("Could not pass the key to the terminal", () => core(["keys", terminal, key]));
}

/**
 * Moves the keyboard as tmux does on Vim's keys: a program with panes of its
 * own, such as Neovim, gets its own key for that side and moves inside
 * itself; any other terminal gives the keyboard to the pane on that side.
 * The thread list is no terminal: it gives the keyboard away as a pane does.
 */
export function movePaneAsTmux(direction: Direction, cx: AsyncContext): void {
  const terminal = focusedTerminal();
  if (terminal !== null && !listHasKeyboard() && hasOwnPanes(focusedProgram())) press(terminal, VIM_KEYS[direction]);
  else movePane(direction, cx);
}
