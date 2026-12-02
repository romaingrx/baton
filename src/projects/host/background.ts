import type { AsyncContext } from "gpui-kit";
import { checking, setBadge, window } from "herdr";
import { putKit } from "./agent";
import { runCommands } from "./commands";
import { reportFailureOf } from "../../kit/notices";
import { staleMachines } from "../model/agent-kit";
import { readEndedThreads } from "./ended-reader";
import { liveKey } from "../model/ended";
import { TAKEN_WITHIN } from "../model/handed";
import { runHanded } from "./hand-over";
import { pullPoll } from "./pull-reader";
import type { Outcome } from "../../kit/result";
import { readScene } from "./snapshot";
import { waits } from "../model/waits";

/** How often the waits are looked at. */
const LOOK_EVERY = 5_000;
/** How often the threads' pull requests are read again. */
const PULLS_EVERY = 120_000;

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
 * Reads the threads whose terminal is finished, which Herdr does not give a
 * mod: when the mod loads, then each time a terminal of a project starts or
 * ends. A thread that the orchestrator resolved or resumed is one of those.
 * What the mod stored can be behind, so until one read worked, each record
 * is read again. A read that fails is not tried again before the next start
 * or end: the person gets one notice, not one for each look.
 */
function watchEnded(cx: AsyncContext): void {
  let seen: string | null = null;
  let behind = true;
  const read = async (): Promise<Outcome> => {
    const done = await readEndedThreads(behind);
    if (done.ok) behind = false;
    return done;
  };
  const look = (): void => {
    const sessions = readScene().snapshot.terminals.filter((terminal) => terminal.live && terminal.project !== null);
    const key = liveKey(sessions.map((terminal) => terminal.address));
    if (key === seen) return;
    seen = key;
    reportFailureOf("Could not read the threads that ended", read);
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
  watchEnded(cx);
  // Work that an overlay handed over while this copy got no command is taken here, well within the time it can wait.
  cx.timer.every(TAKEN_WITHIN / 2, runHanded);
}
