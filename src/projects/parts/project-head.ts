import { div, svg, type Element } from "gpui-kit";
import { h_flex } from "gpui-base";
import { readHint } from "../host/hints";
import { toggleRightPanel } from "../host/navigation";
import { readPanel } from "../host/panel";
import { readScene } from "../host/snapshot";
import { middleSession, type MiddleSession } from "../model/middle";
import { chromeIcon, fitted, iconButton, readTheme, statusMark, TEXT, type Theme } from "../../ui/ui";
import type { Part } from "../../ui/part";

/** The session's state, the name of its project, then what the session is in it. */
function title(colors: Theme, session: MiddleSession): Element[] {
  return [
    statusMark(colors, session.status),
    div().flex_none().font_semibold().text_color(colors.foreground).child(session.project),
    svg(chromeIcon("chevron-right")).size(11).flex_none().text_color(colors.dim),
    fitted(session.title, colors.muted).text_size(TEXT.label),
  ];
}

/** The strip over the middle: it names what the middle shows, drags the window, and shows or hides the right panel. */
export const projectHead: Part = {
  render(): Element {
    const colors = readTheme();
    const { snapshot, projects } = readScene();
    const session = middleSession(snapshot, projects);
    return h_flex()
      .size_full()
      .pl(14)
      .pr(8)
      .gap(7)
      .items_center()
      .text_size(TEXT.title)
      .children(session ? title(colors, session) : [fitted("No project", colors.dim)])
      .child(
        iconButton(colors, {
          id: "toggle-panel",
          icon: chromeIcon("panel-right"),
          tip: readHint()("Threads panel", "panel"),
          active: !readPanel().hidden,
          onClick: toggleRightPanel,
        }),
      );
  },
};
