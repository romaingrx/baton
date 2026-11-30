import type { Element } from "gpui-kit";
import { h_flex } from "gpui-base";
import { THREAD } from "../model/layout-tree";
import { reportView, showThreadList } from "../host/navigation";
import { readPanel, selectPanel, type Panel } from "../host/panel";
import { waitingOn } from "../model/projects";
import { readScene } from "../host/snapshot";
import { countPill, readTheme, tabFace, TEXT, type Theme } from "../../ui/ui";
import type { Part } from "../../ui/part";

interface Tab {
  readonly id: Panel;
  readonly label: string;
}

const TABS: readonly Tab[] = [
  { id: "threads", label: "Threads" },
  { id: "files", label: "Files" },
  { id: "changes", label: "Changes" },
];

/** An open thread is part of Threads: the tab stays lit, and a click on it shows the list again. */
function isActive(tab: Tab, active: string | null): boolean {
  return tab.id === active || (tab.id === "threads" && active === THREAD);
}

/** Threads shows the list again, which the project remembers; the other tabs only switch. */
function open(tab: Tab): void {
  if (tab.id === "threads") showThreadList();
  else reportView(selectPanel(tab.id));
}

function tabButton(colors: Theme, tab: Tab, active: boolean, count: number, onClick: () => void): Element {
  return tabFace(colors, `panel-tab-${tab.id}`, active)
    .flex_none()
    .text_size(TEXT.label)
    .on_click(onClick)
    .child(tab.label)
    .when(count > 0, (el) => el.child(countPill(colors, count, colors.blocked)));
}

/** The tab strip over the right panel. */
export const panelTabs: Part = {
  render(): Element {
    const colors = readTheme();
    const { active } = readPanel();
    const { shown } = readScene();
    const waiting = shown ? waitingOn(shown) : 0;
    return h_flex()
      .size_full()
      .px(8)
      .gap(2)
      .items_center()
      .bg(colors.chrome)
      .children(
        TABS.map((tab) =>
          tabButton(colors, tab, isActive(tab, active), tab.id === "threads" ? waiting : 0, () => open(tab)),
        ),
      );
  },
};
