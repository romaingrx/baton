import { div, type Context, type Element } from "gpui-kit";
import { v_flex } from "gpui-base";
import { openNewProjectDialog, openProjectMenu } from "../overlays";
import { projectEntry } from "../entries";
import { dropProject, openProject } from "../navigation";
import type { Project } from "../projects";
import { entryRow } from "../rows";
import type { Scene } from "../scene";
import { readOffline, readScene } from "../snapshot";
import { projectThreads } from "../threads";
import { chromeIcon, heading, readTheme, TEXT, type Theme } from "../ui";
import type { Part } from "./part";

/** The left sidebar: every project, in an order the person sets by dragging. */
export class ProjectList implements Part {
  /** The project under the pressed mouse button: released on another project, it moves there. */
  private pressed: string | null = null;

  render(): Element {
    const colors = readTheme();
    const scene = readScene();
    const offline = readOffline();
    const rows = scene.projects.map((project) =>
      this.row(
        colors,
        scene,
        project,
        project.machines.some((machine) => offline.has(machine)),
      ),
    );
    return v_flex()
      .id("project-list")
      .size_full()
      .min_h(0)
      .px(8)
      .pb(8)
      .gap(1)
      .bg(colors.chrome)
      .text_size(TEXT.title)
      .overflow_y_scrollbar()
      .on_mouse_up("left", () => this.release())
      .child(
        heading(colors, {
          id: "projects",
          label: "Projects",
          action: { id: "new-project", icon: chromeIcon("plus"), tip: "New project", onClick: openNewProjectDialog },
        }),
      )
      .children(rows)
      .when(rows.length === 0, (el) =>
        el.child(
          div()
            .px(8)
            .text_size(TEXT.label)
            .text_color(colors.muted)
            .child("No project yet. Start one with the + above."),
        ),
      );
  }

  private row(colors: Theme, scene: Scene, project: Project, offline: boolean): Element {
    const groups = projectThreads(scene.snapshot, project).map((thread) => thread.group);
    const entry = projectEntry(project, { selected: project === scene.shown, offline, groups });
    return entryRow(colors, entry, {
      onOpen: () => openProject(scene, project),
      onMenu: () => openProjectMenu(project.name),
      onPress: () => this.press(project.name),
      onDrop: (cx) => this.drop(scene, project.name, cx),
    });
  }

  private press(name: string): void {
    this.pressed = name;
  }

  private release(): void {
    this.pressed = null;
  }

  private drop(scene: Scene, target: string, cx: Context): void {
    const moved = this.pressed;
    this.release();
    if (moved === null || moved === target) return;
    dropProject(scene, moved, target);
    cx.notify();
  }
}
