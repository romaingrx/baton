import { describe, expect, test } from "bun:test";
import {
  emptyDesk,
  hand,
  offer,
  stays,
  take,
  TAKEN_WITHIN,
  type Desk,
  type Handed,
  type Wake,
} from "@baton/kit/handed";
import { DONE, fail, ok, type Outcome } from "@baton/kit/result";

const GONE = "the copy went";
const NOT_TAKEN = "not taken in time";

/** Work that writes down when it runs and how it ended. Its step ends when `finish` is called. */
function work(name: string, at: number, log: string[]) {
  let finish: (outcome: Outcome) => void = () => {};
  const handed: Handed = {
    at,
    run: () => {
      log.push(`run ${name}`);
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
    tell: (outcome) => log.push(`${name}: ${outcome.ok ? "done" : outcome.error}`),
  };
  return { handed, finish: (outcome: Outcome) => finish(outcome) };
}

/** Lets the steps that ended tell their end. */
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** A copy that stays. It takes the work when its timer runs: `take`. */
function quietCopy(desk: Desk) {
  const wake: Wake = () => DONE;
  const leave = offer(desk, wake, GONE);
  return { leave, take: (now: number) => take(desk, wake, now, NOT_TAKEN) };
}

/** A copy that stays, and takes the work at once when it is woken, as on a command of its mod. */
function wokenCopy(desk: Desk, woken: Outcome = DONE): () => void {
  const wake: Wake = () => {
    take(desk, wake, 1_000, NOT_TAKEN);
    return woken;
  };
  return offer(desk, wake, GONE);
}

describe("the work that an overlay handed over", () => {
  test("is for the overlay to run while no copy stays", () => {
    const log: string[] = [];
    const desk = emptyDesk();
    expect(stays(desk)).toBe(false);
    expect(hand(desk, work("close", 1_000, log).handed)).toBe(false);
    expect(desk.waiting).toEqual([]);
    expect(log).toEqual([]);
  });

  test("runs in the copy that stays, and tells its end", async () => {
    const log: string[] = [];
    const desk = emptyDesk();
    wokenCopy(desk);
    const close = work("close", 1_000, log);
    expect(hand(desk, close.handed)).toBe(true);
    expect(log).toEqual(["run close"]);
    close.finish(fail("t7 is still running"));
    await settled();
    expect(log).toEqual(["run close", "close: t7 is still running"]);
    expect(desk.running.size).toBe(0);
  });

  test("a step that throws ends its work with a failure", async () => {
    const log: string[] = [];
    const desk = emptyDesk();
    wokenCopy(desk);
    const handed: Handed = {
      at: 1_000,
      run: () => {
        throw new Error("a bug");
      },
      tell: (outcome) => log.push(outcome.ok ? "done" : outcome.error),
    };
    hand(desk, handed);
    await settled();
    expect(log).toEqual(["a bug"]);
  });

  test("waits for the timer of a copy that got no command, and runs in its order", () => {
    const log: string[] = [];
    const desk = emptyDesk();
    const copy = quietCopy(desk);
    hand(desk, work("close", 1_000, log).handed);
    hand(desk, work("rename", 1_200, log).handed);
    expect(log).toEqual([]);
    copy.take(1_000 + TAKEN_WITHIN);
    expect(log).toEqual(["run close", "run rename"]);
  });

  test("is not run once it waited too long: the person asked for it at that moment", () => {
    const log: string[] = [];
    const desk = emptyDesk();
    const copy = quietCopy(desk);
    hand(desk, work("close", 1_000, log).handed);
    hand(desk, work("rename", 4_000, log).handed);
    copy.take(1_001 + TAKEN_WITHIN);
    expect(log).toEqual([`close: ${NOT_TAKEN}`, "run rename"]);
    expect(desk.waiting).toEqual([]);
  });

  test("is run when the clock went back since it was handed over", () => {
    const log: string[] = [];
    const desk = emptyDesk();
    const copy = quietCopy(desk);
    hand(desk, work("close", 2_000, log).handed);
    copy.take(1_000);
    expect(log).toEqual(["run close"]);
  });

  test("ends with why when the copy cannot be woken, and is not run later", () => {
    const log: string[] = [];
    const desk = emptyDesk();
    const wake: Wake = () => fail("Herdr took no command");
    offer(desk, wake, GONE);
    expect(hand(desk, work("close", 1_000, log).handed)).toBe(true);
    expect(log).toEqual(["close: Herdr took no command"]);
    take(desk, wake, 1_000, NOT_TAKEN);
    expect(log).toEqual(["close: Herdr took no command"]);
  });

  test("goes on when the copy took it before its wake failed", async () => {
    const log: string[] = [];
    const desk = emptyDesk();
    wokenCopy(desk, fail("Herdr took no command"));
    const close = work("close", 1_000, log);
    hand(desk, close.handed);
    close.finish(ok(null));
    await settled();
    expect(log).toEqual(["run close", "close: done"]);
  });

  test("ends with a failure when the last copy goes, and is told no second end when its step ends", async () => {
    const log: string[] = [];
    const desk = emptyDesk();
    const copy = quietCopy(desk);
    const close = work("close", 1_000, log);
    hand(desk, close.handed);
    copy.take(1_000);
    hand(desk, work("rename", 1_000, log).handed);
    copy.leave();
    expect(log).toEqual(["run close", `rename: ${GONE}`, `close: ${GONE}`]);
    expect(stays(desk)).toBe(false);
    close.finish(ok(null));
    await settled();
    expect(log).toEqual(["run close", `rename: ${GONE}`, `close: ${GONE}`]);
  });

  test("of a copy that goes ends with a failure, and the rest stays with the copy that is left", async () => {
    const log: string[] = [];
    const desk = emptyDesk();
    const first = quietCopy(desk);
    const second = quietCopy(desk);
    const close = work("close", 1_000, log);
    const rename = work("rename", 1_000, log);
    const start = work("start", 1_000, log);
    hand(desk, close.handed);
    first.take(1_000);
    hand(desk, rename.handed);
    second.take(1_000);
    hand(desk, start.handed);
    first.leave();
    expect(log).toEqual(["run close", "run rename", `close: ${GONE}`]);
    expect(stays(desk)).toBe(true);
    rename.finish(ok(null));
    await settled();
    second.take(1_000);
    expect(log).toEqual(["run close", "run rename", `close: ${GONE}`, "rename: done", "run start"]);
  });

  test("a copy that goes twice ends one offer", () => {
    const desk = emptyDesk();
    const old = quietCopy(desk);
    quietCopy(desk);
    old.leave();
    old.leave();
    expect(stays(desk)).toBe(true);
  });
});
