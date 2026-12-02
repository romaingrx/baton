import type { Context, Element } from "gpui-kit";
import { v_flex } from "gpui-base";
import { closeOverlay } from "herdr";
import { closeProject, ungroupProject } from "../host/lifecycle";
import { handOver } from "../../kit/hand-over";
import { openRenameProjectDialog } from "../host/overlays";
import type { Project } from "../model/projects";
import type { Outcome } from "../../kit/result";
import { readScene } from "../host/snapshot";
import { count } from "../../kit/text";
import { closingWords, liveMembers, ownSpace } from "../model/footprint";
import { chromeIcon, menuItem, readTheme, type MenuItem } from "../../ui/ui";
import type { Part } from "../../ui/part";

/** A way to end a project. The menu asks once more, in words that say what the step does. */
interface Ending {
  readonly id: string;
  readonly icon: string;
  readonly label: string;
  readonly consequence: string;
  readonly run: () => Promise<Outcome>;
}

function endings(project: Project): Ending[] {
  const { snapshot } = readScene();
  const space = ownSpace(snapshot, project);
  const all = count(liveMembers(project).length, "session");
  return [
    {
      id: "close-project",
      icon: chromeIcon("x"),
      label: "Close project",
      consequence: closingWords(project),
      run: () => closeProject(project.name, space),
    },
    {
      id: "ungroup-project",
      icon: chromeIcon("layers"),
      label: "Ungroup",
      consequence: `Keep ${all} running`,
      run: () => ungroupProject(project),
    },
  ];
}

/**
 * The right-click menu of a project: rename it, close it with its sessions, or
 * take it apart and keep them. An ending asks once more before it runs.
 */
export class ProjectMenu implements Part {
  /** The id of the ending that waits for its second click. */
  private asked: string | null = null;

  constructor(
    private readonly overlay: string,
    private readonly name: string,
  ) {}

  render(): Element {
    const colors = readTheme();
    const project = readScene().projects.find((candidate) => candidate.name === this.name);
    const all = project ? endings(project) : [];
    const asked = all.find((ending) => ending.id === this.asked);
    const items = asked ? this.confirmation(asked) : this.choices(all);
    return v_flex()
      .id("project-menu")
      .w_full()
      .p(5)
      .bg(colors.popover)
      .text_size(12.8)
      .children(items.map((item) => menuItem(colors, item)));
  }

  private choices(all: readonly Ending[]): MenuItem[] {
    const rename = {
      id: "rename-project",
      icon: chromeIcon("square-pen"),
      label: "Rename",
      onClick: () => this.rename(),
    };
    return [rename, ...all.map((ending) => ({ ...ending, onClick: (cx: Context) => this.ask(ending.id, cx) }))];
  }

  /**
   * The step that confirms an ending. It is the first row, where no ending
   * was: the second click of a double click lands on Cancel or on nothing.
   */
  private confirmation(ending: Ending): MenuItem[] {
    return [
      {
        id: `confirm-${ending.id}`,
        icon: chromeIcon("check"),
        label: ending.consequence,
        onClick: () => this.end(ending),
      },
      { id: "cancel", icon: chromeIcon("chevron-left"), label: "Cancel", onClick: (cx) => this.ask(null, cx) },
    ];
  }

  private rename(): void {
    closeOverlay(this.overlay);
    openRenameProjectDialog(this.name);
  }

  private ask(id: string | null, cx: Context): void {
    this.asked = id;
    cx.notify();
  }

  /** The ending goes on after the menu closed, so the copy that stays runs it. */
  private end(ending: Ending): void {
    void handOver(`Could not end ${this.name}`, ending.run);
    closeOverlay(this.overlay);
  }
}
