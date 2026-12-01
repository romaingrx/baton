import { div, type Element } from "gpui-kit";
import { h_flex, Textarea, v_flex, type TextareaState } from "gpui-base";
import { buttonRow, fieldFace, type TextButton, type Theme } from "../../ui/ui";
import { EDGE, type Type } from "./metrics";

export interface Composer {
  /** The line the comment is on, in words: "Line 12". */
  readonly where: string;
  /** The text of that line. */
  readonly code: string;
  readonly type: Type;
  readonly field: TextareaState;
  readonly buttons: readonly TextButton[];
}

/** Where the person writes the comment of one line, under the diff. */
export function composer(colors: Theme, props: Composer): Element {
  return v_flex()
    .id("review-composer")
    .flex_none()
    .p(EDGE)
    .gap(8)
    .border_t(1)
    .border_color(colors.border)
    .bg(colors.chrome)
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .text_size(11.5)
        .child(div().flex_none().text_color(colors.muted).child(props.where))
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .font_family(props.type.family)
            .text_color(colors.dim)
            .child(props.code.trim()),
        ),
    )
    .child(fieldFace(colors, Textarea.new(props.field).h(96).p(8)))
    .child(buttonRow(colors, props.buttons));
}
