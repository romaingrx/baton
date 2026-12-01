import { div, type Element } from "gpui-kit";
import { h_flex, Input, type InputState } from "gpui-base";
import { fieldFace, optional, textButton, type TextButton, type Theme } from "../../ui/ui";
import { EDGE } from "./metrics";

export interface ReviewFoot {
  readonly note: InputState;
  /** What went wrong: the last send, the read, or the build of a file. */
  readonly error: string | null;
  readonly send: TextButton;
}

/** The strip under the review: a word on the whole branch, and the button that sends it all. */
export function reviewFoot(colors: Theme, props: ReviewFoot): Element {
  const bar = h_flex()
    .flex_none()
    .p(EDGE)
    .gap(10)
    .items_center()
    .border_t(1)
    .border_color(colors.border)
    .child(fieldFace(colors, Input.new(props.note).flex_1().min_w(0).h(32).px(10)));
  return optional(bar, props.error, (el, error) =>
    // An error can be a few lines, such as what GitHub answers: it is shown whole.
    el.child(div().max_w(520).text_size(11.5).text_color(colors.blocked).child(error)),
  ).child(textButton(colors, props.send));
}
