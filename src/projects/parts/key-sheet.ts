import { div, type Element } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, keys } from "herdr";
import { actionOf, keyGroups, type Command } from "../../kit/commands";
import { boundKey, withKey, type Binding } from "../../kit/keys";
import { readHint } from "../host/hints";
import { readOpenThread } from "../host/navigation";
import { keySheetClosed, keySheetOpened } from "../host/overlays";
import { MOD } from "../mod";
import { COMMANDS, KEY_SECTION, SCOPES, scopesAt } from "../model/commands";
import { keySheet } from "../../ui/key-list";
import type { Part } from "../../ui/part";
import { chromeIcon, iconButton, readTheme, TEXT } from "../../ui/ui";

/** Herdr's own command for its list of every key. */
const ALL_KEYS = "app.help";

/** The keys that the person's keys.json binds to a command now: none for a command without a key there. */
function keysNow(bound: readonly Binding[]): (command: Command) => readonly string[] {
  return (command) => {
    const key = boundKey(bound, actionOf(MOD, command.id), KEY_SECTION);
    return key === null ? [] : [key];
  };
}

/**
 * The sheet of the layout's keys: a window over the layout that leaves the
 * keyboard where it is, so a person reads a key and presses it. It shows the
 * keys of the person's keys.json, and lights the commands that apply now.
 */
export class KeySheet implements Part {
  constructor(private readonly overlay: string) {
    keySheetOpened(overlay);
  }

  render(): Element {
    const colors = readTheme();
    const bound = keys();
    const groups = keyGroups(COMMANDS, SCOPES, scopesAt(readOpenThread() !== undefined), keysNow(bound));
    const head = h_flex()
      .h(38)
      .flex_none()
      .pl(14)
      .pr(8)
      .items_center()
      .border_b(1)
      .border_color(colors.border)
      .child(div().flex_1().font_semibold().text_size(TEXT.title).child("Keys"))
      .child(
        iconButton(colors, {
          id: "key-sheet-close",
          icon: chromeIcon("x"),
          tip: readHint()("Hide these keys", "keys"),
          onClick: () => closeOverlay(this.overlay),
        }),
      );
    const foot = div()
      .flex_none()
      .px(14)
      .py(9)
      .border_t(1)
      .border_color(colors.border)
      .text_size(TEXT.detail)
      .text_color(colors.muted)
      .child(withKey("Every key of Herdr is in its own list", boundKey(bound, ALL_KEYS, KEY_SECTION)));
    return v_flex()
      .id("key-sheet")
      .size_full()
      .bg(colors.popover)
      .text_color(colors.foreground)
      .child(head)
      .child(
        // A press that goes no further: a drag of the list's scroll bar must not drag the window.
        div()
          .flex_1()
          .min_h(0)
          .on_mouse_down("left", (_event, cx) => cx.stop_propagation())
          .child(keySheet(colors, "key-sheet-list", groups)),
      )
      .child(foot);
  }

  close(): void {
    keySheetClosed(this.overlay);
  }
}
