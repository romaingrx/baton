// What each command of the mod does. Their names, words and keys are in
// `src/projects/model/commands.ts`.

import type { AsyncContext } from "gpui-kit";
import { nextCommand } from "herdr";
import { actionOf } from "../../kit/commands";
import { reportFailure } from "../../kit/notices";
import { attemptSync } from "../../kit/result";
import { MOD } from "../mod";
import { HAND_OVER, namedCommand, selectedPlace, type Named } from "../model/commands";
import { leadPull } from "../model/pulls";
import { takeHandedWork } from "./hand-over";
import type { Thread } from "../model/threads";
import {
  CHANGES,
  FILES,
  leaveThread,
  openNextWait,
  readOpenThread,
  selectProject,
  stepProject,
  stepThread,
  toggleRightPanel,
  toggleSide,
} from "./navigation";
import { openNewProjectDialog, openRenameProjectDialog, openReview, renameThread, toggleKeySheet } from "./overlays";
import { movePane, movePaneAsTmux } from "./pane-moves";
import { readScene } from "./snapshot";
import { settleThread } from "./thread-steps";

type Run = (cx: AsyncContext) => void;

/** A command on the open thread: the one with the keyboard, else the one the panel shows. Without one, it does nothing. */
function onOpenThread(act: (thread: Thread, cx: AsyncContext) => void): Run {
  return (cx) => {
    const thread = readOpenThread();
    if (thread) act(thread, cx);
  };
}

function openPullRequest(thread: Thread, cx: AsyncContext): void {
  const pull = leadPull(thread.pulls);
  if (pull) cx.open_url(pull.url);
}

function renameShownProject(): void {
  const { shown } = readScene();
  if (shown) openRenameProjectDialog(shown.name);
}

const RUN: Readonly<Record<Named, Run>> = {
  new: openNewProjectDialog,
  "next-waiting": openNextWait,
  next: () => stepProject(1),
  prev: () => stepProject(-1),
  "next-thread": () => stepThread(1),
  "prev-thread": () => stepThread(-1),
  threads: leaveThread,
  left: (cx) => movePane("left", cx),
  right: (cx) => movePane("right", cx),
  "vim-left": (cx) => movePaneAsTmux("left", cx),
  "vim-down": (cx) => movePaneAsTmux("down", cx),
  "vim-up": (cx) => movePaneAsTmux("up", cx),
  "vim-right": (cx) => movePaneAsTmux("right", cx),
  review: onOpenThread(openReview),
  "pull-request": onOpenThread(openPullRequest),
  resolve: onOpenThread(settleThread),
  "rename-thread": onOpenThread(renameThread),
  "rename-project": renameShownProject,
  files: () => toggleSide(FILES),
  changes: () => toggleSide(CHANGES),
  panel: toggleRightPanel,
  keys: toggleKeySheet,
};

/** Runs the command of a name that keys.json or the palette gave. A name that is no command does nothing. */
function run(name: string, cx: AsyncContext): void {
  const named = namedCommand(name);
  if (named) {
    RUN[named](cx);
    return;
  }
  if (name === HAND_OVER) {
    takeHandedWork();
    return;
  }
  const place = selectedPlace(name);
  if (place !== null) selectProject(place);
}

/**
 * Runs the commands as they come. A build of the mod that was replaced still
 * waits here: the use of `cx` ends its loop before it runs a command twice.
 * A command that throws has a bug: the loop says so and takes the next one.
 */
export async function runCommands(cx: AsyncContext): Promise<void> {
  for (;;) {
    const name = await nextCommand();
    cx.notify();
    reportFailure(
      `Could not run ${actionOf(MOD, name)}`,
      attemptSync(() => run(name, cx)),
    );
  }
}
