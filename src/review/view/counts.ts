import { div, type Color, type Element } from "gpui-kit";
import type { Theme } from "../../ui/ui";

/** How many lines were added and removed, each in its color. A count of none is left out. */
export function counts(colors: Theme, added: number, removed: number): Element[] {
  const count = (amount: number, sign: string, color: Color) =>
    div().flex_none().text_size(11).text_color(color).child(`${sign}${amount}`);
  return [
    ...(added > 0 ? [count(added, "+", colors.ansi2)] : []),
    ...(removed > 0 ? [count(removed, "−", colors.ansi1)] : []),
  ];
}
