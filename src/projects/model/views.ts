import { parseRecord } from "../../kit/parse";
import { THREAD, THREAD_LIST } from "./layout-tree";

/** What each project had open in the right panel: a thread's address, or null for the list. */
export type Views = Readonly<Record<string, string | null>>;

/** Reads the stored views; anything that is not one is dropped. */
export function parseViews(value: unknown): Views {
  return parseRecord(value, (thread) => (typeof thread === "string" || thread === null ? thread : undefined));
}

export function withView(views: Views, project: string, thread: string | null): Views {
  return { ...views, [project]: thread };
}

/** The thread a project had open, if it is still one of its threads. */
export function rememberedThread(views: Views, project: string, threads: readonly string[]): string | null {
  const thread = views[project] ?? null;
  return thread !== null && threads.includes(thread) ? thread : null;
}

/** What the right panel shows at the end of a resume. */
export interface PanelView {
  /** The block it shows, by its id. */
  readonly active: string | null;
  /** The terminal of its view of one thread. */
  readonly thread: string | null;
  /** True when that terminal is a thread that is still there. */
  readonly known: boolean;
  /** The project whose threads it lists. */
  readonly project: string | null;
}

/**
 * Whether the panel can take the new terminal of a thread that was resumed.
 * A start takes seconds, and the person may look elsewhere by its end. The
 * panel takes it while it shows the list of the thread's project, the thread
 * that ended, or a thread that is gone, as the one that ended is once its
 * terminal is removed. It keeps another thread, and Files or Changes.
 */
export function awaitsResumed(view: PanelView, resumed: { readonly key: string; readonly project: string }): boolean {
  if (view.active === THREAD_LIST) return view.project === resumed.project;
  if (view.active !== THREAD) return false;
  return view.thread === resumed.key || !view.known;
}

/**
 * Whether the keyboard is still in a terminal that ended, or in none: the
 * person did not take it elsewhere. `focused` is the terminal that has it
 * now. After a resume it then goes to the thread's new terminal.
 */
export function keyboardLeft(focused: string | null, ended: string): boolean {
  return focused === null || focused === ended;
}

/** The views after a project got another name: it keeps the thread it had open. */
export function withRename(views: Views, from: string, to: string): Views {
  if (!(from in views)) return views;
  const { [from]: open = null, ...rest } = views;
  return withView(rest, to, open);
}
