// The dialogs and menus that the mod opens over the window, and the review,
// which the review mod shows.

import { openOverlay } from "herdr";
import { openReview as openReviewOf } from "../../review/open";
import { kitScript } from "./agent";
import { MOD } from "../mod";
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
  openOverlay({ mod: MOD, kind: "popup", width: 220, height: 103, props: { part: "project-menu", project } });
}

/** Opens the review of a thread's branch, in the review mod. A thread without a folder of its own has none. */
export function openReview(thread: Thread): void {
  const request = reviewOf(thread, kitScript("tell.sh"));
  if (request) openReviewOf(request);
}
