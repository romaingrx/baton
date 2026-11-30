import { parseRecord } from "../../kit/parse";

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

/** The views after a project got another name: it keeps the thread it had open. */
export function withRename(views: Views, from: string, to: string): Views {
  if (!(from in views)) return views;
  const { [from]: open = null, ...rest } = views;
  return withView(rest, to, open);
}
