import { describe, expect, test } from "bun:test";
import { takeHanded, TAKEN_WITHIN, type Handed } from "@baton/projects/model/handed";

describe("the work that an overlay handed over", () => {
  const handed = (work: string, at: number): Handed<string> => ({ failure: `Could not ${work}`, work, at });

  test("is run when the copy that stays takes it in time, in its order", () => {
    const waiting = [handed("close", 1_000), handed("rename", 1_200)];
    const { due, late } = takeHanded(waiting, 1_000 + TAKEN_WITHIN);
    expect(due.map((one) => one.work)).toEqual(["close", "rename"]);
    expect(late).toEqual([]);
  });

  test("is not run once it waited too long: the person confirmed it for that moment", () => {
    const waiting = [handed("close", 1_000), handed("rename", 4_000)];
    const { due, late } = takeHanded(waiting, 1_001 + TAKEN_WITHIN);
    expect(due.map((one) => one.work)).toEqual(["rename"]);
    expect(late.map((one) => one.failure)).toEqual(["Could not close"]);
  });

  test("is run when the clock went back since it was handed over", () => {
    expect(takeHanded([handed("close", 2_000)], 1_000).due.map((one) => one.work)).toEqual(["close"]);
  });

  test("is nothing when nothing waits", () => {
    expect(takeHanded([], 1_000)).toEqual({ due: [], late: [] });
  });
});
