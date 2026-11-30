import { describe, expect, test } from "bun:test";
import { age } from "../../src/kit/time";

describe("age", () => {
  test("rounds down to minutes, hours, then days", () => {
    expect(age(20_000)).toBe("now");
    expect(age(5 * 60_000)).toBe("5m");
    expect(age(3 * 3_600_000 + 59 * 60_000)).toBe("3h");
    expect(age(50 * 3_600_000)).toBe("2d");
  });
});
