import { div, type AsyncContext, type Color, type Element } from "gpui-kit";
import { Input, v_flex, type InputState } from "gpui-base";
import { buttonRow, fieldFace, optional, type TextButton, type Theme } from "./ui";

export interface Dialog {
  readonly id: string;
  readonly title: string;
  readonly hint?: string;
  /** What went wrong with the last try, shown above the buttons. */
  readonly error: string | null;
  readonly fields: readonly Element[];
  readonly buttons: readonly TextButton[];
}

/** The app can show a dialog before it can take the keyboard: ask again shortly after. */
const REFOCUS_AFTER = 600;

/**
 * Puts the keyboard in a dialog when it opens: in one of its fields, or in
 * the dialog itself. The second time is only for a dialog that is still
 * `wanted` there: not for one whose person went to another field meanwhile.
 */
export function focusSoon(target: { focus(): void }, cx: AsyncContext, wanted: () => boolean = () => true): void {
  target.focus();
  cx.timer.after(REFOCUS_AFTER, () => {
    if (wanted()) target.focus();
  });
}

export function label(colors: Theme, text: string): Element {
  return div().pt(4).text_size(11.5).text_color(colors.dim).child(text);
}

export function textField(colors: Theme, state: InputState, invalid: boolean): Element {
  return fieldFace(colors, Input.new(state).h(36).px(10), invalid);
}

function line(color: Color, text: string): Element {
  return div().text_size(11.5).text_color(color).child(text);
}

/** The frame of the mod's dialogs: a title, fields, an error line and buttons. */
export function dialog(colors: Theme, props: Dialog): Element {
  const head = v_flex()
    .id(props.id)
    .w_full()
    .p(18)
    .gap(8)
    .bg(colors.popover)
    .text_color(colors.foreground)
    .child(div().text_size(15).font_semibold().child(props.title));
  const fields = optional(head, props.hint, (el, hint) => el.child(line(colors.dim, hint))).children([...props.fields]);
  return optional(fields, props.error, (el, error) => el.child(line(colors.blocked, error))).child(
    buttonRow(colors, props.buttons).pt(8),
  );
}
