import { describe, expect, test } from "bun:test";
import { projectEntry } from "@baton/projects/model/entries";
import { closingWords, liveMembers, ownSpace } from "@baton/projects/model/footprint";
import { sessionMark, threadDetail } from "@baton/projects/model/thread-summary";
import {
  openThreadOf,
  projectHome,
  projectThreads,
  stepsOf,
  threadAt,
  type Step,
  type Thread,
} from "@baton/projects/model/threads";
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
    expect(ownSpace(scene, project)).toBe("sp-p");
    const visitor = pane({ pane: "p9", tab: "someone-else", terminal: "t9" });
    const withTab = { ...own, tabs: [...own.tabs, tab({ id: "someone-else" })] };
    expect(ownSpace(snapshot({ ...scene, spaces: [withTab], panes: [...scene.panes, visitor] }), project)).toBeNull();
    const beside = pane({ pane: "p9", tab: "lead", terminal: "t9" });
    expect(ownSpace(snapshot({ ...scene, panes: [...scene.panes, beside] }), project)).toBeNull();
  });

  test("a session of the project in a split of its space is inside it", () => {
    const split = pane({ pane: "p4", tab: "lead", terminal: "box/t4" });
    expect(ownSpace(snapshot({ ...scene, panes: [...scene.panes, split] }), project)).toBe("sp-p");
  });
});

describe("a thread whose session ended", () => {
  const lead = terminal({ address: "t1", project: "p", role: "orchestrator", agent: true });
  const put = terminal({
    address: "t2",
    project: "p",
    role: "thread",
    heading: "Put away",
    resolved: true,
    live: false,
    ended: true,
    kit: "0",
  });
  const lost = terminal({
    address: "t3",
    project: "p",
    role: "thread",
    heading: "After a restart",
    ended: true,
    status: "blocked",
    kit: "0",
  });
  const runs = terminal({ address: "t4", project: "p", role: "thread", heading: "No id", resolved: true, agent: true });
  const works = terminal({ address: "t5", project: "p", role: "thread", heading: "At work", status: "working" });
  const project = only([lead, put, lost, runs, works]);
  const scene = snapshot({
    spaces: [space({ id: "sp-p" }, [tab({ id: "lead" }), tab({ id: "lost" })])],
    panes: [pane({ pane: "p1", tab: "lead", terminal: "t1" }), pane({ pane: "p3", tab: "lost", terminal: "t3" })],
  });
  const threads = projectThreads(scene, project);

  test("is a thread of its project, in the group of its state", () => {
    expect(threads.map((thread) => [thread.title, thread.group, thread.ended])).toEqual([
      ["Put away", "resolved", true],
      ["After a restart", "waiting", true],
      ["No id", "resolved", false],
      ["At work", "working", false],
    ]);
  });

  test("runs no agent, though it can carry the status of its last report", () => {
    expect(byTitle(threads, "After a restart")).toMatchObject({ agent: false, status: "blocked" });
    expect(byTitle(threads, "Put away").agent).toBe(false);
    expect(byTitle(threads, "No id").agent).toBe(true);
  });

  test("shows nowhere when its terminal is finished, and where its shell is otherwise", () => {
    expect(byTitle(threads, "Put away").opens).toBeNull();
    expect(byTitle(threads, "After a restart").opens).toBe("panel");
  });

  test("says nothing of its kit: it gets the kit of the day it is resumed", () => {
    expect(byTitle(threads, "Put away").kit).toBeNull();
    expect(byTitle(threads, "After a restart").kit).toBeNull();
  });

  test("says so in its row where its group does not", () => {
    expect(threads.map((thread) => threadDetail(thread))).toEqual([null, "ended", "still running", null]);
    expect(sessionMark({ ended: true, resolved: true })).toBeNull();
  });

  test.each<[boolean, boolean, Step[]]>([
    [false, false, ["resolve"]],
    [true, true, ["resume"]],
    [true, false, ["resume", "resolve"]],
    [false, true, ["resolve", "reopen"]],
  ])("with ended %p and resolved %p, its steps are %p", (ended, resolved, steps) => {
    expect([...stepsOf({ ended, resolved })]).toEqual(steps);
  });

  test("is no session of its project when its terminal is finished", () => {
    expect(liveMembers(project).map((member) => member.address)).toEqual(["t1", "t3", "t4", "t5"]);
    expect(ownSpace(scene, project)).toBe("sp-p");
  });

  test("closing its project says that it ends the terminals that run and removes the finished threads", () => {
    expect(closingWords(project)).toBe("End 4 sessions, remove 1 thread");
    expect(closingWords(only([lead, works]))).toBe("End 2 sessions");
  });

  test("counts in its project's row by its group", () => {
    const entry = projectEntry(project, { selected: false, offline: false, groups: threads.map((t) => t.group) });
    expect(entry.detail).toEqual({ yours: "1 waiting", rest: "1 working" });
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

  test("it has no space of its own to close", () => {
    expect(ownSpace(scene, project)).toBeNull();
  });
});
