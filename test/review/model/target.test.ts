import { describe, expect, test } from "bun:test";
import type { Anchor } from "../../../src/review/model/draft";
import { fileRows, reviewFiles } from "../../../src/review/model/rows";
import { isPickable, targetAt, whereOf } from "../../../src/review/model/target";
import { MODIFIED, only, ABOUT, comment, discussion } from "../../fixtures/review";

describe("the lines a comment is written on", () => {
  const file = only(MODIFIED);
  const at = (side: "old" | "new", line: number): Anchor => ({ path: "src/app.ts", side, line });
  const said = [
    comment({ path: "src/app.ts", line: 3, start: { side: "new", line: 2 }, code: "two lines", body: "Why?" }),
  ];
  const [entry] = reviewFiles([file], said, [discussion({ path: "src/app.ts", line: 4 })]);
  if (!entry) throw new Error("expected a file");
  const rows = fileRows(entry, 60);

  test("open from a line or from a card under it, and from no other row", () => {
    const kinds = rows.filter(isPickable).map((row) => row.kind);
    expect(new Set(kinds)).toEqual(new Set(["line", "card"]));
    expect(rows.some((row) => row.kind === "hunk" && isPickable(row))).toBe(false);
    expect(isPickable(undefined)).toBe(false);
  });

  test("are one line with its text, for a line without a comment", () => {
    expect(targetAt(rows, at("new", 4), undefined, ABOUT)).toEqual({
      anchor: { ...at("new", 4), start: null },
      pivot: at("new", 4),
      code: "return a;",
      written: false,
      about: ABOUT,
    });
    expect(targetAt(rows, at("new", 90), undefined, null).code).toBe("");
  });

  test("are the lines of the comment that ends there, with the text it quoted", () => {
    const [written] = said;
    const target = targetAt(rows, at("new", 3), written, null);
    expect(target).toMatchObject({ pivot: at("new", 3), code: "two lines", written: true, about: null });
    expect(target.anchor).toMatchObject({ ...at("new", 3), start: { side: "new", line: 2 } });
  });

  test("are named by their file, their numbers and what they answer", () => {
    const one = targetAt(rows, at("new", 4), undefined, null);
    expect(whereOf(one)).toBe("app.ts · Line 4");
    expect(whereOf(targetAt(rows, at("old", 2), undefined, null))).toBe("app.ts · Line 2, which the branch removes");
    expect(whereOf(targetAt(rows, at("new", 3), said[0], null))).toBe("app.ts · Lines 2-3");
    expect(whereOf({ ...one, about: ABOUT })).toBe("app.ts · Line 4 · in answer to @ana on GitHub");
  });
});
