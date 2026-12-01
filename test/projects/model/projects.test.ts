import { describe, expect, test } from "bun:test";
import { projectEntry } from "@baton/projects/model/entries";
import { KIT_VERSION } from "@baton/projects/model/agent-kit";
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
} from "@baton/projects/model/projects";
import { buildScene } from "@baton/projects/model/scene";
import type { Group } from "@baton/projects/model/status";
import type { Terminal } from "@baton/projects/model/terminal";
import { withRename } from "@baton/projects/model/views";
import { terminal, snapshot, groupsOf, only } from "../../fixtures/projects";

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

  test("keeps the threads whose session ended, while a terminal of the project is live", () => {
    const ended = terminal({ address: "t7", project: "billing", role: "thread", live: false, ended: true });
    expect(only([lead, ended]).members.map((member) => member.address)).toEqual(["t1", "t7"]);
  });

  test("is none when only threads whose session ended are left of it, as after it was closed", () => {
    const ended = terminal({ address: "t7", project: "closed", role: "thread", live: false, ended: true });
    expect(projectsOf([ended, other]).map((project) => project.name)).toEqual(["audit"]);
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
