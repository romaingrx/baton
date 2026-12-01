import { div, svg, type Context, type Element } from "gpui-kit";
import { h_flex } from "gpui-base";
import { REVIEW } from "../mod";
import { chromeIcon, iconButton, labelButton, optional, spinner, tabFace, type Handler, type Theme } from "../../ui/ui";
import { tipOf } from "../model/commands";
import type { DiffFile } from "../model/diff";
import type { Layer } from "../request";
import { counts } from "./counts";

export interface ReviewHead {
  readonly title: string;
  /** The branch and what it is compared with: "fix-it → origin/main". */
  readonly range: string | null;
  readonly files: readonly DiffFile[];
  readonly loading: boolean;
  readonly onRefresh: Handler;
  /** Shows the keys of the review in place of the diff, or the diff again. */
  readonly onKeys: Handler;
  readonly onClose: Handler;
}

export interface PullStrip {
  /** The pull requests the person can review, the lowest of a stack first. */
  readonly choices: readonly Layer[];
  /** The one whose diff shows. */
  readonly shown: Layer | null;
  readonly onPick: (layer: Layer, cx: Context) => void;
}

/** One pull request of a stack, as a tab: its number, its title, and where it stands. */
function pullTab(colors: Theme, pull: Layer, shown: boolean, onPick: Handler): Element {
  return tabFace(colors, `review-pull-${pull.number}`, shown)
    .max_w(340)
    .min_w(0)
    .text_size(11.5)
    .on_click((_event, cx) => onPick(cx))
    .child(div().flex_none().font_medium().child(`#${pull.number}`))
    .child(div().min_w(0).truncate().child(pull.title))
    .child(div().flex_none().text_color(colors.dim).child(pull.state));
}

/** The strip under the review's head, for a thread with a stack: one tab for each open pull request. None for one. */
export function pullStrip(colors: Theme, props: PullStrip): Element[] {
  if (props.choices.length < 2) return [];
  const tabs = props.choices.map((pull) =>
    pullTab(colors, pull, pull.url === props.shown?.url, (cx) => props.onPick(pull, cx)),
  );
  return [
    h_flex().h(34).flex_none().px(10).gap(4).items_center().border_b(1).border_color(colors.border).children(tabs),
  ];
}

export function reviewHead(colors: Theme, props: ReviewHead): Element {
  const added = props.files.reduce((sum, file) => sum + file.added, 0);
  const removed = props.files.reduce((sum, file) => sum + file.removed, 0);
  const bar = h_flex()
    .h(44)
    .flex_none()
    .px(14)
    .gap(8)
    .items_center()
    .border_b(1)
    .border_color(colors.border)
    .text_size(13)
    .child(svg(chromeIcon("git-compare")).size(14).flex_none().text_color(colors.muted))
    .child(div().flex_none().font_semibold().child("Review"))
    .child(div().min_w(0).truncate().text_color(colors.muted).child(props.title));
  return optional(bar, props.range, (el, range) =>
    el.child(
      div()
        .flex_none()
        .px(6)
        .py(1)
        .rounded(4)
        .border_1()
        .border_color(colors.border)
        .text_size(11)
        .text_color(colors.muted)
        .child(range),
    ),
  )
    .children(counts(colors, added, removed))
    .child(div().flex_1())
    .child(
      props.loading
        ? spinner(colors, 13)
        : iconButton(colors, {
            id: "review-refresh",
            icon: `mods/${REVIEW}/refresh.svg`,
            tip: tipOf("refresh"),
            onClick: props.onRefresh,
          }),
    )
    .child(
      labelButton(colors, {
        id: "review-keys",
        label: "Keys",
        tip: tipOf("keys"),
        onClick: props.onKeys,
      }),
    )
    .child(
      iconButton(colors, {
        id: "review-close",
        icon: chromeIcon("x"),
        tip: tipOf("close"),
        onClick: props.onClose,
      }),
    );
}
