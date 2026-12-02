import { div, svg, type Color, type Context, type Element } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import type { Entry } from "../model/entries";
import { MOD } from "../mod";
import { isYourMove } from "../model/status";
import { threadAge, threadDetail } from "../model/thread-summary";
import { stepsOf, type Step, type Thread } from "../model/threads";
import {
  chromeIcon,
  detailLine,
  fitted,
  ICON_BUTTON,
  iconButton,
  markBox,
  optional,
  pickedEdge,
  pickedFill,
  REVIEW_ICON,
  spinner,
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
  /** True while a step of the thread runs: the kit ends its session, or starts it again. */
  readonly stepping: boolean;
  /** True for the row that the keyboard is on, while the list has the keyboard. */
  readonly cursor: boolean;
  /** The time now, in ms since the epoch, for the row's age. */
  readonly now: number;
}

export interface ThreadActions {
  readonly onOpen: Handler;
  readonly onHover: (hovered: boolean, cx: Context) => void;
  /** Takes a step of the thread: resolve, resume or reopen. */
  readonly onStep: (step: Step, cx: Context) => void;
  /** Set for a thread that owns a tab. */
  readonly onMenu?: Handler;
}

/** The button of each step of a thread: its icon, and what it says it does. */
export const STEP_BUTTON: Readonly<Record<Step, { readonly icon: string; readonly tip: string }>> = {
  resolve: { icon: chromeIcon("check"), tip: "Resolve, and end its session" },
  resume: { icon: `mods/${MOD}/resume.svg`, tip: "Resume its session" },
  reopen: { icon: chromeIcon("x"), tip: "Reopen" },
};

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

/** A button for each step the thread can take, the usual one first. */
function stepButtons(colors: Theme, thread: Thread, onStep: ThreadActions["onStep"]): Element {
  const buttons = stepsOf(thread).map((step) =>
    iconButton(colors, {
      id: `${step}-${thread.key}`,
      ...STEP_BUTTON[step],
      small: true,
      onClick: (cx) => onStep(step, cx),
    }),
  );
  return h_flex().flex_none().gap(2).children(buttons);
}

/**
 * The end of a thread's first line: its age, or the buttons of its steps
 * while the pointer is on the row, or a spinner while a step runs.
 */
function threadEnd(colors: Theme, thread: Thread, view: ThreadView, onStep: ThreadActions["onStep"]): Element | null {
  if (view.stepping) return markBox(spinner(colors, 12));
  if (view.hovered) return stepButtons(colors, thread, onStep);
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
    .px(9)
    .py(6)
    .flex_none()
    .gap(7)
    .items_start()
    .rounded(8)
    .border_1()
    .border_color(pickedEdge(colors, view.cursor))
    .cursor_pointer()
    .when(thread.active, (el) => el.bg(colors.selected))
    .when(view.cursor, (el) => el.bg(pickedFill(colors)))
    .hover((style) => style.bg(colors.hover))
    .on_hover((on, cx) => actions.onHover(on, cx))
    .on_click((_event, cx) => actions.onOpen(cx))
    .child(h_flex().h(TITLE_LINE).flex_none().items_center().child(threadMark(colors, thread)))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .child(optional(first, threadEnd(colors, thread, view, actions.onStep), (el, end) => el.child(end)))
        .children(threadLines(colors, thread)),
    );
  return optional(row, actions.onMenu, withMenu);
}
