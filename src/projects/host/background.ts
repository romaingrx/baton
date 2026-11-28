import type { AsyncContext } from "gpui-kit";
import { checking, nextCommand, setBadge, window } from "herdr";
import { putKit } from "./agent";
import { reportFailure, reportFailureOf } from "../../kit/notices";
import { openNewProjectDialog, openReview } from "./overlays";
import { staleMachines } from "../model/agent-kit";
import { MOD } from "../../kit/mod";
import { openNextWait, selectProject, showThreadList, stepProject } from "./navigation";
import { readPanel } from "./panel";
import { pullPoll } from "./pull-reader";
import { attemptSync } from "../../kit/result";
import { readScene } from "./snapshot";
import { threadAt } from "../model/threads";
import { waits } from "../model/waits";

/** How often the waits are looked at. */
const LOOK_EVERY = 5_000;
/** How often the threads' pull requests are read again. */
const PULLS_EVERY = 120_000;

/** `select-1` to `select-9` show the project at that place in the list, as a number key does for a tab. */
const SELECT = Object.fromEntries(
  Array.from({ length: 9 }, (_, index) => [`select-${index + 1}`, () => selectProject(index)] as const),
);

/** Opens the review of the thread that is open in the panel. */
function reviewOpenThread(): void {
  const { snapshot, projects } = readScene();
  const thread = threadAt(snapshot, projects, readPanel().thread);
  if (thread) openReview(thread);
}

/** The mod's commands, for keys.json (`projects.<name>`) and the command palette. */
const COMMANDS: Readonly<Record<string, () => void>> = {
  ...SELECT,
  new: openNewProjectDialog,
  next: () => stepProject(1),
  prev: () => stepProject(-1),
  "next-waiting": openNextWait,
  threads: showThreadList,
  review: reviewOpenThread,
};

/**
 * Runs the commands as they come. A build of the mod that was replaced still
 * waits here: the use of `cx` ends its loop before it runs a command twice.
 * A command that throws has a bug: the loop says so and takes the next one.
 */
async function runCommands(cx: AsyncContext): Promise<void> {
  for (;;) {
    const name = await nextCommand();
    cx.notify();
    reportFailure(
      `Could not run ${MOD}.${name}`,
      attemptSync(() => COMMANDS[name]?.()),
    );
  }
}

/** Keeps the number of sessions that wait on the person on the app's icon. */
function watchWaits(cx: AsyncContext): void {
  let badge: string | null | undefined;
  const look = (): void => {
    const { snapshot, projects } = readScene();
    const amount = waits(snapshot, projects).length;
    const count = amount > 0 ? String(amount) : null;
    if (count !== badge) setBadge(count);
    badge = count;
  };
  look();
  cx.timer.every(LOOK_EVERY, look);
}

/** Keeps the threads' pull requests up to date while the window is on show. */
function watchPulls(cx: AsyncContext): void {
  const poll = pullPoll();
  const look = (): void => {
    if (window()?.visible) reportFailureOf("Could not read the pull requests", poll);
  };
  look();
  cx.timer.every(PULLS_EVERY, look);
}

/**
 * Puts the mod's kit on each machine that has a session of an older kit, once
 * for each load of the mod. An orchestrator starts its threads from the copy
 * of the kit on its machine: without this, an old orchestrator would give
 * every new thread the old kit.
 */
function watchKits(cx: AsyncContext): void {
  const asked = new Set<string | null>();
  const look = (): void => {
    for (const machine of staleMachines(readScene().snapshot.terminals)) {
      if (asked.has(machine)) continue;
      asked.add(machine);
      reportFailureOf(`Could not update the kit on ${machine ?? "this computer"}`, () => putKit(machine));
    }
  };
  look();
  cx.timer.every(LOOK_EVERY, look);
}

/**
 * What one copy of the mod does beside drawing. The project list's copy does
 * it: the sidebar is always there. `herdr-app check` loads the mod without an
 * app to act on.
 */
export function startBackground(cx: AsyncContext): void {
  if (checking()) return;
  cx.spawn(runCommands);
  watchWaits(cx);
  watchPulls(cx);
  watchKits(cx);
}
