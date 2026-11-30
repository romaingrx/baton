import type { PaneInfo, Program, SpaceInfo, TabInfo } from "herdr";
import { KIT_VERSION } from "../../src/projects/model/agent-kit";
import { projectsOf, type Project } from "../../src/projects/model/projects";
import type { Pull, PullStage } from "../../src/projects/model/pulls";
import type { Group } from "../../src/projects/model/status";
import { machineOf, type Terminal } from "../../src/projects/model/terminal";
import type { Snapshot } from "../../src/projects/model/snapshot";
import { projectThreads } from "../../src/projects/model/threads";

export const CLAUDE: Program = {
  key: "claude",
  name: "Claude Code",
  icon: null,
  tint: false,
  tile: null,
  color: null,
  shell: false,
  agent: true,
};

/** A terminal with nothing set but its address. One with a role started with the mod's own kit, unless told. */
export function terminal(overrides: Partial<Terminal> & Pick<Terminal, "address">): Terminal {
  return {
    machine: machineOf(overrides.address),
    name: null,
    title: "",
    status: null,
    activity: null,
    since: null,
    agent: false,
    project: null,
    role: null,
    heading: null,
    reported: null,
    resolved: false,
    declared: [],
    kit: String(KIT_VERSION),
    ...overrides,
  };
}

/** A pull request of a made-up repository: its branch is `b<number>`, on `main` unless told. */
export function pull(number: number, stage: PullStage, base = "main"): Pull {
  return {
    number,
    url: `https://example.test/o/r/pull/${number}`,
    title: `Pull ${number}`,
    stage,
    base,
    head: `b${number}`,
  };
}

export function tab(overrides: Partial<TabInfo> & Pick<TabInfo, "id">): TabInfo {
  return {
    index: 1,
    name: "1",
    named: false,
    active: false,
    status: null,
    panes: 1,
    zoomed: false,
    settled: false,
    settled_at: null,
    changed_at: null,
    working_since: null,
    ...overrides,
  };
}

export function pane(overrides: Partial<PaneInfo> & Pick<PaneInfo, "pane" | "tab">): PaneInfo {
  return {
    terminal: null,
    title: "",
    name: null,
    cwd: null,
    branch: null,
    status: null,
    app: null,
    program: CLAUDE,
    focused: false,
    zoomed: false,
    movable: false,
    ...overrides,
  };
}

export function space(overrides: Partial<SpaceInfo> & Pick<SpaceInfo, "id">, tabs: TabInfo[]): SpaceInfo {
  return {
    index: 1,
    name: "repo",
    named: false,
    folder: "",
    machine: null,
    branch: "main",
    active: true,
    status: null,
    tabs,
    ...overrides,
  };
}

export function snapshot(overrides: Partial<Snapshot>): Snapshot {
  return { spaces: [], panes: [], agents: [], terminals: [], pulls: {}, focused: null, ...overrides };
}

/** Whose move each thread of a project is, as the project's row counts them. */
export function groupsOf(project: Project, scene: Snapshot = snapshot({})): Group[] {
  return projectThreads(scene, project).map((thread) => thread.group);
}

export function only(terminals: Terminal[]): Project {
  const [project] = projectsOf(terminals);
  if (!project) throw new Error("no project");
  return project;
}
