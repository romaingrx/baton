import { describe, expect, test } from "bun:test";
import { ok, type Outcome } from "@baton/kit/result";
import { beginSend, followSend, type Sends, type Shows } from "@baton/review/model/sends";

/** A send that ends when `finish` is called. It writes down that it began, and keeps what says whether a review shows it. */
function slowSend(log: string[]) {
  let finish: (outcome: Outcome) => void = () => {};
  let shown: Shows = () => false;
  const begin = (shows: Shows): Promise<Outcome> => {
    log.push("began");
    shown = shows;
    return new Promise((resolve) => {
      finish = resolve;
    });
  };
  return { begin, finish: (outcome: Outcome) => finish(outcome), shown: () => shown() };
}

const open: Shows = () => true;
const closed: Shows = () => false;

describe("the sends that are under way", () => {
  test("a draft has one send at a time: a second Send follows the first", async () => {
    const log: string[] = [];
    const sends: Sends = new Map();
    const first = slowSend(log);
    const second = slowSend(log);
    const sent = beginSend(sends, "t7#12", closed, true, first.begin);
    const again = beginSend(sends, "t7#12", open, true, second.begin);
    expect(again).toBe(sent);
    expect(log).toEqual(["began"]);
    first.finish(ok(null));
    expect(await again).toEqual(ok(null));
  });

  test("a review that opens meanwhile follows the send, and none is there once it ended", async () => {
    const sends: Sends = new Map();
    const send = slowSend([]);
    expect(followSend(sends, "t7#12", open)).toBeUndefined();
    const sent = beginSend(sends, "t7#12", closed, true, send.begin);
    expect(followSend(sends, "t7#12", open)).toBe(sent);
    send.finish(ok(null));
    await sent;
    expect(followSend(sends, "t7#12", open)).toBeUndefined();
    expect(sends.size).toBe(0);
  });

  test("the drafts of two pull requests are sent side by side", () => {
    const log: string[] = [];
    const sends: Sends = new Map();
    const lower = beginSend(sends, "t7#12", open, true, slowSend(log).begin);
    const upper = beginSend(sends, "t7#13", open, true, slowSend(log).begin);
    expect(upper).not.toBe(lower);
    expect(log).toEqual(["began", "began"]);
  });

  test("a review shows the end while one that follows the send is open with its draft", () => {
    const sends: Sends = new Map();
    const send = slowSend([]);
    let first = true;
    beginSend(sends, "t7#12", () => first, true, send.begin);
    expect(send.shown()).toBe(true);
    first = false;
    expect(send.shown()).toBe(false);
    followSend(sends, "t7#12", open);
    expect(send.shown()).toBe(true);
  });

  test("a send that ends with its review is not kept: it would be under way for good", () => {
    const log: string[] = [];
    const sends: Sends = new Map();
    beginSend(sends, "t7#12", open, false, slowSend(log).begin);
    expect(sends.size).toBe(0);
    beginSend(sends, "t7#12", open, false, slowSend(log).begin);
    expect(log).toEqual(["began", "began"]);
  });
});
