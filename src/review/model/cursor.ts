// Where the keyboard is in the diff. The rows are those of the whole review,
// in the order of the list.

import type { LineRow, Row } from "./rows";

/** The lines that the keyboard has picked, by the keys of their rows. */
export interface Cursor {
  /** The line that was picked first: more lines are taken from it. */
  readonly pivot: string;
  /** The line the keyboard is on. */
  readonly head: string;
}

type Step = 1 | -1;

/** The place of the nearest line from a place of the list, that place included; null when a row of `stops` or an end comes first. */
function lineFrom(rows: readonly Row[], from: number, step: Step, stops: readonly Row["kind"][]): number | null {
  for (let at = from; at >= 0 && at < rows.length; at += step) {
    const kind = rows[at]?.kind;
    if (kind === "line") return at;
    if (kind !== undefined && stops.includes(kind)) return null;
  }
  return null;
}

function placeOf(rows: readonly Row[], key: string): number | null {
  const at = rows.findIndex((row) => row.key === key);
  return at < 0 ? null : at;
}

function lineAt(rows: readonly Row[], key: string): LineRow | null {
  const row = rows.find((candidate) => candidate.key === key);
  return row?.kind === "line" ? row : null;
}

function cursorAt(rows: readonly Row[], at: number | null): Cursor | null {
  const key = at === null ? undefined : rows[at]?.key;
  return key === undefined ? null : { pivot: key, head: key };
}

/** The cursor on the first line at or under a place of the list: where the keyboard starts. */
export function cursorFrom(rows: readonly Row[], from: number): Cursor | null {
  return cursorAt(rows, lineFrom(rows, from, 1, []));
}

/** The cursor on the first line of the file whose head is at a place of the list; none for a file that shows no line. */
export function cursorInFile(rows: readonly Row[], head: number): Cursor | null {
  return cursorAt(rows, lineFrom(rows, head + 1, 1, ["file"]));
}

/**
 * The cursor one line further, as one line of its own. Without a cursor, or
 * with one whose line is gone, it is on the first line at or under `top`, the
 * first row on screen. At an end of the list it stays.
 */
export function moved(rows: readonly Row[], cursor: Cursor | null, step: Step, top: number): Cursor | null {
  const head = cursor ? placeOf(rows, cursor.head) : null;
  if (head === null) return cursorFrom(rows, top);
  return cursorAt(rows, lineFrom(rows, head + step, step, []) ?? head);
}

/**
 * The cursor with one more line, or one fewer: its head goes one line
 * further, its pivot stays. A comment is on the lines of one file, so the
 * head stops at the end of its file. A pivot whose line is gone, as after
 * another read of the diff, is taken to be where the head was.
 */
export function stretched(rows: readonly Row[], cursor: Cursor, step: Step): Cursor {
  const head = placeOf(rows, cursor.head);
  const next = head === null ? null : lineFrom(rows, head + step, step, ["file"]);
  const key = next === null ? undefined : rows[next]?.key;
  const pivot = placeOf(rows, cursor.pivot) === null ? cursor.head : cursor.pivot;
  return key === undefined ? { ...cursor, pivot } : { pivot, head: key };
}

/** The place of the row the keyboard is on. */
export function headPlace(rows: readonly Row[], cursor: Cursor | null): number | null {
  return cursor ? placeOf(rows, cursor.head) : null;
}

/** The keys of the lines that the cursor has picked: those from its pivot to its head. */
export function pickedKeys(rows: readonly Row[], cursor: Cursor | null): string[] {
  const pivot = cursor ? placeOf(rows, cursor.pivot) : null;
  const head = headPlace(rows, cursor);
  if (pivot === null || head === null) return [];
  return rows
    .slice(Math.min(pivot, head), Math.max(pivot, head) + 1)
    .filter((row) => row.kind === "line")
    .map((row) => row.key);
}

/** The line that was picked first and the line the keyboard is on. */
export interface PickedLines {
  readonly pivot: LineRow;
  readonly head: LineRow;
}

/** The two ends of what the cursor has picked; null without a cursor, or when one of its lines is gone. */
export function pickedEnds(rows: readonly Row[], cursor: Cursor | null): PickedLines | null {
  const pivot = cursor ? lineAt(rows, cursor.pivot) : null;
  const head = cursor ? lineAt(rows, cursor.head) : null;
  return pivot && head ? { pivot, head } : null;
}
