import { div, svg, type Color, type Context, type Element } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import type { Entry } from "../model/entries";
import { isYourMove } from "../model/status";
import { threadAge, threadDetail } from "../model/thread-summary";
import type { Thread } from "../model/threads";
import {
  chromeIcon,
  detailLine,
  fitted,
  ICON_BUTTON,
  iconButton,
  markBox,
  optional,
  resolveTip,
  REVIEW_ICON,
  statusMark,
  TEXT,
  toneLine,
  type Handler,
  type Theme,
} from "../../ui/ui";

/** The height of a thread's first line: the height of the button its row shows under the pointer. */
const TITLE_LINE = ICON_BUTTON.small.box;

/** Opens the row's menu on a right click. */
function withMenu(row: Element, onMenu: Handler): Element {
  return row.on_mouse_down("right", (_event, cx) => {
    cx.stop_propagation();
    onMenu(cx);
  });
}

export interface EntryActions {
  readonly onOpen: Handler;
  readonly onMenu: Handler;
  /** A press starts a drag of the entry; a release on another entry drops the dragged one there. */
  readonly onPress: Handler;
  readonly onDrop: Handler;
}

export function entryRow(colors: Theme, entry: Entry, actions: EntryActions): Element {
  const name = fitted(entry.name, entry.quiet && !entry.selected ? colors.muted : colors.foreground);
  const row = h_flex()
    .id(entry.id)
    .px(8)
    .py(5)
    .flex_none()
    .gap(7)
    .items_center()
    .rounded(8)
    .cursor_pointer()
    .when(entry.selected, (el) => el.bg(colors.selected))
    .hover((style) => style.bg(colors.hover))
    .on_click((_event, cx) => actions.onOpen(cx))
    .on_mouse_down("left", (_event, cx) => actions.onPress(cx))
    .on_mouse_up("left", (_event, cx) => actions.onDrop(cx))
    .child(statusMark(colors, entry.status))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .child(
          optional(
            h_flex()
              .gap(6)
              .items_center()
              .child(entry.detail.yours === null ? name : name.font_medium()),
            entry.aside,
            (el, aside) => el.child(div().flex_none().text_size(TEXT.detail).text_color(colors.dim).child(aside)),
          ),
        )
        .child(toneLine(colors, entry.detail.yours, entry.detail.rest)),
    );
  return withMenu(row, actions.onMenu);
}

export interface ThreadView {
  readonly hovered: boolean;
  /** The time now, in ms since the epoch, for the row's age. */
  readonly now: number;
}

export interface ThreadActions {
  readonly onOpen: Handler;
  readonly onHover: (hovered: boolean, cx: Context) => void;
  readonly onResolve: Handler;
  /** Set for a thread that owns a tab. */
  readonly onMenu?: Handler;
}

/** A thread that is ready for a review carries the glyph of the review, in place of its state. */
export function threadMark(colors: Theme, thread: Thread): Element {
  if (thread.group === "review") {
    return markBox(svg(REVIEW_ICON).size(12).text_color(colors.foreground))
      .id("review-mark")
      .tooltip("Ready for your review");
  }
  if (thread.agent) return statusMark(colors, thread.status ?? "idle");
  return markBox(svg(chromeIcon("terminal")).size(11).text_color(colors.dim));
}

function resolveButton(colors: Theme, thread: Thread, onResolve: Handler): Element {
  return iconButton(colors, {
    id: `resolve-${thread.key}`,
    icon: chromeIcon(thread.resolved ? "x" : "check"),
    tip: resolveTip(thread.resolved),
    small: true,
    onClick: onResolve,
  });
}

/** The end of a thread's first line: its age, or the button that resolves it while the pointer is on the row. */
function threadEnd(colors: Theme, thread: Thread, view: ThreadView, onResolve: Handler): Element | null {
  if (view.hovered) return resolveButton(colors, thread, onResolve);
  const age = threadAge(thread, view.now);
  return age === null ? null : div().flex_none().text_size(TEXT.detail).text_color(colors.dim).child(age);
}

/** The lines under a thread's title: where it runs and its pull requests, then what its agent says. */
function threadLines(colors: Theme, thread: Thread): Element[] {
  const lines: readonly (readonly [string | null, Color])[] = [
    [threadDetail(thread), colors.muted],
    [thread.note, thread.status === "blocked" ? colors.foreground : colors.muted],
  ];
  return lines.flatMap(([text, tone]) => (text === null ? [] : [detailLine().child(fitted(text, tone))]));
}

export function threadRow(colors: Theme, thread: Thread, view: ThreadView, actions: ThreadActions): Element {
  const title = fitted(thread.title, thread.resolved && !thread.active ? colors.muted : colors.foreground);
  const first = h_flex()
    .h(TITLE_LINE)
    .gap(7)
    .items_center()
    .child(isYourMove(thread.group) ? title.font_medium() : title);
  const row = h_flex()
    .id(`thread-${thread.key}`)
    .px(10)
    .py(7)
    .flex_none()
    .gap(7)
    .items_start()
    .rounded(8)
    .cursor_pointer()
    .when(thread.active, (el) => el.bg(colors.selected))
    .hover((style) => style.bg(colors.hover))
    .on_hover((on, cx) => actions.onHover(on, cx))
    .on_click((_event, cx) => actions.onOpen(cx))
    .child(h_flex().h(TITLE_LINE).flex_none().items_center().child(threadMark(colors, thread)))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .child(optional(first, threadEnd(colors, thread, view, actions.onResolve), (el, end) => el.child(end)))
        .children(threadLines(colors, thread)),
    );
  return optional(row, actions.onMenu, withMenu);
}
