import { div, type Color, type Context, type Element } from "gpui-kit";
import { h_flex, Scrollbar, v_flex, v_virtual_list, type VirtualListScrollHandle } from "gpui-base";
import { optional, pickedFill, type Handler, type Theme } from "../../ui/ui";
import type { DiffFile, DiffLine } from "../model/diff";
import type { Card, LineRow, Row } from "../model/rows";
import { apart, grammarOf, tokens, type Token, type TokenKind } from "../model/syntax";
import { counts } from "./counts";
import {
  cardWidth,
  codeGap,
  COMMENT_GAP,
  COMMENT_PAD,
  diffWidth,
  FILE_GAP,
  FILE_HEAD,
  gutter,
  MARK,
  numbers,
  rowHeight,
  type Type,
} from "./metrics";
import { readZoom } from "./type";

function tint(colors: Theme, line: DiffLine): Color | null {
  if (line.sign === "+") return `${colors.ansi2}1c`;
  return line.sign === "-" ? `${colors.ansi1}1c` : null;
}

function lineNumber(colors: Theme, type: Type, number: number | null): Element {
  return div()
    .w(numbers(type))
    .flex_none()
    .text_right()
    .text_color(colors.dim)
    .child(number === null ? "" : String(number));
}

function lineRow(colors: Theme, type: Type, row: LineRow, active: boolean): Element {
  const { line } = row;
  const face = h_flex()
    .w_full()
    .h(type.row)
    .flex_none()
    .gap(codeGap(type))
    .cursor_pointer()
    .hover((style) => style.bg(colors.hover))
    .child(
      h_flex()
        .h_full()
        .flex_none()
        .child(optional(div().w(MARK).h_full().flex_none(), edgeOf(colors, row, active), (el, color) => el.bg(color)))
        // One number, as the file has it now; a line the branch removes keeps the number it had.
        .child(lineNumber(colors, type, line.now ?? line.old)),
    )
    .child(codeText(colors, type, row));
  // The lines a comment is being written on stand out from the lines the branch adds.
  if (active) return face.bg(pickedFill(colors));
  return optional(face, tint(colors, line), (el, color) => el.bg(color));
}

/** The colors of the pieces of a line of code: the ones Herdr's Files gives them in its own code view. */
const SYNTAX: Readonly<Record<TokenKind, keyof Theme | null>> = {
  plain: null,
  keyword: "ansi5",
  string: "ansi2",
  comment: "dim",
  number: "ansi1",
  function: "ansi4",
  type: "ansi3",
  constant: "ansi6",
};

/** The pieces of each line, kept with its row: a render draws the same rows again and again. */
const piecesOf = new WeakMap<LineRow, readonly Token[]>();

function pieces(row: LineRow): readonly Token[] {
  const known = piecesOf.get(row);
  if (known) return known;
  const cut = tokens(row.text, grammarOf(row.anchor.path));
  piecesOf.set(row, cut);
  return cut;
}

/** The text of a line, each piece in the color of what it is. */
function codeText(colors: Theme, type: Type, row: LineRow): Element {
  const parts = pieces(row).flatMap((piece) => {
    const color = SYNTAX[piece.kind];
    // App text joins marks such as `=>` and has no switch for it: drawn apart, they stay as the terminal shows them.
    return (type.ligatures ? [piece.text] : apart(piece.text)).map((part) => {
      const span = div()
        .flex_none()
        .whitespace_nowrap()
        .child(part || " ");
      return color ? span.text_color(colors[color]) : span;
    });
  });
  return h_flex().flex_1().min_w(0).children(parts);
}

/**
 * The color of a line's left edge. What is said about the line comes first:
 * the person's own comment stands out, a discussion on GitHub is quiet. Else
 * it is the line's own change: added or removed.
 */
function edgeOf(colors: Theme, row: LineRow, active: boolean): Color | null {
  if (row.commented || active) return colors.accent;
  if (row.discussed) return colors.muted;
  if (row.line.sign === "+") return colors.ansi2;
  return row.line.sign === "-" ? colors.ansi1 : null;
}

/**
 * A stretch of the file that the branch did not change, told in one row. Its
 * words start where the lines' text starts: a row is as wide as the longest
 * line of the diff, so words in its middle can be off the screen.
 */
function foldRow(colors: Theme, type: Type, text: string): Element {
  return h_flex()
    .w_full()
    .h(type.row)
    .flex_none()
    .pl(gutter(type))
    .items_center()
    .bg(colors.raised)
    .text_size(type.size - 1)
    .text_color(colors.dim)
    .child(text);
}

/** The color of a card's edge: one of GitHub is quiet, the person's own stands out, a misplaced one warns. */
function edge(colors: Theme, card: Card): Color {
  if (card.stale) return colors.blocked;
  return card.from === "github" ? colors.muted : colors.accent;
}

function cardRow(colors: Theme, type: Type, row: Card, columns: number): Element {
  return div()
    .w_full()
    .h(rowHeight(row, type))
    .flex_none()
    .pl(gutter(type))
    .py(COMMENT_GAP)
    .cursor_pointer()
    .child(
      v_flex()
        .w(cardWidth(columns, type))
        .h_full()
        .px(COMMENT_PAD.x)
        .py(COMMENT_PAD.y)
        .rounded(6)
        .bg(colors.raised)
        .border_l(2)
        .border_color(edge(colors, row))
        .text_color(colors.foreground)
        .children(
          row.lines.map((line) =>
            div()
              .h(type.row)
              .flex_none()
              .whitespace_nowrap()
              .when(line.head, (el) => el.text_color(colors.muted))
              .child(line.text || " "),
          ),
        ),
    );
}

function plainRow(colors: Theme, type: Type, text: string): Element {
  return div().w_full().h(type.row).flex_none().px(12).truncate().text_color(colors.dim).child(text);
}

/** The head of a file's card in the diff: its name, its folder, where it moved from, and how much of it changed. */
function cardHead(colors: Theme, type: Type, file: DiffFile): Element {
  const cut = file.path.lastIndexOf("/");
  const bar = h_flex()
    .w_full()
    .h(FILE_HEAD)
    .px(12)
    .gap(8)
    .items_center()
    .bg(colors.raised)
    .border_t(1)
    .border_b(1)
    .border_color(colors.border)
    .text_size(type.size - 1)
    .text_color(colors.foreground)
    .child(
      div()
        .flex_none()
        .child(file.path.slice(cut + 1)),
    )
    .child(
      div()
        .min_w(0)
        .truncate()
        .text_color(colors.muted)
        .child(file.path.slice(0, cut + 1)),
    );
  const head = optional(bar, file.from, (el, from) =>
    el.child(div().min_w(0).truncate().text_color(colors.dim).child(`from ${from}`)),
  )
    // The counts follow the name: a row is as wide as the diff's longest line, so its right end can be off the screen.
    .children(counts(colors, file.added, file.removed));
  // The gap over the head sets a file's card apart from the one over it.
  return div()
    .w_full()
    .h(FILE_GAP + FILE_HEAD)
    .flex_none()
    .pt(FILE_GAP)
    .child(head);
}

/**
 * The head of the file the diff is scrolled to, kept at the top of the diff
 * while its lines go by. It is drawn as the head in the list is, on a ground
 * of its own, so that at the top of a file it lies exactly over that head.
 */
function stickyHead(colors: Theme, type: Type, file: DiffFile): Element {
  return div()
    .absolute()
    .top(0)
    .left(0)
    .right(0)
    .bg(colors.popover)
    .child(cardHead(colors, type, file));
}

/**
 * What the review says where the diff would be, while it has no file: that it
 * reads, why a read failed, or that nothing changed. It is in the middle of
 * the widest part of the review, where a person looks for the diff.
 */
export function emptyDiff(colors: Theme, text: string): Element {
  return div()
    .id("review-empty")
    .size_full()
    .flex()
    .items_center()
    .justify_center()
    .p(24)
    .text_size(12.8)
    .text_color(colors.muted)
    .child(text);
}

export interface DiffPane {
  readonly rows: readonly Row[];
  /** How high each row is, from `rowHeight`. */
  readonly heights: number[];
  /** The longest line of the rows, in characters. */
  readonly widest: number;
  readonly type: Type;
  /** How many characters of a comment fit on one line. */
  readonly columns: number;
  readonly scroll: VirtualListScrollHandle;
  /** The keys of the lines the person writes a comment on. */
  readonly active: ReadonlySet<string>;
  /** A press on the diff, with whether Shift is held: a click on a row follows it. */
  readonly onPress: (shift: boolean) => void;
  /** A click on a row, by its key. */
  readonly onPick: (key: string, cx: Context) => void;
  /** The width the diff has on screen, in px of the mod. */
  readonly onWidth: (width: number, cx: Context) => void;
  /** A turn of the wheel over the diff: the file on show may be another one. */
  readonly onScroll: Handler;
  /** The file the diff is scrolled to: its head stays at the top. Null for a review without a file. */
  readonly shown: DiffFile | null;
}

/** The diff of every file, one after the other, with the comments under their lines. Only the rows on screen are drawn. */
export function diffPane(colors: Theme, props: DiffPane): Element {
  const { rows, type } = props;
  const draw = (row: Row): Element => {
    if (row.kind === "line") return lineRow(colors, type, row, props.active.has(row.key));
    if (row.kind === "card") return cardRow(colors, type, row, props.columns);
    if (row.kind === "file") return cardHead(colors, type, row.entry.file);
    return row.kind === "hunk" ? foldRow(colors, type, row.text) : plainRow(colors, type, row.text);
  };
  const list = v_virtual_list(
    "review-diff",
    rows.length,
    props.heights,
    (index) => rows[index]?.key ?? String(index),
    (range) => rows.slice(range.start, range.end).map(draw),
  )
    .track_scroll(props.scroll)
    .on_item_click(props.onPick)
    .size_full();
  return (
    div()
      .id("review-diff-box")
      .flex_1()
      .min_h(0)
      .relative()
      .font_family(type.family)
      .text_size(type.size)
      .font_weight(type.weight)
      .on_size_change((size, cx) => props.onWidth(size.width / readZoom(), cx))
      // A click on a row of the list says which row, not which keys are held: the press before it does.
      .on_mouse_down("left", (event) => props.onPress(event.modifiers.shift))
      .on_scroll_wheel((_event, cx) => props.onScroll(cx))
      .child(
        div()
          .id("review-diff-x")
          .size_full()
          .overflow_x_scrollbar()
          .child(div().w_full().min_w(diffWidth(props.widest, type)).h_full().child(list)),
      )
      .child(Scrollbar.vertical("review-diff").viewport_from_layout().absolute().inset_0())
      .children(props.shown ? [stickyHead(colors, type, props.shown)] : [])
  );
}
