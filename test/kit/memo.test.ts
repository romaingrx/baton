import { describe, expect, test } from "bun:test";
import { remember } from "../../src/kit/memo";

describe("a remembered value", () => {
  test("is computed again only when a part of its key changed", () => {
    let runs = 0;
    const sum = remember((a: number, b: readonly number[]) => {
      runs++;
      return a + b.length;
    });
    const list = [1, 2];
    expect(sum(1, list)).toBe(3);
    expect(sum(1, list)).toBe(3);
    expect(runs).toBe(1);
    expect(sum(1, [1, 2])).toBe(3);
    expect(runs).toBe(2);
    expect(sum(2, [1, 2])).toBe(4);
    expect(runs).toBe(3);
  });

  test("takes a key of its own", () => {
    let runs = 0;
    const size = remember(
      (list: readonly number[]) => {
        runs++;
        return list.length;
      },
      (list) => [list.join(",")],
    );
    expect(size([1, 2])).toBe(2);
    expect(size([1, 2])).toBe(2);
    expect(runs).toBe(1);
    expect(size([1, 2, 3])).toBe(3);
    expect(runs).toBe(2);
  });
});
