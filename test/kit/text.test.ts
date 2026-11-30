import { describe, expect, test } from "bun:test";
import { joinParts } from "../../src/kit/text";

describe("the parts of a line", () => {
  test("are joined by a dot, without the ones that are missing", () => {
    expect(joinParts(["box", null, "2m"])).toBe("box · 2m");
    expect(joinParts([null])).toBeNull();
    expect(joinParts([])).toBeNull();
  });
});
