import { describe, expect, test } from "bun:test";
import { projectFootprint } from "@baton/projects/model/footprint";
import { openThreadOf, projectHome, projectThreads, threadAt, type Thread } from "@baton/projects/model/threads";
import { terminal, tab, pane, space, snapshot, only } from "../../fixtures/projects";

function byTitle(threads: Thread[], title: string): Thread {
  const thread = threads.find((candidate) => candidate.title === title);
  if (!thread) throw new Error(`no thread titled ${title}`);
  return thread;
}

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

  test("the open thread is the one with the keyboard, else the one the panel shows", () => {
    // The scene has the keyboard in "Fix Safari export", while the panel shows another thread.
    expect(openThreadOf(scene, [project], "t3")?.title).toBe("Fix Safari export");
    const inOrchestrator = { ...scene, focused: "t1" };
    expect(openThreadOf(inOrchestrator, [project], "t3")?.title).toBe("Log audit");
    expect(openThreadOf(inOrchestrator, [project], null)).toBeUndefined();
    expect(openThreadOf({ ...scene, focused: null }, [project], null)).toBeUndefined();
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
