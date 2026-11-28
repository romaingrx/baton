import { describe, expect, test } from "bun:test";
import type { AgentInfo, PaneInfo, Program, SpaceInfo, TabInfo } from "herdr";
import { projectEntry } from "./entries";
import { placeOf } from "./github";
import { reviewOf } from "./review-of";
import installed from "../layouts/projects.json";
import shipped from "../mods/projects/layout.json";
import { KIT_VERSION, staleMachines } from "./kit";
import { findNode, withThread, type LayoutNode } from "./layout-tree";
import {
  moveProject,
  nameProblem,
  orderProjects,
  parseOrder,
  renameInOrder,
  projectsOf,
  shownProject,
  waitingOn,
  type Project,
} from "./projects";
import { afterAnswer, ASK_AGAIN_AFTER, isDue, pullAnswer, pullAsks } from "./pull-asks";
import {
  leadPull,
  MAX_DECLARED,
  openPulls,
  orderStack,
  parseDeclared,
  parsePull,
  parsePulls,
  refKey,
  refsOf,
  stackLabel,
  stackOf,
  stageLabel,
  type Pull,
  type PullStage,
} from "./pulls";
import { fail, ok } from "./result";
import { buildScene, usualFolder } from "./scene";
import { GROUPS, groupOf, isYourMove, mostUrgent, parseReported, parseStatus, withReport, type Group } from "./status";
import { machineOf, parseTerminal, type Terminal } from "./terminal";
import {
  agentOrder,
  groupThreads,
  middleSession,
  projectHome,
  projectFootprint,
  projectThreads,
  threadAt,
  threadAge,
  threadDetail,
  threadSummary,
  type Snapshot,
  type Thread,
} from "./threads";
import { joinParts } from "./text";
import { age } from "./time";
import { parseViews, rememberedThread, withRename, withView } from "./views";
import { nextWait, waits } from "./waits";

const CLAUDE: Program = {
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
function terminal(overrides: Partial<Terminal> & Pick<Terminal, "address">): Terminal {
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
function pull(number: number, stage: PullStage, base = "main"): Pull {
  return {
    number,
    url: `https://example.test/o/r/pull/${number}`,
    title: `Pull ${number}`,
    stage,
    base,
    head: `b${number}`,
  };
}

function tab(overrides: Partial<TabInfo> & Pick<TabInfo, "id">): TabInfo {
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

function pane(overrides: Partial<PaneInfo> & Pick<PaneInfo, "pane" | "tab">): PaneInfo {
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

function space(overrides: Partial<SpaceInfo> & Pick<SpaceInfo, "id">, tabs: TabInfo[]): SpaceInfo {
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

function snapshot(overrides: Partial<Snapshot>): Snapshot {
  return { spaces: [], panes: [], agents: [], terminals: [], pulls: {}, focused: null, ...overrides };
}

/** Whose move each thread of a project is, as the project's row counts them. */
function groupsOf(project: Project, scene: Snapshot = snapshot({})): Group[] {
  return projectThreads(scene, project).map((thread) => thread.group);
}

function only(terminals: Terminal[]): Project {
  const [project] = projectsOf(terminals);
  if (!project) throw new Error("no project");
  return project;
}

function byTitle(threads: Thread[], title: string): Thread {
  const thread = threads.find((candidate) => candidate.title === title);
  if (!thread) throw new Error(`no thread titled ${title}`);
  return thread;
}

describe("status", () => {
  test("an error counts as blocked, an unknown word as no status", () => {
    expect(parseStatus("error")).toBe("blocked");
    expect(parseStatus("working")).toBe("working");
    expect(parseStatus("starting")).toBeNull();
    expect(parseStatus(undefined)).toBeNull();
  });

  test("a thread that asked for the person waits on them until it works again", () => {
    expect(parseReported("needs-you")).toBe("needs-you");
    expect(parseReported("whatever")).toBeNull();
    expect(withReport("done", "needs-you")).toBe("blocked");
    expect(withReport("idle", "needs-you")).toBe("blocked");
    expect(withReport("working", "needs-you")).toBe("working");
    expect(withReport("done", "done")).toBe("done");
    expect(withReport("idle", null)).toBe("idle");
  });

  test("blocked outranks done, done outranks working", () => {
    expect(mostUrgent(["working", "done", null])).toBe("done");
    expect(mostUrgent(["done", "blocked", "idle"])).toBe("blocked");
    expect(mostUrgent([null, null])).toBeNull();
  });

  test("a resolved thread is put away whatever its status", () => {
    expect(groupOf("working", true)).toBe("resolved");
    expect(groupOf("blocked", false)).toBe("waiting");
    expect(groupOf("done", false)).toBe("finished");
    expect(groupOf("idle", false)).toBe("idle");
    expect(groupOf(null, false)).toBe("idle");
  });
});

describe("parseTerminal", () => {
  test("reads the labels and the report of a live terminal", () => {
    const parsed = parseTerminal({
      address: "box/t7",
      state: "live",
      status: "working",
      status_ms: 42,
      turn: 3,
      labels: {
        project: "billing",
        role: "thread",
        task: "fix-tax",
        title: "Fix the tax rule",
        state: "needs-you",
        "report-turn": "3",
        kit: "7",
      },
      report: { msg: "Running tests" },
      program: { agent: true },
    });
    expect(parsed).toMatchObject({
      kit: "7",
      address: "box/t7",
      machine: "box",
      status: "working",
      activity: "Running tests",
      since: 42,
      agent: true,
      project: "billing",
      role: "thread",
      heading: "Fix the tax rule",
      reported: "needs-you",
      resolved: false,
    });
  });

  test("a report from an earlier turn is behind the thread", () => {
    const labels = { state: "needs-you", "report-turn": "3" };
    expect(parseTerminal({ address: "t1", state: "live", turn: 3, labels })?.reported).toBe("needs-you");
    expect(parseTerminal({ address: "t1", state: "live", turn: 4, labels })?.reported).toBeNull();
    expect(
      parseTerminal({ address: "t1", state: "live", turn: 3, labels: { state: "needs-you" } })?.reported,
    ).toBeNull();
  });

  test("a thread is known by its title label", () => {
    const parsed = parseTerminal({ address: "t1", state: "live", labels: { title: "Fix tax", resolved: "true" } });
    expect(parsed).toMatchObject({ heading: "Fix tax", resolved: true });
  });

  test("skips a terminal that ended or has no address", () => {
    expect(parseTerminal({ address: "t1", state: "finished" })).toBeNull();
    expect(parseTerminal({ state: "live" })).toBeNull();
  });

  test("survives missing and malformed fields", () => {
    const parsed = parseTerminal({ address: "t1", state: "live", labels: "oops", report: null });
    expect(parsed).toMatchObject({ machine: null, project: null, activity: null, agent: false, reported: null });
  });
});

describe("projects", () => {
  const lead = terminal({ address: "t1", project: "billing", role: "orchestrator" });
  const local = terminal({ address: "t2", project: "billing", status: "working" });
  const remote = terminal({ address: "box/t3", project: "billing", status: "blocked" });
  const other = terminal({ address: "t4", project: "audit" });
  const loose = terminal({ address: "t5" });
  const projects = projectsOf([local, remote, lead, other, loose]);

  test("groups terminals by label, sorted by name, the orchestrator first", () => {
    expect(projects.map((project) => project.name)).toEqual(["audit", "billing"]);
    expect(projects[1]?.members.map((member) => member.address)).toEqual(["t1", "t2", "box/t3"]);
    expect(projects[1]?.machines).toEqual([null, "box"]);
  });

  test("follows the focused terminal's project, else shows none", () => {
    expect(shownProject(projects, "t2")?.name).toBe("billing");
    expect(shownProject(projects, "t5")).toBeNull();
    expect(shownProject(projects, null)).toBeNull();
  });

  test("counts the threads that wait on the person, not the resolved ones", () => {
    const asks = terminal({ address: "t6", project: "billing", status: "blocked", resolved: true });
    expect(waitingOn(only([lead, local, remote, asks]))).toBe(1);
  });

  test("a name is a short slug", () => {
    expect(nameProblem("billing-2", [])).toBeNull();
    expect(nameProblem("Billing", [])).not.toBeNull();
    expect(nameProblem("-billing", [])).not.toBeNull();
    expect(nameProblem("a-name-that-is-too-long", [])).not.toBeNull();
    expect(nameProblem("", [])).not.toBeNull();
  });

  test("an entry says who waits and who works, and marks the most urgent state", () => {
    const billing = projects[1];
    if (!billing) throw new Error("no billing project");
    expect(projectEntry(billing, { selected: true, offline: false, groups: groupsOf(billing) })).toMatchObject({
      name: "billing",
      aside: "2 machines",
      detail: { yours: "1 waiting", rest: "1 working" },
      quiet: false,
      status: "blocked",
      selected: true,
    });
  });

  test("an entry tells what is the person's move apart from what needs nobody", () => {
    const detail = (groups: Group[], lead: Partial<Terminal> = {}) => {
      const project = only([terminal({ address: "t1", project: "p", role: "orchestrator", ...lead })]);
      return projectEntry(project, { selected: false, offline: false, groups }).detail;
    };
    expect(detail(["working", "finished", "waiting", "review", "review", "landing", "resolved"])).toEqual({
      yours: "2 to review · 1 waiting",
      rest: "1 finished · 1 working",
    });
    expect(detail(["working"], { status: "blocked" })).toEqual({ yours: "orchestrator waits", rest: "1 working" });
    expect(detail(["finished"])).toEqual({ yours: null, rest: "1 finished" });
    expect(detail(["review"])).toEqual({ yours: "1 to review", rest: null });
  });

  test("a project at rest counts its open threads, and says when its machine is out of reach", () => {
    const entry = (project: Project, offline = false) =>
      projectEntry(project, { selected: false, offline, groups: groupsOf(project) });
    const resting = only([
      terminal({ address: "box/t1", project: "p", role: "orchestrator" }),
      terminal({ address: "box/t2", project: "p", status: "idle" }),
      terminal({ address: "box/t3", project: "p", status: "working", resolved: true }),
    ]);
    expect(entry(resting, true)).toMatchObject({
      aside: "box · offline",
      detail: { yours: null, rest: "1 thread" },
      quiet: false,
    });
    const asks = only([terminal({ address: "t1", project: "p", role: "orchestrator", status: "blocked" })]);
    expect(entry(asks)).toMatchObject({ detail: { yours: "orchestrator waits", rest: null }, quiet: false });
  });

  test("a project whose threads are all put away is quiet, and carries no mark of theirs", () => {
    const empty = only([
      terminal({ address: "t1", project: "p", role: "orchestrator" }),
      terminal({ address: "t2", project: "p", status: "blocked", resolved: true }),
    ]);
    expect(projectEntry(empty, { selected: false, offline: false, groups: groupsOf(empty) })).toMatchObject({
      detail: { yours: null, rest: "No thread" },
      quiet: true,
      status: null,
    });
  });

  test("an entry names where its project runs only when that is not this computer", () => {
    const aside = (address: string, offline = false) => {
      const project = only([terminal({ address, project: "p", role: "orchestrator" })]);
      return projectEntry(project, { selected: false, offline, groups: [] }).aside;
    };
    expect(aside("t1")).toBeNull();
    expect(aside("t1", true)).toBe("offline");
    expect(aside("box/t1")).toBe("box");
  });

  test("a project says when its orchestrator started with a kit that is not the mod's", () => {
    const entry = (kit: string | null, offline = false) => {
      const project = only([terminal({ address: "box/t1", project: "p", role: "orchestrator", kit })]);
      return projectEntry(project, { selected: false, offline, groups: [] }).aside;
    };
    expect(entry(String(KIT_VERSION))).toBe("box");
    expect(entry(null)).toBe("box · old kit");
    expect(entry(String(KIT_VERSION + 1), true)).toBe("box · offline · newer kit");
  });
});

describe("a project started by the launcher", () => {
  const lead = terminal({ address: "t1", project: "p", role: "orchestrator", status: "working" });
  const fix = terminal({ address: "t2", project: "p", heading: "Fix the export", name: "p-fix", since: 111 });
  const audit = terminal({ address: "t3", project: "p", heading: "Audit the logs", resolved: true });
  const stray = terminal({
    address: "box/t4",
    project: "p",
    heading: "Elsewhere",
    activity: "✳ Reading",
    status: "working",
  });
  const project = only([fix, audit, stray, lead]);
  const own = space({ id: "sp-p" }, [
    tab({ id: "lead" }),
    tab({ id: "fix", name: "Fix Safari export", named: true, changed_at: 222 }),
    tab({ id: "audit" }),
  ]);
  const scene = snapshot({
    spaces: [own],
    panes: [
      pane({ pane: "p1", tab: "lead", terminal: "t1" }),
      pane({ pane: "p2", tab: "fix", terminal: "t2" }),
      pane({ pane: "p3", tab: "audit", terminal: "t3", name: "Log audit" }),
    ],
    focused: "t2",
  });
  const threads = projectThreads(scene, project);

  test("the orchestrator is not a thread", () => {
    expect(threads.map((thread) => thread.key)).toEqual(["t2", "t3", "box/t4"]);
  });

  test("a name given in Herdr wins: the pane's, then the tab's, then the launcher's title", () => {
    expect(threads.map((thread) => thread.title)).toEqual(["Fix Safari export", "Log audit", "Elsewhere"]);
  });

  test("a tab that Herdr named after its program does not hide the session's own title", () => {
    const auto = snapshot({
      spaces: [space({ id: "sp-p" }, [tab({ id: "fix", name: "Claude Code", named: true })])],
      panes: [pane({ pane: "p2", tab: "fix", terminal: "t2" })],
    });
    expect(projectThreads(auto, project)[0]?.title).toBe("Fix the export");
  });

  test("a thread owns its tab, so Herdr's rename, close and settle apply", () => {
    expect(byTitle(threads, "Fix Safari export")).toMatchObject({
      pane: "p2",
      tab: { id: "fix", space: "sp-p" },
      active: true,
      since: 222,
    });
    expect(byTitle(threads, "Elsewhere")).toMatchObject({ pane: null, tab: null, aside: "box", note: "Reading" });
  });

  test("every thread opens in the panel, beside the orchestrator", () => {
    expect(threads.map((thread) => thread.opens)).toEqual(["panel", "panel", "panel"]);
    expect(projectHome(scene, project)).toBe("t1");
  });

  test("a thread is found by its terminal, whatever project is on show; the orchestrator is none", () => {
    expect(threadAt(scene, [project], "t3")?.title).toBe("Log audit");
    expect(threadAt(scene, [project], "t1")).toBeUndefined();
    expect(threadAt(scene, [project], null)).toBeUndefined();
  });

  test("resolved is the label on the thread's terminal, and nothing else", () => {
    expect(byTitle(threads, "Log audit").resolved).toBe(true);
    expect(byTitle(threads, "Fix Safari export").resolved).toBe(false);
    const settled = snapshot({ ...scene, spaces: [space({ id: "sp-p" }, [tab({ id: "fix", settled: true })])] });
    expect(byTitle(projectThreads(settled, project), "Fix the export").resolved).toBe(false);
  });

  test("its space is its own while every session there is the project's", () => {
    expect(projectFootprint(scene, project)).toEqual({ space: "sp-p", outside: ["box/t4"] });
    const everyone = { space: null, outside: ["t1", "t2", "t3", "box/t4"] };
    const visitor = pane({ pane: "p9", tab: "someone-else", terminal: "t9" });
    const withTab = { ...own, tabs: [...own.tabs, tab({ id: "someone-else" })] };
    expect(
      projectFootprint(snapshot({ ...scene, spaces: [withTab], panes: [...scene.panes, visitor] }), project),
    ).toEqual(everyone);
    const beside = pane({ pane: "p9", tab: "lead", terminal: "t9" });
    expect(projectFootprint(snapshot({ ...scene, panes: [...scene.panes, beside] }), project)).toEqual(everyone);
  });

  test("a session of the project in a split of its space is inside it", () => {
    const split = pane({ pane: "p4", tab: "lead", terminal: "box/t4" });
    expect(projectFootprint(snapshot({ ...scene, panes: [...scene.panes, split] }), project)).toEqual({
      space: "sp-p",
      outside: [],
    });
  });
});

describe("sessions that were only grouped", () => {
  const first = terminal({ address: "t1", project: "p", heading: "First" });
  const second = terminal({ address: "t2", project: "p", heading: "Second" });
  const project = only([first, second]);
  const scene = snapshot({
    spaces: [space({ id: "s1" }, [tab({ id: "a" })])],
    panes: [pane({ pane: "p1", tab: "a", terminal: "t1" })],
  });

  test("without an orchestrator, a session with a pane opens there", () => {
    const threads = projectThreads(scene, project);
    expect(threads.map((thread) => thread.opens)).toEqual(["pane", "panel"]);
    expect(projectHome(scene, project)).toBe("t1");
    expect(projectHome(snapshot({}), project)).toBeNull();
  });

  test("it has no space of its own, so closing it ends its sessions one by one", () => {
    expect(projectFootprint(scene, project)).toEqual({ space: null, outside: ["t1", "t2"] });
  });
});

describe("the kit of a thread's session", () => {
  const kits = (sessions: Terminal[]) => projectThreads(snapshot({}), only(sessions)).map((thread) => thread.kit);

  test("is marked when it is not the mod's own, for a session that the kit started", () => {
    const current = terminal({ address: "t1", project: "p", role: "thread" });
    const older = terminal({ address: "t2", project: "p", role: "thread", kit: null });
    expect(kits([current, older])).toEqual([null, "old kit"]);
  });

  test("is not marked for a terminal that a person put in the project", () => {
    expect(kits([terminal({ address: "t1", project: "p", kit: null })])).toEqual([null]);
  });

  test("shows under the thread's title, after where it runs", () => {
    const sessions = [
      terminal({ address: "box/t1", project: "p", role: "thread", kit: null }),
      terminal({ address: "t2", project: "p", role: "thread" }),
    ];
    const [older, current] = projectThreads(snapshot({}), only(sessions));
    if (!older || !current) throw new Error("no thread");
    expect(threadDetail(older)).toBe("box · old kit");
    expect(threadDetail(current)).toBe("local");
  });

  test("names the machines whose copy of the kit the mod brings up to date", () => {
    const sessions = [
      terminal({ address: "box/t1", role: "orchestrator", kit: null }),
      terminal({ address: "box/t2", role: "thread", kit: "0" }),
      terminal({ address: "t3", role: "thread", kit: null }),
      terminal({ address: "vps/t4", role: "thread" }),
      terminal({ address: "vps/t5", kit: null }),
      terminal({ address: "new/t6", role: "thread", kit: String(KIT_VERSION + 1) }),
    ];
    expect(staleMachines(sessions)).toEqual(["box", null]);
  });
});

describe("the thread list", () => {
  const threads = projectThreads(
    snapshot({}),
    only([
      terminal({ address: "t1", project: "p", heading: "idle" }),
      terminal({ address: "t2", project: "p", heading: "busy", status: "working" }),
      terminal({ address: "t3", project: "p", heading: "ask", status: "blocked" }),
      terminal({ address: "t4", project: "p", heading: "put away", status: "done", resolved: true }),
    ]),
  );

  test("groups keep the order a person acts in and drop empty ones", () => {
    expect(groupThreads(threads).map((group) => group.id)).toEqual(["waiting", "working", "idle", "resolved"]);
    expect(groupThreads(threads.slice(0, 1)).map((group) => group.id)).toEqual(["idle"]);
  });

  test("the threads that are the person's to act on are a queue: the longest first", () => {
    const queue = projectThreads(
      snapshot({}),
      only([
        terminal({ address: "t1", project: "p", heading: "late", status: "blocked", since: 30 }),
        terminal({ address: "t2", project: "p", heading: "early", status: "blocked", since: 10 }),
        terminal({ address: "t3", project: "p", heading: "read me", status: "done" }),
      ]),
    );
    const groups = groupThreads(queue);
    expect(groups.map((group) => group.id)).toEqual(["waiting", "finished"]);
    expect(groups[0]?.threads.map((thread) => thread.title)).toEqual(["early", "late"]);
  });

  test("a row has the thread's age at its end, and its pull requests under its title", () => {
    const urls = [pull(1, "merged").url, pull(2, "review").url];
    const members = [
      terminal({ address: "t1", project: "p", status: "idle", since: 60_000, declared: urls }),
      terminal({ address: "t2", project: "p", status: "working" }),
    ];
    const pulls = { [urls[0] ?? ""]: pull(1, "merged"), [urls[1] ?? ""]: pull(2, "review") };
    const [ready, busy] = projectThreads(snapshot({ terminals: members, pulls }), only(members));
    if (!ready || !busy) throw new Error("no thread");
    expect(threadAge(ready, 180_000)).toBe("2m");
    expect(threadDetail(ready)).toBe("#1 merged, #2 in review");
    expect(threadAge(busy, 180_000)).toBeNull();
    expect(threadDetail(busy)).toBeNull();
  });

  test("an open thread says whose move it is, then for how long, where and with which pull requests", () => {
    const url = pull(2, "review").url;
    const members = [
      terminal({ address: "box/t1", project: "p", role: "thread", kit: null, since: 60_000, declared: [url] }),
      terminal({ address: "t2", project: "p", status: "working" }),
    ];
    const [ready, busy] = projectThreads(
      snapshot({ terminals: members, pulls: { [url]: pull(2, "review") } }),
      only(members),
    );
    if (!ready || !busy) throw new Error("no thread");
    expect(threadSummary(ready, 180_000)).toEqual({
      state: "Ready for review",
      rest: "2m · box · old kit · #2 in review",
    });
    expect(threadSummary(busy, 180_000)).toEqual({ state: "Working", rest: "local" });
  });

  test("the person's move is a thread to review or one that waits on them", () => {
    const yours = GROUPS.map((group) => group.id).filter(isYourMove);
    expect(yours).toEqual(["review", "waiting"]);
  });

  test("agents follow the list's order, the rest keep theirs after", () => {
    const agent = (address: string) => ({ address }) as AgentInfo;
    const shown = groupThreads(threads).flatMap((group) => group.threads);
    expect(agentOrder([agent("t1"), agent("t9"), agent("t3")], shown)).toEqual(["t3", "t1", "t9"]);
  });
});

describe("scene", () => {
  const blocked = terminal({ address: "t1", project: "p", status: "blocked" });
  const working = terminal({ address: "t2", project: "p", status: "working" });

  test("shows the focused terminal's project, else none", () => {
    expect(buildScene(snapshot({ terminals: [blocked, working], focused: "t2" }), []).shown?.name).toBe("p");
    expect(buildScene(snapshot({ terminals: [blocked] }), []).shown).toBeNull();
  });

  test("offers the folder a machine's first space works in", () => {
    const home = space({ id: "s1", machine: "box", folder: "/made/here" }, [tab({ id: "a" })]);
    const live = snapshot({ spaces: [home], panes: [pane({ pane: "p1", tab: "a", cwd: "/live/here" })] });
    expect(usualFolder(live, "box")).toBe("/live/here");
    expect(usualFolder(snapshot({ spaces: [home] }), "box")).toBe("/made/here");
    expect(usualFolder(snapshot({ spaces: [home] }), null)).toBeNull();
  });
});

describe("the header over the middle", () => {
  const lead = terminal({ address: "t1", project: "p", role: "orchestrator", status: "working" });
  const fix = terminal({ address: "t2", project: "p", heading: "Fix the export", status: "blocked" });
  const other = terminal({ address: "t3", project: "q", role: "orchestrator", status: "idle" });
  const sessions = [lead, fix, other];
  const projects = projectsOf(sessions);
  const panes = [
    pane({ pane: "p1", tab: "a", terminal: "t1" }),
    pane({ pane: "p2", tab: "b", terminal: "t2" }),
    pane({ pane: "p3", tab: "c", terminal: "t9" }),
    pane({ pane: "p4", tab: "d", terminal: "t3" }),
  ];
  const showing = (shown: string, focused: string | null = null) => {
    const tabs = ["a", "b", "c", "d"].map((id) => tab({ id, active: id === shown }));
    return snapshot({ spaces: [space({ id: "s1" }, tabs)], panes, terminals: sessions, focused });
  };

  test("names the orchestrator when the shown tab is its own, with its state", () => {
    expect(middleSession(showing("a"), projects)).toEqual({ project: "p", title: "Orchestrator", status: "working" });
  });

  test("names a thread by its title when the shown tab is that thread's", () => {
    expect(middleSession(showing("b"), projects)).toEqual({ project: "p", title: "Fix the export", status: "blocked" });
  });

  test("names what the middle shows, also while the keyboard is on a session of another project", () => {
    expect(middleSession(showing("d", "t2"), projects)).toEqual({
      project: "q",
      title: "Orchestrator",
      status: "idle",
    });
  });

  test("names no session when the shown tab has none of a project", () => {
    expect(middleSession(showing("c"), projects)).toBeNull();
    expect(middleSession(snapshot({ terminals: sessions }), projects)).toBeNull();
    const hidden = snapshot({ spaces: [space({ id: "s1", active: false }, [tab({ id: "a", active: true })])], panes });
    expect(middleSession(hidden, projects)).toBeNull();
  });
});

describe("the parts of a line", () => {
  test("are joined by a dot, without the ones that are missing", () => {
    expect(joinParts(["box", null, "2m"])).toBe("box · 2m");
    expect(joinParts([null])).toBeNull();
    expect(joinParts([])).toBeNull();
  });
});

describe("age", () => {
  test("rounds down to minutes, hours, then days", () => {
    expect(age(20_000)).toBe("now");
    expect(age(5 * 60_000)).toBe("5m");
    expect(age(3 * 3_600_000 + 59 * 60_000)).toBe("3h");
    expect(age(50 * 3_600_000)).toBe("2d");
  });
});

describe("withThread", () => {
  const base: LayoutNode = {
    id: "root",
    type: "row",
    children: [
      { id: "main", type: "block" },
      {
        id: "panel-body",
        type: "stack",
        active: "threads",
        children: [
          { id: "threads", type: "block" },
          { id: "files", type: "block" },
        ],
      },
    ],
  };
  const ids = (tree: LayoutNode) => findNode(tree, "panel-body")?.children?.map((child) => child.id);

  test("adds a header and the thread's terminal to the panel's stack", () => {
    const tree = withThread(base, "box/t7");
    expect(ids(tree)).toEqual(["threads", "files", "thread"]);
    expect(findNode(tree, "thread")?.children?.map((child) => child.id)).toEqual([
      "thread-head",
      "thread-terminal",
      "thread-drawer",
    ]);
    expect(findNode(tree, "thread-terminal")?.content?.terminal).toBe("box/t7");
    expect(findNode(tree, "main")).toEqual({ id: "main", type: "block" });
  });

  test("another thread takes the place of the open one, and null removes it", () => {
    const tree = withThread(withThread(base, "t1"), "t2");
    expect(ids(tree)).toEqual(["threads", "files", "thread"]);
    expect(findNode(tree, "thread-terminal")?.content?.terminal).toBe("t2");
    expect(ids(withThread(tree, null))).toEqual(["threads", "files"]);
  });

  test("leaves the base untouched", () => {
    withThread(base, "t1");
    expect(ids(base)).toEqual(["threads", "files"]);
  });
});

/** How deep an argument of an app command may nest when a mod sends it: Herdr refuses more. */
const HOST_NESTING_LIMIT = 16;

/** How many objects and arrays lie on the deepest path of a value. */
function nesting(value: unknown): number {
  if (typeof value !== "object" || value === null) return 0;
  return 1 + Math.max(0, ...Object.values(value).map(nesting));
}

describe("the shipped layout", () => {
  test("stays within what Herdr accepts as an argument, with a thread open", () => {
    expect(nesting({ a: [{ b: 1 }] })).toBe(3);
    const sent = { layout: withThread(shipped as LayoutNode, "box/t7") };
    expect(nesting(sent)).toBeLessThanOrEqual(HOST_NESTING_LIMIT);
  });

  test("is the layout a new install starts from", () => {
    expect(installed).toEqual(shipped);
  });

  test("has the blocks the mod drives", () => {
    for (const id of ["sidebar", "work-head", "main", "panel", "panel-body", "threads"]) {
      expect(findNode(shipped as LayoutNode, id)?.id).toBe(id);
    }
  });
});

describe("the person's order of projects", () => {
  const projects = projectsOf(["b", "a", "c"].map((name, index) => terminal({ address: `t${index}`, project: name })));
  const names = (order: string[]) => orderProjects(projects, order).map((project) => project.name);

  test("named projects come first in that order, the rest by name", () => {
    expect(names([])).toEqual(["a", "b", "c"]);
    expect(names(["c", "a"])).toEqual(["c", "a", "b"]);
    expect(names(["gone", "b"])).toEqual(["b", "a", "c"]);
  });

  test("a dropped project takes the place of the one it was dropped on", () => {
    expect(moveProject(["a", "b", "c"], "a", "c")).toEqual(["b", "c", "a"]);
    expect(moveProject(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
    expect(moveProject(["a", "b", "c"], "b", "b")).toEqual(["a", "b", "c"]);
    expect(moveProject(["a", "b", "c"], "x", "a")).toEqual(["a", "b", "c"]);
  });

  test("a stored order is a list of names, anything else is no order", () => {
    expect(parseOrder(["b", 3, "a"])).toEqual(["b", "a"]);
    expect(renameInOrder(["a", "b", "c"], "b", "z")).toEqual(["a", "z", "c"]);
    expect(withRename({ a: "t1", b: null }, "a", "z")).toEqual({ b: null, z: "t1" });
    expect(withRename({ b: null }, "a", "z")).toEqual({ b: null });
    expect(parseOrder({ b: 1 })).toEqual([]);
    expect(
      buildScene(snapshot({ terminals: projects.flatMap((project) => project.members) }), ["c"]).projects[0]?.name,
    ).toBe("c");
  });

  test("a name must be a slug that no other project has", () => {
    expect(nameProblem("billing", ["audit"])).toBeNull();
    expect(nameProblem("Billing", [])).toContain("lowercase");
    expect(nameProblem("audit", ["audit"])).toContain("exists already");
  });
});

describe("what each project has open", () => {
  test("a project remembers its thread while that thread is still its own", () => {
    const views = withView(withView({}, "a", "t1"), "b", null);
    expect(rememberedThread(views, "a", ["t1", "t2"])).toBe("t1");
    expect(rememberedThread(views, "a", ["t2"])).toBeNull();
    expect(rememberedThread(views, "b", ["t1"])).toBeNull();
    expect(rememberedThread(views, "c", ["t1"])).toBeNull();
  });

  test("stored views are read back, anything else is dropped", () => {
    expect(parseViews({ a: "t1", b: null, c: 3 })).toEqual({ a: "t1", b: null });
    expect(parseViews(["t1"])).toEqual({});
    expect(parseViews(null)).toEqual({});
  });
});

describe("the sessions that wait on the person", () => {
  const lead = terminal({ address: "t1", project: "a", role: "orchestrator", status: "blocked", since: 50 });
  const asked = terminal({
    address: "t2",
    project: "a",
    heading: "Fix it",
    status: "blocked",
    since: 20,
    reported: "needs-you",
  });
  const busy = terminal({ address: "t3", project: "a", heading: "Busy", status: "working" });
  const away = terminal({ address: "box/t4", project: "b", heading: "Elsewhere", status: "blocked", since: 10 });
  const done = terminal({ address: "box/t5", project: "b", heading: "Put away", status: "blocked", resolved: true });
  const all = waits(snapshot({}), projectsOf([lead, asked, busy, away, done]));

  test("are listed across projects, the longest wait first, the orchestrator too", () => {
    expect(all.map((wait) => [wait.terminal, wait.project])).toEqual([
      ["box/t4", "b"],
      ["t2", "a"],
      ["t1", "a"],
    ]);
  });

  test("the next one comes after the session that has the keyboard, around the end", () => {
    expect(nextWait(all, null)?.terminal).toBe("box/t4");
    expect(nextWait(all, "t3")?.terminal).toBe("box/t4");
    expect(nextWait(all, "box/t4")?.terminal).toBe("t2");
    expect(nextWait(all, "t1")?.terminal).toBe("box/t4");
    expect(nextWait([], "t1")).toBeUndefined();
  });
});

describe("a thread's pull request", () => {
  const view = (fields: Record<string, unknown>) =>
    parsePull({
      number: 7,
      url: "https://example.test/pull/7",
      title: "Fix it",
      baseRefName: "main",
      headRefName: "fix-it",
      ...fields,
    });

  test("is read from gh, and says where it stands for the person", () => {
    expect(view({ state: "OPEN", isDraft: true })?.stage).toBe("draft");
    expect(view({ state: "OPEN", isDraft: false, reviewDecision: "" })?.stage).toBe("review");
    expect(view({ state: "OPEN", reviewDecision: "CHANGES_REQUESTED" })?.stage).toBe("changes");
    expect(view({ state: "OPEN", reviewDecision: "APPROVED" })?.stage).toBe("landing");
    expect(view({ state: "OPEN", reviewDecision: "", autoMergeRequest: { mergeMethod: "SQUASH" } })?.stage).toBe(
      "landing",
    );
    const auto = { state: "OPEN", autoMergeRequest: { mergeMethod: "SQUASH" } };
    expect(view({ ...auto, reviewDecision: "CHANGES_REQUESTED" })?.stage).toBe("changes");
    expect(view({ ...auto, reviewDecision: "REVIEW_REQUIRED" })?.stage).toBe("review");
    expect(view({ state: "MERGED", reviewDecision: "APPROVED" })?.stage).toBe("merged");
    expect(view({ state: "CLOSED" })?.stage).toBe("closed");
    expect(view({ state: "OPEN" })).toMatchObject({ base: "main", head: "fix-it" });
    expect(view({ state: "OPEN" })?.title).toBe("Fix it");
    expect(view({ state: "OPEN", headRefName: "" })).toBeNull();
    expect(view({ state: "OPEN", title: "" })).toBeNull();
    expect(stageLabel("changes")).toBe("changes requested");
    expect(parsePull({ url: "https://example.test/pull/7" })).toBeNull();
  });

  test("is stored and read back; one without its branches, or anything else, is dropped", () => {
    const stored = {
      number: 7,
      url: "https://example.test/pull/7",
      title: "Fix it",
      stage: "landing" as const,
      base: "main",
      head: "fix-it",
    };
    const old = { number: 8, url: "https://example.test/pull/8", title: "Old", stage: "review", base: "main" };
    expect(parsePulls({ t1: stored, t2: "oops", t3: { number: "7" }, t4: old })).toEqual({ t1: stored });
    expect(parsePulls({ t1: { ...stored, stage: "soon", state: "MERGED" } }).t1?.stage).toBe("merged");
    expect(parsePulls(null)).toEqual({});
  });

  test("is the one gh printed; a read that fails keeps what was known, unless gh says there is none", () => {
    const known = pull(7, "review");
    const printed = JSON.stringify({ ...known, stage: undefined, state: "MERGED" });
    const kept = (printed: Parameters<typeof pullAnswer>[0], before: typeof known | null) =>
      afterAnswer(pullAnswer(printed), before);
    expect(kept(ok(printed), known)?.stage).toBe("merged");
    expect(kept(ok("<html>"), known)).toBe(known);
    expect(kept(ok('{"number": "7"}'), known)).toBe(known);
    expect(kept(fail("the machine is away"), known)).toBe(known);
    expect(kept(fail("the machine is away"), null)).toBeNull();
    expect(pullAnswer(fail("the machine is away")).kind).toBe("unknown");
    expect(pullAnswer(fail('no pull requests found for branch "b7"')).kind).toBe("none");
    expect(kept(fail("GraphQL: Could not resolve to a PullRequest with the number of 7."), known)).toBeNull();
  });

  test("is asked for again only when it can have changed", () => {
    const branch = { key: "t3", args: [], cwd: "/work", on: null, branch: "fix", since: 5 };
    const link = "https://example.test/o/r/pull/7";
    const declared = { key: link, args: [link], cwd: null, on: null, branch: null, since: 5 };
    expect(isDue(declared, pull(7, "review"), undefined, 3)).toBe(true);
    expect(isDue(declared, pull(7, "merged"), undefined, 3)).toBe(false);
    expect(isDue(branch, pull(7, "merged"), undefined, 3)).toBe(true);
    const miss = { round: 2, branch: "fix", since: 5 };
    expect(isDue(branch, null, miss, 3)).toBe(false);
    expect(isDue(branch, null, { ...miss, branch: "main" }, 3)).toBe(true);
    expect(isDue(branch, null, { ...miss, since: 4 }, 3)).toBe(true);
    expect(isDue(branch, null, miss, 2 + ASK_AGAIN_AFTER)).toBe(true);
  });

  test("moves a thread that rests to Ready for review or Landing; an agent at work says more", () => {
    expect(groupOf("idle", false, "review")).toBe("review");
    expect(groupOf("done", false, "landing")).toBe("landing");
    expect(groupOf("working", false, "review")).toBe("working");
    expect(groupOf("blocked", false, "landing")).toBe("waiting");
    expect(groupOf("done", false, "draft")).toBe("finished");
    expect(groupOf("idle", true, "review")).toBe("resolved");
  });

  test("shows on the thread and in its project's row", () => {
    const lead = terminal({ address: "t1", project: "p", role: "orchestrator" });
    const thread = terminal({ address: "t2", project: "p", heading: "Fix it", status: "idle" });
    const project = only([lead, thread]);
    const pulls = { t2: pull(7, "review") };
    const scene = snapshot({
      spaces: [space({ id: "s1" }, [tab({ id: "a" }), tab({ id: "b" })])],
      panes: [
        pane({ pane: "p1", tab: "a", terminal: "t1" }),
        pane({ pane: "p2", tab: "b", terminal: "t2", cwd: "/work/fix", branch: "fix-it" }),
      ],
      pulls,
    });
    const [row] = projectThreads(scene, project);
    expect(row).toMatchObject({
      checkout: { folder: "/work/fix", branch: "fix-it" },
      refs: [{ kind: "branch", terminal: "t2" }],
      pulls: [pulls.t2],
    });
    expect(groupThreads(row ? [row] : []).map((group) => group.id)).toEqual(["review"]);
    expect(
      projectEntry(project, { selected: false, offline: false, groups: groupsOf(project, scene) }).detail.yours,
    ).toBe("1 to review");
  });

  test("is not read for sessions that share a folder: the branch there belongs to none of them", () => {
    const members = [terminal({ address: "t1", project: "p" }), terminal({ address: "t2", project: "p" })];
    const project = only(members);
    const scene = snapshot({
      terminals: members,
      panes: [
        pane({ pane: "p1", tab: "a", terminal: "t1", cwd: "/work", branch: "main" }),
        pane({ pane: "p2", tab: "b", terminal: "t2", cwd: "/work", branch: "main" }),
      ],
    });
    expect(projectThreads(scene, project).map((thread) => thread.checkout)).toEqual([null, null]);
  });

  test("is read for a session whose folder holds only a plain shell, or the same path on another machine", () => {
    const members = [terminal({ address: "t1", project: "p" }), terminal({ address: "box/t2", project: "p" })];
    const scene = snapshot({
      terminals: members,
      panes: [
        pane({ pane: "p1", tab: "a", terminal: "t1", cwd: "/work", branch: "fix" }),
        pane({ pane: "p2", tab: "b", terminal: "box/t2", cwd: "/work", branch: "fix" }),
        pane({ pane: "p3", tab: "c", terminal: "t9", cwd: "/work", branch: "fix" }),
      ],
    });
    const checkouts = projectThreads(scene, only(members)).map((thread) => thread.checkout?.folder);
    expect(checkouts).toEqual(["/work", "/work"]);
  });
});

describe("the pull requests a thread declares", () => {
  const url = (number: number) => `https://example.test/o/r/pull/${number}`;

  test("make the layers of its review, which opens on the one that most calls for the person", () => {
    const member = terminal({ address: "box/t1", project: "p", heading: "Fix it", declared: [url(1), url(2), url(3)] });
    const known = {
      [url(1)]: pull(1, "merged"),
      [url(2)]: pull(2, "landing", "b1"),
      [url(3)]: pull(3, "review", "b2"),
    };
    const seat = pane({ pane: "p1", tab: "a", terminal: "box/t1", cwd: "/work", branch: "b3" });
    const [thread] = projectThreads(snapshot({ terminals: [member], panes: [seat], pulls: known }), only([member]));
    if (!thread) throw new Error("no thread");
    const request = reviewOf(thread, "/kit/tell.sh");
    expect(request).toMatchObject({
      title: "Fix it",
      place: { folder: "/work", machine: "box" },
      branch: "b3",
      opens: 3,
      sendTo: { terminal: "box/t1", command: ["/kit/tell.sh", "box/t1"] },
    });
    expect(request?.layers.map((layer) => [layer.number, layer.state])).toEqual([
      [2, "landing"],
      [3, "in review"],
    ]);
    expect(reviewOf({ ...thread, checkout: null }, "/kit/tell.sh")).toBeNull();
  });

  test("are read from its label: URLs of pull requests, each once, a few at most", () => {
    expect(parseDeclared(`${url(2)} ${url(1)}`)).toEqual([url(2), url(1)]);
    expect(parseDeclared(`${url(1)}  oops http://example.test/o/r/pull/3 ${url(1)}/files ${url(1)}`)).toEqual([url(1)]);
    expect(parseDeclared(undefined)).toEqual([]);
    expect(parseDeclared(7)).toEqual([]);
    const many = Array.from({ length: MAX_DECLARED + 2 }, (_, index) => url(index + 1));
    expect(parseDeclared(many.join(" "))).toEqual(many.slice(0, MAX_DECLARED));
    expect(parseTerminal({ address: "t1", state: "live", labels: { pulls: url(4) } })?.declared).toEqual([url(4)]);
  });

  test("say where they are on their host", () => {
    expect(placeOf(url(12))).toEqual({ host: "example.test", owner: "o", name: "r", number: 12 });
    expect(placeOf("https://example.test/pull/12")).toBeNull();
  });

  test("win over the branch of its folder, which is asked for a thread that declared none", () => {
    expect(refsOf("t7", [url(1), url(2)])).toEqual([
      { kind: "declared", url: url(1) },
      { kind: "declared", url: url(2) },
    ]);
    expect(refsOf("t7", [])).toEqual([{ kind: "branch", terminal: "t7" }]);
    expect(refsOf("t7", [url(1)]).map(refKey)).toEqual([url(1)]);
    expect(refsOf("box/t7", []).map(refKey)).toEqual(["box/t7"]);
  });

  test("are found in what was read, by their URL or by the thread's address", () => {
    const known = { [url(2)]: pull(2, "review", "b1"), [url(1)]: pull(1, "merged"), t7: pull(9, "draft") };
    expect(stackOf(refsOf("t7", [url(2), url(3), url(1)]), known).map((entry) => entry.number)).toEqual([1, 2]);
    expect(stackOf(refsOf("t7", []), known).map((entry) => entry.number)).toEqual([9]);
    expect(stackOf(refsOf("t8", []), known)).toEqual([]);
  });

  test("show on a thread though its folder is shared", () => {
    const members = [
      terminal({ address: "t1", project: "p", declared: [url(2), url(1)] }),
      terminal({ address: "t2", project: "p" }),
    ];
    const scene = snapshot({
      terminals: members,
      panes: [
        pane({ pane: "p1", tab: "a", terminal: "t1", cwd: "/work", branch: "main" }),
        pane({ pane: "p2", tab: "b", terminal: "t2", cwd: "/work", branch: "main" }),
      ],
      pulls: { [url(1)]: pull(1, "landing"), [url(2)]: pull(2, "review", "b1"), t2: pull(5, "review") },
    });
    const [first, second] = projectThreads(scene, only(members));
    expect(first).toMatchObject({ checkout: null, pulls: [{ number: 1 }, { number: 2 }] });
    expect(second).toMatchObject({ checkout: null, pulls: [{ number: 5 }] });
  });

  test("are asked for once each, on the thread's machine; a branch is asked for in a folder of its own", () => {
    const members = [
      terminal({ address: "box/t1", project: "p", declared: [url(1), url(2)] }),
      terminal({ address: "t2", project: "p", declared: [url(2)] }),
      terminal({ address: "t3", project: "p" }),
      terminal({ address: "t4", project: "p" }),
    ];
    const scene = snapshot({
      terminals: members,
      panes: [
        pane({ pane: "p1", tab: "a", terminal: "box/t1", cwd: "/work", branch: "b2" }),
        pane({ pane: "p3", tab: "c", terminal: "t3", cwd: "/work/three", branch: "fix" }),
      ],
    });
    expect(pullAsks(projectThreads(scene, only(members)))).toEqual([
      { key: url(1), args: [url(1)], cwd: null, on: "box", branch: null, since: null },
      { key: url(2), args: [url(2)], cwd: null, on: null, branch: null, since: null },
      { key: "t3", args: [], cwd: "/work/three", on: null, branch: "fix", since: null },
    ]);
  });
});

describe("a stack of pull requests", () => {
  const numbers = (stack: readonly Pull[]) => stack.map((entry) => entry.number);

  test("goes from the lowest one up, by the branch each one merges into", () => {
    expect(numbers(orderStack([pull(3, "draft", "b2"), pull(1, "review"), pull(2, "review", "b1")]))).toEqual([
      1, 2, 3,
    ]);
    expect(numbers(orderStack([pull(5, "review"), pull(4, "review")]))).toEqual([4, 5]);
    expect(numbers(orderStack([pull(9, "review", "b7"), pull(8, "review"), pull(7, "merged")]))).toEqual([7, 8, 9]);
    expect(numbers(orderStack([pull(2, "review", "b1"), pull(1, "review", "b2")]))).toEqual([1, 2]);
    expect(orderStack([])).toEqual([]);
  });

  test("stands where the pull request that most calls for the person stands", () => {
    const lead = (...stack: Pull[]) => leadPull(stack)?.number ?? null;
    expect(lead(pull(1, "landing"), pull(2, "review", "b1"), pull(3, "draft", "b2"))).toBe(2);
    expect(lead(pull(1, "merged"), pull(2, "landing"))).toBe(2);
    expect(lead(pull(1, "landing"), pull(2, "draft", "b1"))).toBe(2);
    expect(lead(pull(1, "merged"), pull(2, "merged"))).toBe(1);
    expect(lead(pull(1, "review"), pull(2, "review", "b1"))).toBe(1);
    expect(lead(pull(1, "changes"), pull(2, "review", "b1"))).toBe(2);
    expect(lead()).toBeNull();
  });

  test("puts a thread that rests under Ready for review when any of it is ready", () => {
    const urls = [pull(1, "landing").url, pull(2, "review").url];
    const scene = (status: "idle" | "working") => {
      const members = [terminal({ address: "t2", project: "p", status, declared: urls })];
      return projectThreads(
        snapshot({
          terminals: members,
          pulls: { [urls[0] ?? ""]: pull(1, "landing"), [urls[1] ?? ""]: pull(2, "review", "b1") },
        }),
        only(members),
      );
    };
    expect(scene("idle").map((thread) => thread.group)).toEqual(["review"]);
    expect(scene("working").map((thread) => thread.group)).toEqual(["working"]);
  });

  test("leaves out the ones that can no longer change", () => {
    const stack = [pull(1, "merged"), pull(2, "closed"), pull(3, "landing"), pull(4, "draft", "b3")];
    expect(numbers(openPulls(stack))).toEqual([3, 4]);
  });

  test("is told in a few words; neighbours at one stage share them", () => {
    expect(stackLabel([pull(7, "review")])).toBe("#7 in review");
    expect(stackLabel([pull(1, "merged"), pull(2, "review"), pull(3, "review", "b2")])).toBe(
      "#1 merged, #2 #3 in review",
    );
    expect(stackLabel([pull(1, "review"), pull(2, "draft", "b1"), pull(3, "review", "b2")])).toBe(
      "#1 in review, #2 draft, #3 in review",
    );
    expect(stackLabel([])).toBeNull();
  });
});
