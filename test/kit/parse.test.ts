import { describe, expect, test } from "bun:test";
import { parseJson } from "../../src/kit/parse";
import { ok } from "../../src/kit/result";

describe("the JSON a program printed", () => {
  test("is read, with its fields still to be checked", () => {
    expect(parseJson('{"number": 7}')).toEqual(ok({ number: 7 }));
    expect(parseJson("null")).toEqual(ok(null));
  });

  test("is a failure when it is no JSON", () => {
    const read = parseJson("<html>");
    expect(read.ok).toBe(false);
    expect(read.ok ? "" : read.error).not.toBe("");
  });
});
