import { div, svg, type Color, type Context, type Element } from "gpui-kit";
import { h_flex, Input, v_flex, type InputState } from "gpui-base";
import { chromeIcon, countPill, type Handler, type Theme } from "../../ui/ui";
import type { ReviewFile } from "../model/rows";
import type { TreeRow } from "../model/tree";
import { counts } from "./counts";

type FolderRow = Extract<TreeRow, { kind: "folder" }>;
type FileRow = Extract<TreeRow, { kind: "file" }>;

/** The height of a row of the tree: it is dense, as a list of many files must be. */
const TREE_ROW = 24;

/** How far a row of the tree is from the left edge, for its depth. */
function inset(depth: number): number {
  return 8 + depth * 14;
}

function folderRow(colors: Theme, row: FolderRow, onFold: Handler): Element {
  return h_flex()
    .id(`review-folder-${row.path}`)
    .h(TREE_ROW)
    .flex_none()
    .pl(inset(row.depth))
    .pr(8)
    .gap(6)
    .items_center()
    .rounded(6)
    .cursor_pointer()
    .text_color(colors.muted)
    .hover((style) => style.bg(colors.hover))
    .on_click((_event, cx) => onFold(cx))
    .child(svg(chromeIcon("folder")).size(12).flex_none())
    .child(div().min_w(0).truncate().child(row.name))
    .child(
      svg(chromeIcon(row.open ? "chevron-down" : "chevron-right"))
        .size(10)
        .flex_none()
        .text_color(colors.dim),
    );
}

/** The color of a file's name in the tree: a new file and a removed one stand out, as their lines do in the diff. */
function nameColor(colors: Theme, entry: ReviewFile): Color {
  if (entry.gone) return colors.blocked;
  if (entry.file.change === "added") return colors.ansi2;
  return entry.file.change === "deleted" ? colors.ansi1 : colors.foreground;
}

function fileRow(colors: Theme, row: FileRow, open: boolean, onOpen: Handler): Element {
  const { entry } = row;
  const { file } = entry;
  return h_flex()
    .id(`review-file-${file.path}`)
    .h(TREE_ROW)
    .flex_none()
    .pl(inset(row.depth) + 18)
    .pr(8)
    .gap(8)
    .items_center()
    .rounded(6)
    .cursor_pointer()
    .when(open, (el) => el.bg(colors.selected))
    .hover((style) => style.bg(colors.hover))
    .on_click((_event, cx) => onOpen(cx))
    .child(div().flex_1().min_w(0).truncate().text_color(nameColor(colors, entry)).child(row.name))
    .when(entry.discussions.length > 0, (el) => el.child(countPill(colors, entry.discussions.length, null)))
    .when(entry.comments.length > 0, (el) => el.child(countPill(colors, entry.comments.length, colors.accent)))
    .children(counts(colors, file.added, file.removed));
}

export interface FileList {
  /** The files of the review as a tree, from the top. */
  readonly rows: readonly TreeRow[];
  /** Where the person types a part of a path, to see only the files that have it. */
  readonly filter: InputState;
  /** The path of the file whose diff shows. */
  readonly open: string | null;
  /** What the list says while it has no file. */
  readonly empty: string;
  readonly onOpen: (path: string, cx: Context) => void;
  /** A click on a folder, to fold it or to open it again. */
  readonly onFold: (path: string, cx: Context) => void;
}

export function fileList(colors: Theme, props: FileList): Element {
  const draw = (row: TreeRow): Element =>
    row.kind === "folder"
      ? folderRow(colors, row, (cx) => props.onFold(row.path, cx))
      : fileRow(colors, row, row.entry.file.path === props.open, (cx) => props.onOpen(row.entry.file.path, cx));
  const filter = Input.new(props.filter)
    .h(26)
    .flex_none()
    .mx(6)
    .mt(6)
    .px(8)
    .rounded(6)
    .border_1()
    .border_color(colors.border)
    .text_size(12)
    .text_color(colors.foreground);
  const tree = v_flex()
    .id("review-files")
    .flex_1()
    .min_h(0)
    .p(6)
    .overflow_y_scrollbar()
    .children(props.rows.map(draw))
    .when(props.rows.length === 0, (el) =>
      el.child(div().p(8).text_size(12).text_color(colors.muted).child(props.empty)),
    );
  return v_flex()
    .w(300)
    .h_full()
    .flex_none()
    .border_r(1)
    .border_color(colors.border)
    .text_size(12)
    .child(filter)
    .child(tree);
}
