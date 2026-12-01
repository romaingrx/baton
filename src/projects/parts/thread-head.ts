import { div, type Element } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { isStepping, stepOpen } from "../host/thread-steps";
import { canRename, openReview, renameThread } from "../host/overlays";
import type { Drawer } from "../model/layout-tree";
import { readHint, type Hint } from "../host/hints";
import { leaveThread, readOpenThread, reportView } from "../host/navigation";
import { readPanel, toggleDrawer } from "../host/panel";
import type { Named } from "../model/commands";
import { leadPull } from "../model/pulls";
import { STEP_BUTTON, threadMark } from "../view/rows";
import { readScene } from "../host/snapshot";
import { joinParts } from "../../kit/text";
import { threadSummary } from "../model/thread-summary";
import { stepsOf, threadAt, type Step, type Thread } from "../model/threads";
import {
  chromeIcon,
  fitted,
  ICON_BUTTON,
  iconButton,
  labelButton,
  markBox,
  optional,
  readTheme,
  REVIEW_ICON,
  spinner,
  TEXT,
  toneLine,
  type Theme,
} from "../../ui/ui";
import type { Part } from "../../ui/part";

/** The height of the first line, and the width of its first button. */
const BUTTON = ICON_BUTTON.regular.box;
/** The room between the parts of a line. */
const GAP = 6;

interface DrawerButton {
  readonly id: Drawer;
  readonly tip: string;
  readonly icon: string;
  /** The command that opens the same drawer. */
  readonly command: Named;
}

const DRAWERS: readonly DrawerButton[] = [
  { id: "thread-files", tip: "Files of this thread", icon: "mods/files/file.svg", command: "files" },
  { id: "thread-changes", tip: "Changes of this thread", icon: "mods/changes/changes.svg", command: "changes" },
];

function drawerButtons(colors: Theme, shown: string | null, hint: Hint): Element[] {
  return DRAWERS.map((drawer) =>
    iconButton(colors, {
      id: drawer.id,
      icon: drawer.icon,
      tip: hint(drawer.tip, drawer.command),
      active: shown === drawer.id,
      onClick: () => reportView(toggleDrawer(drawer.id)),
    }),
  );
}

/** The buttons for the thread's work: the review of its branch, and its pull request by its number. */
function workButtons(colors: Theme, thread: Thread, hint: Hint): Element[] {
  const review = labelButton(colors, {
    id: "review",
    label: "Review",
    tip: hint("Review its branch", "review"),
    icon: REVIEW_ICON,
    raised: true,
    onClick: () => openReview(thread),
  });
  const pull = leadPull(thread.pulls);
  const link = pull
    ? [
        labelButton(colors, {
          id: "pull-request",
          label: `#${pull.number}`,
          tip: hint(`Open pull request #${pull.number} in the browser`, "pull-request"),
          onClick: (cx) => cx.open_url(pull.url),
        }),
      ]
    : [];
  return [...(thread.checkout ? [review] : []), ...link];
}

/**
 * The button of a step of the thread. Resume says so in a word: it is what
 * the person does with a thread whose session ended. Resolve keeps the mark
 * it has in a header, which is lit for a thread that is resolved.
 */
function stepButton(colors: Theme, thread: Thread, step: Step, tip: string): Element {
  const { icon } = STEP_BUTTON[step];
  const onClick = (): void => stepOpen(thread, step);
  if (step === "resume") return labelButton(colors, { id: step, label: "Resume", tip, icon, raised: true, onClick });
  if (step === "reopen") return iconButton(colors, { id: step, icon, tip, onClick });
  return iconButton(colors, { id: step, icon: chromeIcon("circle-check"), tip, active: thread.resolved, onClick });
}

/**
 * A button for each step the thread can take. The key of `resolve` takes the
 * usual one, the first. While a step runs, a spinner stands in their place:
 * a start takes seconds, and a second press would be a step of its own.
 */
function stepButtons(colors: Theme, thread: Thread, hint: Hint): Element[] {
  if (isStepping(thread)) return [markBox(spinner(colors, 12))];
  const steps = stepsOf(thread);
  return steps.map((step) => {
    const { tip } = STEP_BUTTON[step];
    return stepButton(colors, thread, step, step === steps[0] ? hint(tip, "resolve") : tip);
  });
}

/** The buttons at the right end, in groups: the thread's work, its drawers, and its steps last. */
function controls(colors: Theme, thread: Thread, drawer: string | null, hint: Hint): Element {
  const groups = [
    workButtons(colors, thread, hint),
    drawerButtons(colors, drawer, hint),
    stepButtons(colors, thread, hint),
  ];
  return h_flex()
    .flex_none()
    .gap(10)
    .children(groups.filter((group) => group.length > 0).map((group) => h_flex().gap(4).children(group)));
}

/** The thread's name. A click on it renames the thread, where Herdr holds a name for it. */
function title(colors: Theme, thread: Thread, hint: Hint): Element {
  const name = div().min_w(0).truncate().font_medium().text_color(colors.foreground).child(thread.title);
  if (!canRename(thread)) return name;
  return name
    .id("thread-title")
    .cursor_pointer()
    .tooltip(hint("Rename thread", "rename-thread"))
    .on_click(() => renameThread(thread));
}

/**
 * The line under the name, as wide as the header: whose move it is, then for
 * how long, where and with which pull requests. It starts under the name.
 */
function stateLine(colors: Theme, thread: Thread): Element {
  const { state, rest } = threadSummary(thread, Date.now());
  const line = toneLine(colors, state, rest)
    .id("thread-state")
    .flex_1()
    .tooltip(joinParts([state, rest]) ?? state);
  return h_flex().gap(GAP).child(div().w(BUTTON).flex_none()).child(markBox()).child(line);
}

/** The strip over an open thread: back to the list, its name and its buttons, and its state under them. */
export const threadHead: Part = {
  render(): Element {
    const colors = readTheme();
    const panel = readPanel();
    const { snapshot, projects } = readScene();
    const thread = threadAt(snapshot, projects, panel.thread);
    // The keys act on the open thread: that is another one while a thread in a pane of its own has the keyboard.
    const hint = readHint(thread !== undefined && readOpenThread()?.key === thread.key);
    const name = h_flex()
      .flex_1()
      .min_w(0)
      .child(thread ? title(colors, thread, hint) : fitted("This thread has ended.", colors.dim));
    const first = h_flex()
      .h(BUTTON)
      .gap(GAP)
      .items_center()
      .child(
        iconButton(colors, {
          id: "back",
          icon: chromeIcon("chevron-left"),
          tip: hint("All threads", "threads"),
          onClick: leaveThread,
        }),
      )
      .child(thread ? threadMark(colors, thread) : markBox())
      .child(name);
    const bar = v_flex()
      .size_full()
      .px(8)
      .py(7)
      .gap(2)
      .bg(colors.chrome)
      .text_size(TEXT.title)
      .child(optional(first, thread, (el, open) => el.child(controls(colors, open, panel.drawer, hint))));
    return optional(bar, thread, (el, open) => el.child(stateLine(colors, open)));
  },
};
