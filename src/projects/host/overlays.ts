// What the mod opens over the window or outside it: its dialogs and menus,
// the review, which the review mod shows, and a pull request in the browser.

import type { Context } from "gpui-kit";
import { closeOverlay, openOverlay } from "herdr";
import { openReview as openReviewOf } from "../../review/open";
import { kitScript } from "./agent";
import { MOD } from "../mod";
import { leadPull } from "../model/pulls";
import { reviewOf } from "../model/review-of";
import type { OwnTab } from "../model/seats";
import type { Thread } from "../model/threads";

/** Herdr's own rename dialog, for a name that Herdr holds. */
function askName(title: string, value: string, command: string, args: Readonly<Record<string, string>>): void {
  openOverlay({ mod: "prompt", kind: "dialog", width: 420, props: { title, value, command: { name: command, args } } });
}

/** A thread is renamed where Herdr keeps its name: on the tab it owns, else on its pane. One without a pane has neither. */
export function canRename(thread: Thread): boolean {
  return thread.pane !== null;
}

export function renameThread(thread: Thread): void {
  if (thread.tab) askName("Rename thread", thread.title, "tab.rename", { id: thread.tab.id });
  else if (thread.pane) askName("Rename thread", thread.title, "pane.rename", { pane: thread.pane });
}

/** Opens the pull request that leads the thread, in the browser. A thread without one opens nothing. */
export function openPullRequest(thread: Thread, cx: Context): void {
  const pull = leadPull(thread.pulls);
  if (pull) cx.open_url(pull.url);
}

/** Herdr's own menu of a tab: rename, close. */
export function openThreadMenu(tab: OwnTab): void {
  openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: tab } });
}

export function openNewProjectDialog(): void {
  openOverlay({ mod: MOD, kind: "dialog", width: 440, props: { part: "new-project" } });
}

export function openRenameProjectDialog(project: string): void {
  openOverlay({ mod: MOD, kind: "dialog", width: 420, props: { part: "rename-project", project } });
}

export function openProjectMenu(project: string): void {
  // Wide enough for the longest line, what closing a project does: "End 12 sessions, remove 12 threads".
  openOverlay({ mod: MOD, kind: "popup", width: 250, height: 103, props: { part: "project-menu", project } });
}

/**
 * The overlay of the sheet of keys while it is open. The copy of the mod in
 * the sidebar opens and hides the sheet and the sheet is another copy, so
 * they share this through the module. The sheet says here that it is open,
 * also one that a reload of the mod found open, and that it goes: by a key,
 * by its button or with its layout.
 */
let keySheet: string | null = null;

/**
 * The sheet's place and size when it first opens: over the project list, which
 * a person who reads keys needs least, and most of the window's height. Herdr
 * keeps the place a person drags it to, by its key.
 */
const KEY_SHEET = { key: "baton-keys", width: 360, height: 0.8, at: { x: 8, y: 44 } } as const;

/**
 * Shows the sheet of the layout's keys, or hides it. It is a window: it
 * stays while the person works, takes no keyboard, and can be dragged. It has
 * a key of its own, so a second one takes the place of the first.
 */
export function toggleKeySheet(): void {
  if (keySheet !== null) {
    closeOverlay(keySheet);
    keySheet = null;
    return;
  }
  keySheet = openOverlay({ mod: MOD, kind: "window", ...KEY_SHEET, props: { part: "keys" } });
}

/** Called by the sheet of keys when it starts, with its overlay. */
export function keySheetOpened(overlay: string): void {
  keySheet = overlay;
}

/** Called by the sheet of keys when it goes. A sheet that another one replaced says so late: it is not the open one. */
export function keySheetClosed(overlay: string): void {
  if (keySheet === overlay) keySheet = null;
}

/** Opens the review of a thread's branch, in the review mod. A thread without a folder of its own has none. */
export function openReview(thread: Thread): void {
  const request = reviewOf(thread, kitScript("tell.sh"));
  if (request) openReviewOf(request);
}
