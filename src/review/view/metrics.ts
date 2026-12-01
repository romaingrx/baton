import type { Row } from "../model/rows";

/** The type the diff is set in: the terminals' font, and the room one character and one row take. */
export interface Type {
  readonly family: string;
  readonly size: number;
  readonly weight: number;
  /** Whether marks such as `=>` are drawn joined, as the terminals' setting says. */
  readonly ligatures: boolean;
  readonly row: number;
  readonly char: number;
}

/** The room between a box of the review (a field, a row of buttons) and the edge of its part: one number, so the boxes line up. */
export const EDGE = 10;

const NUMBER_DIGITS = 4;
/** How wide the mark at the left edge of a line is. */
export const MARK = 3;
/** The gap over and under a card. */
export const COMMENT_GAP = 4;
/** The room inside a card, around its text. */
export const COMMENT_PAD = { x: 10, y: 6 } as const;
/** The room after the end of the longest line. */
const DIFF_END = 16;

/** The gap over a file's card, and the height of its head. */
export const FILE_GAP = 10;
export const FILE_HEAD = 32;

/** How wide the column of line numbers is. */
export function numbers(type: Type): number {
  return Math.ceil((NUMBER_DIGITS + 1) * type.char);
}

/** The room between the line number and the line's text. */
export function codeGap(type: Type): number {
  return Math.ceil(2 * type.char);
}

/** The room left of a line's text: the mark at the edge, the line number, and a gap. */
export function gutter(type: Type): number {
  return MARK + numbers(type) + codeGap(type);
}

/** How many characters of a comment fit on one line, in a diff that is `width` wide. */
export function commentColumns(width: number, type: Type): number {
  const room = width - gutter(type) - 2 * COMMENT_PAD.x - DIFF_END;
  return Math.max(24, Math.floor(room / type.char));
}

/** How wide a card is, for the characters of one of its lines. */
export function cardWidth(columns: number, type: Type): number {
  return Math.ceil(columns * type.char) + 2 * COMMENT_PAD.x;
}

/** How wide the diff is drawn, for its longest line: it scrolls sideways when that is wider than its pane. */
export function diffWidth(widest: number, type: Type): number {
  return Math.ceil(widest * type.char) + gutter(type) + DIFF_END;
}

/** How high a row of a review is, for a type: the list places its rows by these. */
export function rowHeight(row: Row, type: Type): number {
  if (row.kind === "file") return FILE_GAP + FILE_HEAD;
  return row.kind === "card" ? row.lines.length * type.row + 2 * (COMMENT_GAP + COMMENT_PAD.y) : type.row;
}
