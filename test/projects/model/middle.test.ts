import { describe, expect, test } from "bun:test";
import { projectsOf } from "../../../src/projects/model/projects";
import { middleSession } from "../../../src/projects/model/middle";
import { terminal, tab, pane, space, snapshot } from "../../fixtures/projects";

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
