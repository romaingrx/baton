import { appHome, layout, shared } from "herdr";
import { readText, runCommand } from "../../kit/host";
import {
  findNode,
  PANEL,
  PANEL_STACK,
  THREAD,
  THREAD_DRAWER,
  THREAD_TERMINAL,
  withThread,
  type Drawer,
  type LayoutNode,
  type PanelState,
} from "../model/layout-tree";
import { MOD } from "../mod";
import { isRecord, parseJson } from "../../kit/parse";
import { DONE, fail, ok, type Outcome, type Result } from "../../kit/result";
import { isApplied, saveApplied } from "./store";

/** What the right panel of the `projects` layout can show, by the id of its block. */
export type Panel = "threads" | "files" | "changes" | typeof THREAD;

/** The layout's tree as the mod ships it. The app's copy, `layouts/projects.json`, is made from it. */
const BASE = `mods/${MOD}/layout.json`;

/**
 * How long after a command of the mod the app shows what the command did, in
 * ms: a move of the keyboard between panes, a block of the layout that comes
 * on show. The app applies a command after the mod's step ends, so what
 * depends on it waits this long. A person does not see the wait.
 */
export const SETTLE = 60;

/** A layout tree is an object; what its nodes hold is read field by field. */
function asNode(value: unknown): LayoutNode | undefined {
  return isRecord(value) ? (value as LayoutNode) : undefined;
}

/** The app's copy of this mod's layout, while it is the layout on show. */
function shownLayout(): LayoutNode | undefined {
  return shared("layout") === MOD ? asNode(layout()) : undefined;
}

/** A node is on show unless it says otherwise; one the layout does not have is not. */
function isHidden(node: LayoutNode | undefined): boolean {
  return node === undefined || node.hidden === true;
}

function shownDrawer(drawer: LayoutNode | undefined): string | null {
  return isHidden(drawer) ? null : (drawer?.active ?? null);
}

export function readPanel(): PanelState {
  const root = shownLayout();
  return {
    hidden: isHidden(findNode(root, PANEL)),
    active: findNode(root, PANEL_STACK)?.active ?? null,
    thread: findNode(root, THREAD_TERMINAL)?.content?.terminal ?? null,
    drawer: shownDrawer(findNode(root, THREAD_DRAWER)),
  };
}

export function selectPanel(panel: Panel): Outcome {
  return runCommand("layout.select", { stack: PANEL_STACK, child: panel });
}

export function togglePanel(): Outcome {
  return runCommand("layout.toggle", { id: PANEL });
}

export function showPanel(): Outcome {
  return runCommand("layout.show", { id: PANEL });
}

/** Opens the drawer under the open thread on one of its panels, or closes it when that panel shows. */
export function toggleDrawer(drawer: Drawer): Outcome {
  if (readPanel().drawer === drawer) return runCommand("layout.hide", { id: THREAD_DRAWER });
  const selected = runCommand("layout.select", { stack: THREAD_DRAWER, child: drawer });
  return selected.ok ? runCommand("layout.show", { id: THREAD_DRAWER }) : selected;
}

/** Puts the keyboard in a terminal's pane. */
export function focusTerminal(terminal: string): Outcome {
  return runCommand("pane.focus", { terminal });
}

/** Replaces the shown layout by `tree`, with the panel holding the thread of `thread`. */
function setLayout(tree: LayoutNode, thread: string | null): Outcome {
  return runCommand("layout.set", { layout: withThread(tree, thread) });
}

/**
 * Opens a thread's terminal in the panel, in place of the thread list. The
 * rest of the layout stays as the person left it. With `focus`, the keyboard
 * goes to the thread: a terminal that was never shown takes the size of its
 * block only once it has the focus. The panel then shows too, also when a key
 * opened the thread while it was hidden: the keyboard must not be in a
 * terminal that is not on screen.
 */
export function showThreadInPanel(terminal: string, focus: boolean): Outcome {
  const shown = shownLayout();
  if (!shown) return DONE;
  const set = setLayout(shown, terminal);
  if (!set.ok) return set;
  const selected = selectPanel(THREAD);
  if (!selected.ok || !focus) return selected;
  const visible = showPanel();
  return visible.ok ? focusTerminal(terminal) : visible;
}

/** The tree that the text of the mod's layout file holds. */
function parseBase(base: string): Result<LayoutNode> {
  const read = parseJson(base);
  if (!read.ok) return read;
  const tree = asNode(read.value);
  return tree ? ok(tree) : fail(`${BASE} does not hold a layout`);
}

/** Makes the app's copy of the layout again when the base changed, keeping the open thread. */
export async function syncLayout(): Promise<Outcome> {
  const base = await readText(`${appHome()}/${BASE}`);
  if (!base.ok) return base;
  if (base.value === null) return fail(`${BASE} is missing`);
  if (isApplied(base.value) || !shownLayout()) return DONE;
  const tree = parseBase(base.value);
  if (!tree.ok) return tree;
  const set = setLayout(tree.value, readPanel().thread);
  if (set.ok) saveApplied(base.value);
  return set;
}
