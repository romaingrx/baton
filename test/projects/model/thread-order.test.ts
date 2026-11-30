import { describe, expect, test } from "bun:test";
import type { AgentInfo } from "herdr";
import { GROUPS, isYourMove } from "@baton/projects/model/status";
import { agentOrder, groupThreads, steppedThread } from "@baton/projects/model/thread-order";
import { threadAge, threadDetail, threadSummary } from "@baton/projects/model/thread-summary";
import { projectThreads } from "@baton/projects/model/threads";
import { terminal, pull, snapshot, only } from "../../fixtures/projects";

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

  test("a key steps through the threads in the list's order, around the ends and over a resolved one", () => {
    const step = (open: string | null, by: 1 | -1) => steppedThread(threads, open, by)?.key;
    expect(step("t3", 1)).toBe("t2");
    expect(step("t2", 1)).toBe("t1");
    expect(step("t1", 1)).toBe("t3");
    expect(step("t3", -1)).toBe("t1");
    // The open thread is one that is put away: the step starts before the first one.
    expect(step("t4", 1)).toBe("t3");
  });

  test("without an open thread, the step starts at the thread with the keyboard, else before the first one", () => {
    expect(steppedThread(threads, null, 1)?.key).toBe("t3");
    expect(steppedThread(threads, null, -1)?.key).toBe("t1");
    const typing = threads.map((thread) => ({ ...thread, active: thread.key === "t2" }));
    expect(steppedThread(typing, null, 1)?.key).toBe("t1");
    expect(steppedThread([], null, 1)).toBeUndefined();
  });

  test("the step starts at the thread with the keyboard, also when the panel shows another one", () => {
    // A thread in a pane of its own takes the keyboard and leaves the panel on the thread it showed.
    const typing = threads.map((thread) => ({ ...thread, active: thread.key === "t2" }));
    expect(steppedThread(typing, "t3", 1)?.key).toBe("t1");
    expect(steppedThread(typing, "t3", -1)?.key).toBe("t3");
    // A thread that is put away has the keyboard: the step starts at the one the panel shows.
    const away = threads.map((thread) => ({ ...thread, active: thread.key === "t4" }));
    expect(steppedThread(away, "t3", 1)?.key).toBe("t2");
  });

  test("agents follow the list's order, the rest keep theirs after", () => {
    const agent = (address: string) => ({ address }) as AgentInfo;
    const shown = groupThreads(threads).flatMap((group) => group.threads);
    expect(agentOrder([agent("t1"), agent("t9"), agent("t3")], shown)).toEqual(["t3", "t1", "t9"]);
  });
});
