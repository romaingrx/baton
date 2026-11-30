import { div, type Element } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import type { Command } from "../kit/commands";
import { formatKey } from "../kit/keys";
import { TEXT, type Theme } from "./ui";

/** The width of the column of keys: room for two keys of a command. */
const KEYS_WIDTH = 130;

function keyCap(colors: Theme, keys: string): Element {
  return div()
    .px(6)
    .h(20)
    .flex()
    .flex_none()
    .items_center()
    .rounded(5)
    .border_1()
    .border_color(colors.input)
    .text_color(colors.muted)
    .child(formatKey(keys));
}

/** The commands of a list with their keys, for a person to read. */
export function keyList(colors: Theme, id: string, commands: readonly Command[]): Element {
  const rows = commands.map((command) =>
    h_flex()
      .gap(12)
      .items_center()
      .child(
        h_flex()
          .w(KEYS_WIDTH)
          .flex_none()
          .gap(5)
          .children(command.keys.map((keys) => keyCap(colors, keys))),
      )
      .child(div().flex_1().min_w(0).text_color(colors.foreground).child(command.title)),
  );
  return v_flex().id(id).size_full().min_h(0).p(18).gap(7).text_size(TEXT.label).overflow_y_scrollbar().children(rows);
}
