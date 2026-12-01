import { describe, expect, test } from "bun:test";
import { projectsOf } from "@baton/projects/model/projects";
import { nextWait, waits } from "@baton/projects/model/waits";
import { terminal, snapshot } from "../../fixtures/projects";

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

  test("a thread whose terminal is finished is none, also one that asked before it ended: nothing is there to go to", () => {
    const gone = terminal({
      address: "t6",
      project: "a",
      role: "thread",
      status: "blocked",
      reported: "needs-you",
      live: false,
      ended: true,
    });
    const shell = terminal({ address: "t7", project: "a", role: "thread", status: "blocked", since: 5, ended: true });
    const waiting = waits(snapshot({}), projectsOf([lead, gone, shell]));
    expect(waiting.map((wait) => wait.terminal)).toEqual(["t7", "t1"]);
  });
});
