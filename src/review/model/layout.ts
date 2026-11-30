import { anchorKey } from "./draft";
import { fileKey, fileRows, widest, type ReviewFile, type Row } from "./rows";

/** The rows of one file, with what they were built from. */
export interface Built {
  readonly signature: string;
  readonly rows: readonly Row[];
  /** The longest line of the rows, in characters. */
  readonly widest: number;
}

/** The rows of the files that are built so far, by the file's path. */
export type BuiltFiles = ReadonlyMap<string, Built>;

/**
 * What a file's rows are built from, as one word: the diff they are of
 * (`edition`, which moves each time another diff shows), what is said about
 * the file, and the width its cards are cut to. A file without a card is the
 * same at any width, so a change of the width builds only the files that have
 * one.
 */
export function builtFrom(entry: ReviewFile, columns: number, edition: number): string {
  const said = entry.comments.map(
    (comment) => `${anchorKey(comment)} ${comment.start?.line} ${comment.about?.post} ${comment.body}`,
  );
  const cards = said.length + entry.discussions.length > 0;
  return JSON.stringify([edition, cards ? columns : null, said, entry.discussions.length]);
}

/** Builds the rows of one file. */
export function buildFile(entry: ReviewFile, columns: number, edition: number): Built {
  const rows = fileRows(entry, columns);
  return { signature: builtFrom(entry, columns, edition), rows, widest: widest(rows) };
}

/** The files whose rows are not built yet, or were built from something that changed since. */
export function staleFiles(
  files: readonly ReviewFile[],
  built: BuiltFiles,
  columns: number,
  edition: number,
): ReviewFile[] {
  return files.filter((entry) => built.get(entry.file.path)?.signature !== builtFrom(entry, columns, edition));
}

/** Where a file opens in the list. */
export interface FileStart {
  readonly path: string;
  readonly top: number;
}

/** The whole review as the list draws it. */
export interface Listed {
  readonly rows: readonly Row[];
  /** How high each row is. The app's list takes them as a plain array. */
  readonly heights: number[];
  /** Where each row starts in the list. */
  readonly tops: readonly number[];
  /** Where each file opens in the list, from the top down. */
  readonly starts: readonly FileStart[];
  /** The longest line of the rows, in characters: how wide the diff is. */
  readonly widest: number;
}

/**
 * The rows of a whole review, in one pass: each file's opening row, then the
 * rows it has so far. A file that is not built yet has its opening row only;
 * one that is built again keeps its old rows until the new ones are there.
 */
export function listOf(files: readonly ReviewFile[], built: BuiltFiles, heightOf: (row: Row) => number): Listed {
  const rows: Row[] = [];
  const heights: number[] = [];
  const tops: number[] = [];
  const starts: FileStart[] = [];
  let longest = 0;
  let top = 0;
  const add = (row: Row): void => {
    const height = heightOf(row);
    rows.push(row);
    heights.push(height);
    tops.push(top);
    top += height;
  };
  for (const entry of files) {
    const own = built.get(entry.file.path);
    starts.push({ path: entry.file.path, top });
    add({ kind: "file", key: fileKey(entry.file.path), entry });
    for (const row of own?.rows ?? []) add(row);
    longest = Math.max(longest, own?.widest ?? 0);
  }
  return { rows, heights, tops, starts, widest: longest };
}

/**
 * The file that is on show when the list is scrolled down by `scrolled`: the
 * last one that opens at or over that point. The first file before any scroll;
 * null for a review without a file.
 */
export function fileAt(starts: readonly FileStart[], scrolled: number): string | null {
  const [first] = starts;
  if (!first) return null;
  const over = starts.filter((start) => start.top <= scrolled);
  return (over[over.length - 1] ?? first).path;
}

/**
 * The row to ask the list for, to bring the row `head` to its top. The list
 * moves a row only as far as it must to show it: to its top edge when the row
 * is over what is on screen, to its bottom edge when it is under it, and not
 * at all when it is on screen. So for a head that is not over the screen, ask
 * for the last row that fits in one screen from the head's top: that row comes
 * to the bottom edge, and the head to the top.
 */
export function rowToReveal(
  tops: readonly number[],
  heights: readonly number[],
  head: number,
  scrolled: number,
  screen: number,
): number {
  const top = tops[head] ?? 0;
  if (top <= scrolled) return head;
  const fits = (row: number): boolean => (tops[row] ?? 0) + (heights[row] ?? 0) <= top + screen;
  let last = head;
  while (last + 1 < tops.length && fits(last + 1)) last++;
  return last;
}

/** The first row that starts at or under a point of the list; the last row for a point under them all. */
export function rowUnder(tops: readonly number[], point: number): number {
  const at = tops.findIndex((top) => top >= point);
  return at < 0 ? Math.max(tops.length - 1, 0) : at;
}

/**
 * The row to ask the list for, to show the row `row` whole: null when it shows
 * already. The list brings a row that is over the screen to its top edge,
 * where the head that stays there covers `covered` px. So for such a row, ask
 * for the row that starts that far over it. A row under the screen comes to
 * the bottom edge by itself.
 */
export function rowToShow(
  tops: readonly number[],
  heights: readonly number[],
  row: number,
  scrolled: number,
  screen: number,
  covered: number,
): number | null {
  const top = tops[row] ?? 0;
  if (top < scrolled + covered) {
    let first = row;
    while (first > 0 && top - (tops[first] ?? 0) < covered) first--;
    return first;
  }
  return top + (heights[row] ?? 0) > scrolled + screen ? row : null;
}
