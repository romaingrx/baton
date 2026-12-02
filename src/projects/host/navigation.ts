import type { AsyncContext } from "gpui-kit";
import { reportFailure } from "../../kit/notices";
import { listHasKeyboard, takeListKeyboard } from "./list-keyboard";
import {
  focusTerminal,
  readPanel,
  selectPanel,
  SETTLE,
  showPanel,
  showThreadInPanel,
  toggleDrawer,
  togglePanel,
  type Panel,
} from "./panel";
import { shownThread, type Drawer } from "../model/layout-tree";
import { moveProject, type Project } from "../model/projects";
import { DONE, settleSync, type Outcome } from "../../kit/result";
import type { Scene } from "../model/scene";
import { readScene } from "./snapshot";
import { neighbor } from "../../kit/step";
import { readViews, saveOrder, saveView } from "./store";
import { steppedThread } from "../model/thread-order";
import { openThreadOf, projectHome, projectThreads, threadAt, type Thread } from "../model/threads";
import { awaitsResumed, keyboardLeft, rememberedThread, type PanelView } from "../model/views";
import { nextWait, waits } from "../model/waits";

/** Records what a project has open in the panel: a thread, or null for its list. */
function remember(project: string | undefined, thread: string | null): void {
  if (project !== undefined) saveView(project, thread);
}

/** Tells the person when a change of what the window shows fails. */
export function reportView(outcome: Outcome): void {
  reportFailure("Could not change what the window shows", outcome);
}

function showInPanel(terminal: string, focus: boolean): void {
  reportFailure(
    "Could not open the thread",
    settleSync(() => showThreadInPanel(terminal, focus)),
  );
}

/**
 * Opens a thread where it shows. One that opens in the panel is what its
 * project has open from then on. One whose terminal is finished shows
 * nowhere: its row in the list resumes it.
 */
export function openThread(thread: Thread): void {
  if (thread.opens === null) return;
  if (thread.opens === "pane") {
    reportView(focusTerminal(thread.key));
    return;
  }
  remember(thread.project, thread.key);
  showInPanel(thread.key, true);
}

/** What the panel shows now, for a thread that was resumed. */
function panelView(): PanelView {
  const { snapshot, projects, shown } = readScene();
  const { active, thread } = readPanel();
  const known = threadAt(snapshot, projects, thread) !== undefined;
  return { active, thread, known, project: shown?.name ?? null };
}

/**
 * Shows a thread that was resumed. Its session is in a new terminal, which
 * the panel shows in place of the list, or of the terminal that ended, when
 * the panel is still there. `typing` says that the keyboard was in the
 * terminal that ended: it then goes to the new one, unless the person took
 * it elsewhere meanwhile. It must not stay in a terminal that is gone, nor
 * in a thread list that the new terminal takes the place of.
 */
export function showResumed(thread: Thread, terminal: string, typing: boolean): Outcome {
  if (!awaitsResumed(panelView(), thread)) return DONE;
  remember(thread.project, terminal);
  const focus = listHasKeyboard() || (typing && keyboardLeft(readScene().snapshot.focused, thread.key));
  return settleSync(() => showThreadInPanel(terminal, focus));
}

/** Goes back to the list of threads, and remembers that for the project on show. */
export function showThreadList(): void {
  remember(readScene().shown?.name, null);
  reportView(selectPanel("threads"));
}

/**
 * Shows a project as the person left it: its orchestrator in the middle, and
 * in the panel the thread it had open, else its list of threads.
 */
export function openProject(scene: Scene, project: Project): void {
  const home = projectHome(scene.snapshot, project);
  const inPanel = projectThreads(scene.snapshot, project).filter((thread) => thread.opens === "panel");
  const thread = rememberedThread(
    readViews(),
    project.name,
    inPanel.map((candidate) => candidate.key),
  );
  if (home === null) {
    // Without a pane to focus, one of its sessions takes the panel and the keyboard: the list follows the keyboard.
    const session = thread ?? project.members.find((member) => member.live)?.address;
    if (session) showInPanel(session, true);
    return;
  }
  if (thread) showInPanel(thread, false);
  else reportView(selectPanel("threads"));
  reportView(focusTerminal(home));
}

/** Puts a dragged project where it was dropped. */
export function dropProject(scene: Scene, moved: string, target: string): void {
  saveOrder(
    moveProject(
      scene.projects.map((project) => project.name),
      moved,
      target,
    ),
  );
}

/** Goes to the project after the one on show in the list, or to the one before it; around the ends. */
export function stepProject(step: 1 | -1): void {
  const scene = readScene();
  const shown = scene.shown ? scene.projects.indexOf(scene.shown) : null;
  const next = neighbor(scene.projects, shown, step);
  if (next) openProject(scene, next);
}

/** The thread that a command on the open thread is on now, whatever project is on show. */
export function readOpenThread(): Thread | undefined {
  const { snapshot, projects } = readScene();
  return openThreadOf(snapshot, projects, shownThread(readPanel()));
}

/** The thread that the right panel shows now, whoever has the keyboard. */
export function readPanelThread(): Thread | undefined {
  const { snapshot, projects } = readScene();
  return threadAt(snapshot, projects, shownThread(readPanel()));
}

/**
 * Opens the thread after the open one in the list of the project on show, or
 * the one before it; around the ends. The keyboard goes to that thread.
 */
export function stepThread(step: 1 | -1): void {
  const { snapshot, shown } = readScene();
  if (!shown) return;
  const next = steppedThread(projectThreads(snapshot, shown), readOpenThread()?.key ?? null, step);
  if (next) openThread(next);
}

/**
 * Puts the keyboard in the orchestrator of the project on show. What the
 * panel shows stays. False when no project with a pane in the middle is on
 * show: the keyboard then stays where it is.
 */
export function focusOrchestrator(): boolean {
  const { snapshot, shown } = readScene();
  const home = shown ? projectHome(snapshot, shown) : null;
  if (home) reportView(focusTerminal(home));
  return home !== null;
}

/**
 * Runs a step that takes the open thread off the screen. When that thread had
 * the keyboard, the keyboard then goes to the orchestrator: it must not stay
 * in a terminal that does not show. Else it stays where the person has it.
 */
function awayFromThread(step: () => void): void {
  const thread = shownThread(readPanel());
  const typing = thread !== null && readScene().snapshot.focused === thread;
  step();
  if (typing) focusOrchestrator();
}

/** Goes back to the list of threads from an open thread. */
export function leaveThread(): void {
  awayFromThread(showThreadList);
}

/**
 * Runs a step that can take the thread list off the screen. When the list
 * had the keyboard, the keyboard then goes to the orchestrator: a list that
 * does not show must not read the keys.
 */
function awayFromList(step: () => void): void {
  const inList = listHasKeyboard();
  step();
  if (inList) focusOrchestrator();
}

/**
 * Shows the thread list and gives it the keyboard, on the row of the thread
 * that the panel showed: the person goes to the list to pick a thread. The
 * keyboard first leaves that thread as the back button takes it, so Herdr
 * has it in no terminal that is off the screen; the list takes it once the
 * app shows the list.
 */
export function goToList(cx: AsyncContext): void {
  const from = shownThread(readPanel());
  awayFromThread(() => {
    showThreadList();
    reportView(showPanel());
  });
  cx.timer.after(SETTLE, () => takeListKeyboard(from));
}

/** Shows the right panel, or hides it. */
export function toggleRightPanel(): void {
  awayFromList(() => awayFromThread(() => reportView(togglePanel())));
}

/**
 * Puts the keyboard in the thread that the panel shows. It is the one way to
 * that thread from the keyboard: Herdr's keys for the next pane do not reach
 * the panel.
 */
export function focusPanelThread(): void {
  const thread = readPanelThread();
  if (thread) openThread(thread);
}

/** Files or Changes: the drawer under an open thread, and the tab of the panel. */
export interface Side {
  readonly drawer: Drawer;
  readonly tab: Panel;
}

export const FILES: Side = { drawer: "thread-files", tab: "files" };
export const CHANGES: Side = { drawer: "thread-changes", tab: "changes" };

/** Shows a tab of the panel, also when the panel is hidden. */
function showTab(tab: Panel): Outcome {
  const selected = selectPanel(tab);
  return selected.ok ? showPanel() : selected;
}

/**
 * Shows the Files or the Changes of what the panel is on: those of the thread
 * it shows in the drawer under it, else the panel's own tab. A second time
 * closes the drawer, or shows the threads again. Both are Herdr's panels, and
 * show the folder of the terminal that has the keyboard.
 */
export function toggleSide(side: Side): void {
  const panel = readPanel();
  if (shownThread(panel) !== null) reportView(toggleDrawer(side.drawer));
  else if (!panel.hidden && panel.active === side.tab) showThreadList();
  else showPanelTab(side.tab);
}

/** Shows Files or Changes in the panel, in place of the thread list: by a key, or by a click on the tab. */
export function showPanelTab(tab: Panel): void {
  awayFromList(() => reportView(showTab(tab)));
}

/**
 * Goes to the session that waits on the person next: its project's
 * orchestrator in the middle, and the thread that waits in the panel. When no
 * session waits, nothing moves and nothing is said.
 */
export function openNextWait(): void {
  const scene = readScene();
  const wait = nextWait(waits(scene.snapshot, scene.projects), scene.snapshot.focused);
  const project = scene.projects.find((candidate) => candidate.name === wait?.project);
  if (!wait || !project) return;
  const thread = threadAt(scene.snapshot, [project], wait.terminal);
  if (!thread) {
    // The orchestrator itself waits.
    openProject(scene, project);
    return;
  }
  const home = projectHome(scene.snapshot, project);
  if (home && thread.opens === "panel") reportView(focusTerminal(home));
  openThread(thread);
}

/** Shows the project at a place in the list, counted from 0. */
export function selectProject(index: number): void {
  const scene = readScene();
  const project = scene.projects[index];
  if (project) openProject(scene, project);
}
