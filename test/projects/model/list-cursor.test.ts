import { describe, expect, test } from "bun:test";
import {
  childOf,
  groupStopKey,
  steppedStop,
  stopAfterFold,
  stopAt,
  stopInGroup,
  stopOfThread,
  stopsOf,
  threadStopKey,
} from "@baton/projects/model/list-cursor";
import { groupThreads } from "@baton/projects/model/thread-order";
import { projectThreads } from "@baton/projects/model/threads";
import { only, snapshot, terminal } from "../../fixtures/projects";

describe("the keyboard in the thread list", () => {
  // Three groups, in the order the list shows them: one waits, two work, one is put away.
  const threads = projectThreads(
    snapshot({}),
    only([
      terminal({ address: "t1", project: "p", heading: "first at work", status: "working" }),
      terminal({ address: "t2", project: "p", heading: "second at work", status: "working" }),
      terminal({ address: "t3", project: "p", heading: "ask", status: "blocked" }),
      terminal({ address: "t4", project: "p", heading: "put away", status: "done", resolved: true }),
    ]),
  );
  const groups = groupThreads(threads);
  const none = new Set<string>();
  const folded = new Set(["resolved"]);
  const keys = (hidden: ReadonlySet<string>) => stopsOf(groups, hidden).map((stop) => stop.key);

  test("stops on each thread, in the order of the list", () => {
    expect(groups.map((group) => group.id)).toEqual(["waiting", "working", "resolved"]);
    expect(keys(none)).toEqual(["thread:t3", "thread:t1", "thread:t2", "thread:t4"]);
  });

  test("stops on the heading of a folded group, in place of its threads", () => {
    expect(keys(folded)).toEqual(["thread:t3", "thread:t1", "thread:t2", "group:resolved"]);
    expect(keys(new Set(["working", "resolved"]))).toEqual(["thread:t3", "group:working", "group:resolved"]);
  });

  test("moves one stop down or up, across the groups, and stays at an end", () => {
    const stops = stopsOf(groups, folded);
    const step = (cursor: string | null, by: 1 | -1) => steppedStop(stops, cursor, by)?.key ?? null;
    expect(step("thread:t3", 1)).toBe("thread:t1");
    expect(step("thread:t2", 1)).toBe("group:resolved");
    expect(step("group:resolved", 1)).toBe("group:resolved");
    expect(step("thread:t1", -1)).toBe("thread:t3");
    expect(step("thread:t3", -1)).toBe("thread:t3");
  });

  test("starts on the first stop when it has none, or when its stop is gone", () => {
    const stops = stopsOf(groups, folded);
    expect(steppedStop(stops, null, 1)?.key).toBe("thread:t3");
    expect(steppedStop(stops, "thread:gone", -1)?.key).toBe("thread:t3");
    expect(stopAt(stops, "thread:gone")?.key).toBe("thread:t3");
    expect(stopAt(stops, "thread:t2")?.key).toBe("thread:t2");
    expect(steppedStop([], null, 1)).toBeNull();
    expect(stopAt([], null)).toBeNull();
  });

  test("stays at its place when its stop leaves the list: the next row comes up under it", () => {
    const stops = stopsOf(groups, folded);
    // The thread at place 1 was resolved: the one that was under it is there now.
    const left = stops.filter((stop) => stop.key !== "thread:t1");
    expect(stopAt(left, "thread:t1", 1)?.key).toBe("thread:t2");
    // It was the last one: the keyboard is on the one that is last now.
    expect(stopAt(left, "thread:gone", 7)?.key).toBe("group:resolved");
    expect(stopAt(stops, "thread:t2", 0)?.key).toBe("thread:t2");
    expect(stopAt([], "thread:t1", 1)).toBeNull();
  });

  test("lands on the row of the thread that it comes from, when that row shows", () => {
    expect(stopOfThread(stopsOf(groups, folded), "t2")).toBe("thread:t2");
    // The thread is in a folded group, or is no thread of the list.
    expect(stopOfThread(stopsOf(groups, folded), "t4")).toBeNull();
    expect(stopOfThread(stopsOf(groups, folded), null)).toBeNull();
  });

  test("goes on to the first thread of a group that is opened from its heading", () => {
    expect(stopInGroup(groups, "resolved")).toBe("thread:t4");
    expect(stopInGroup(groups, "working")).toBe("thread:t1");
    expect(stopInGroup(groups, "review")).toBeNull();
  });

  test("stays with a group that folds over its row, on the heading of that group", () => {
    expect(stopAfterFold(groups, "working", "thread:t2")).toBe("group:working");
    // The keyboard was in another group, on a heading, or nowhere: it stays.
    expect(stopAfterFold(groups, "working", "thread:t3")).toBe("thread:t3");
    expect(stopAfterFold(groups, "working", "group:resolved")).toBe("group:resolved");
    expect(stopAfterFold(groups, "working", null)).toBeNull();
    expect(stopAfterFold(groups, "review", "thread:t2")).toBe("thread:t2");
  });

  test("names a stop by the terminal of its thread, or by its group", () => {
    const [first] = threads;
    expect(first && threadStopKey(first)).toBe("thread:t1");
    expect(groupStopKey("resolved")).toBe("group:resolved");
    expect(stopsOf(groups, folded).at(-1)?.key).toBe(groupStopKey("resolved"));
  });

  test("names the child of the list to scroll to: each group is a heading, then its threads while it is open", () => {
    // waiting: heading 0, t3 1; working: heading 2, t1 3, t2 4; resolved: heading 5, folded.
    const child = (key: string) => childOf(groups, folded, key);
    expect(child("thread:t3")).toBe(1);
    expect(child("thread:t1")).toBe(3);
    expect(child("thread:t2")).toBe(4);
    expect(child("group:resolved")).toBe(5);
    expect(childOf(groups, none, "thread:t4")).toBe(6);
    expect(child("thread:t4")).toBeNull();
    expect(child("thread:gone")).toBeNull();
  });
});
