import type { VirtualListScrollHandle } from "gpui-base";
import {
  cursorInFile,
  headPlace,
  moved,
  pickedEnds,
  pickedKeys,
  stretched,
  type Cursor,
  type PickedLines,
} from "./model/cursor";
import { rowToShow, rowUnder, type Listed } from "./model/layout";
import { fileKey, type Row } from "./model/rows";

type Step = 1 | -1;

/**
 * The keyboard's place in the diff: the lines it has picked, kept on screen
 * as they change. The rules of how it moves are in `model/cursor.ts`: this
 * class holds the place and scrolls the list to it.
 */
export class DiffCursor {
  private at: Cursor | null = null;

  constructor(private readonly scroll: VirtualListScrollHandle) {}

  /** Puts the cursor on one line, as a click on that line does. */
  set(key: string): void {
    this.at = { pivot: key, head: key };
  }

  clear(): void {
    this.at = null;
  }

  /** Goes one line further. The first time, it lands on the first line on screen. */
  move(list: Listed, step: Step): void {
    const top = rowUnder(list.tops, this.scroll.offset().y + this.covered(list));
    this.at = moved(list.rows, this.at, step, top);
    this.show(list);
  }

  /** Takes one more line, or gives one back. Without a cursor it is a first move. */
  stretch(list: Listed, step: Step): void {
    if (!this.at) {
      this.move(list, step);
      return;
    }
    this.at = stretched(list.rows, this.at, step);
    this.show(list);
  }

  /** Goes to the first line of a file. A file that shows no line has no place for it. */
  toFile(list: Listed, path: string): void {
    const head = list.rows.findIndex((row) => row.key === fileKey(path));
    this.at = head < 0 ? null : cursorInFile(list.rows, head);
  }

  /** The keys of the rows of the picked lines. */
  picked(rows: readonly Row[]): string[] {
    return pickedKeys(rows, this.at);
  }

  /** The line picked first and the line the keyboard is on. */
  ends(rows: readonly Row[]): PickedLines | null {
    return pickedEnds(rows, this.at);
  }

  /** The height of the file's head that stays at the top of the diff: it is as high as the first row, a head too. */
  private covered(list: Listed): number {
    return list.heights[0] ?? 0;
  }

  private show(list: Listed): void {
    const row = headPlace(list.rows, this.at);
    if (row === null) return;
    const scrolled = this.scroll.offset().y;
    const screen = this.scroll.viewport_size().height;
    const ask = rowToShow(list.tops, list.heights, row, scrolled, screen, this.covered(list));
    if (ask !== null) this.scroll.scroll_to_item(ask, "top");
  }
}
