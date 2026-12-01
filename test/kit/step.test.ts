import { describe, expect, test } from "bun:test";
import { neighbor } from "@baton/kit/step";

describe("a step in a list", () => {
  const items = ["a", "b", "c"];

  test("goes to the next item or to the one before", () => {
    expect(neighbor(items, 0, 1)).toBe("b");
    expect(neighbor(items, 2, -1)).toBe("b");
  });

  test("goes around the ends", () => {
    expect(neighbor(items, 2, 1)).toBe("a");
    expect(neighbor(items, 0, -1)).toBe("c");
  });

  test("from no place starts at the first item, or at the last one for a step back", () => {
    expect(neighbor(items, null, 1)).toBe("a");
    expect(neighbor(items, null, -1)).toBe("c");
  });

  test("gives nothing in a list without an item", () => {
    expect(neighbor([], null, 1)).toBeUndefined();
  });
});
