import { describe, expect, test } from "bun:test";
import { fail, ok } from "@baton/kit/result";
import {
  endedAddresses,
  endedRecord,
  listedAddresses,
  liveKey,
  orderEnded,
  parseEnded,
  planEnded,
  recordAfter,
  withEnded,
} from "@baton/projects/model/ended";
import { parseTerminal } from "@baton/projects/model/terminal";

const resolved = { address: "t1", name: "web-fix", state: "finished", labels: { role: "thread", resolved: "true" } };
const open = { address: "box/t2", name: "web-tax", state: "finished", labels: { role: "thread" } };

describe("what the core lists", () => {
  const threads = {
    terminals: [
      { address: "t1", state: "finished", reason: "killed" },
      { address: "t3", state: "live" },
      { address: "box/t2", state: "finished", reason: "exited" },
      { address: "t4", state: "finished", reason: "killed" },
      { state: "finished" },
      "oops",
    ],
  };

  test("gives the addresses of every terminal, the live ones and the finished ones", () => {
    expect(listedAddresses(threads)).toEqual(["t1", "t3", "box/t2", "t4"]);
  });

  test("the threads that can come back are the finished ones that were resolved, or that ended by themselves", () => {
    expect(endedAddresses(threads, { terminals: [{ address: "t1" }] })).toEqual(["t1", "box/t2"]);
  });

  test("a thread whose tab the person closed is gone: it was killed, and is not resolved", () => {
    expect(endedAddresses(threads, { terminals: [] })).toEqual(["box/t2"]);
    expect(endedAddresses(threads, { terminals: [{ address: "t4" }] })).toEqual(["box/t2", "t4"]);
  });

  test.each([[null], ["oops"], [{}], [{ terminals: "oops" }]])("gives none for %p", (printed) => {
    expect(listedAddresses(printed)).toEqual([]);
    expect(endedAddresses(printed, printed)).toEqual([]);
  });
});

describe("the record of a finished terminal", () => {
  test("keeps the fields that the mod reads, and no other", () => {
    const got = { ...resolved, turn: 4, status_ms: 7, created_ms: 3, argv: ["sh"], pid: 9, cols: 80 };
    expect(endedRecord(got)).toEqual({ ...resolved, turn: 4, status_ms: 7, created_ms: 3 });
  });

  test("reads as a thread whose session ended", () => {
    const record = endedRecord(resolved);
    expect(record && parseTerminal(record, 0)).toMatchObject({ address: "t1", live: false, ended: true });
  });

  test.each([[{ ...resolved, state: "live" }], [{ state: "finished" }], ["oops"], [null]])("is none for %p", (got) => {
    expect(endedRecord(got)).toBeNull();
  });

  test("is what the core gave, when the read worked", () => {
    expect(recordAfter(ok({ ...open, pid: 9 }), resolved)).toEqual(open);
    expect(recordAfter(ok({ ...open, state: "live" }), open)).toBeNull();
  });

  test("stays what was known when the read failed: the core still lists the terminal", () => {
    expect(recordAfter(fail("the machine is away"), open)).toBe(open);
    expect(recordAfter(fail("the machine is away"), undefined)).toBeNull();
  });

  test("is stored as a list, and what is no finished terminal in it is dropped", () => {
    expect(parseEnded([resolved, { ...open, state: "live" }, "oops", open])).toEqual([resolved, open]);
    expect(parseEnded({ t1: resolved })).toEqual([]);
    expect(parseEnded(undefined)).toEqual([]);
  });
});

describe("which finished terminals to read again", () => {
  test("a thread that is resolved is read once", () => {
    expect(planEnded(["t1", "box/t2"], [resolved, open], false)).toEqual({ keep: [resolved], ask: ["box/t2"] });
  });

  test("one that is not resolved is read at each read: the orchestrator can still resolve it", () => {
    expect(planEnded(["box/t2"], [open], false)).toEqual({ keep: [], ask: ["box/t2"] });
  });

  test("one that the core no longer lists is forgotten, as after a resume", () => {
    expect(planEnded([], [resolved, open], false)).toEqual({ keep: [], ask: [] });
  });

  test("one that is new is asked for", () => {
    expect(planEnded(["t1", "t9"], [resolved], false)).toEqual({ keep: [resolved], ask: ["t9"] });
  });

  test("all are read again after a change to their labels", () => {
    expect(planEnded(["t1", "box/t2"], [resolved, open], true)).toEqual({ keep: [], ask: ["t1", "box/t2"] });
  });
});

describe("the terminals the mod draws from", () => {
  test("are the live ones, then the finished ones it read", () => {
    const live = [{ address: "t3", name: "web", state: "live" }];
    expect(withEnded(live, [resolved, open])).toEqual([...live, resolved, open]);
  });

  test("a record of an address that is live is behind", () => {
    const live = [{ address: "t1", state: "live" }];
    expect(withEnded(live, [resolved, open])).toEqual([...live, open]);
  });

  test("a record is behind when a live terminal on its machine has its name: the thread was resumed", () => {
    const resumed = { address: "t9", name: "web-fix", state: "live" };
    expect(withEnded([resumed], [resolved, open])).toEqual([resumed, open]);
  });

  test("a terminal of that name on another machine is another thread", () => {
    const elsewhere = { address: "t9", name: "web-tax", state: "live" };
    expect(withEnded([elsewhere], [open])).toEqual([elsewhere, open]);
    const unnamed = { address: "t8", state: "live" };
    expect(withEnded([unnamed], [{ address: "t1", state: "finished" }])).toHaveLength(2);
  });

  test("the records are stored in the order of their addresses", () => {
    expect(orderEnded([resolved, open])).toEqual([open, resolved]);
    expect(orderEnded([open, resolved])).toEqual([open, resolved]);
  });

  test("some terminals make one word, whatever their order", () => {
    expect(liveKey(["t2", "box/t1"])).toBe(liveKey(["box/t1", "t2"]));
    expect(liveKey(["t2"])).not.toBe(liveKey(["t2", "t3"]));
    expect(liveKey([])).toBe("");
  });
});
