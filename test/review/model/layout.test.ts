import { describe, expect, test } from "bun:test";
import { fileKey, type ReviewFile, type Row } from "@baton/review/model/rows";
import { buildFile, fileAt, listOf, rowToReveal, rowToShow, rowUnder, staleFiles } from "@baton/review/model/layout";
import { MODIFIED, BINARY, comment, only } from "../../fixtures/review";

describe("the review's files in one scroll", () => {
  const entry = (path: string): ReviewFile => ({
    file: { ...only(MODIFIED), path },
    comments: [],
    discussions: [],
    gone: false,
  });
  const files = [entry("a.ts"), entry("b.ts"), { ...entry("gone.ts"), file: { ...only(BINARY), path: "gone.ts" } }];
  const build = (some: readonly ReviewFile[], columns: number, round: number) =>
    new Map(some.map((file) => [file.file.path, buildFile(file, columns, round)]));
  const built = build(files, 60, 1);
  const heightOf = (row: Row) => (row.kind === "file" ? 40 : 20);
  const listed = listOf(files, built, heightOf);
  const { rows } = listed;

  test("are one list: each file's opening row, then its own rows, with a key of its own for every row", () => {
    const opens = rows.flatMap((row, index) => (row.kind === "file" ? [`${index} ${row.entry.file.path}`] : []));
    expect(opens).toEqual(["0 a.ts", "10 b.ts", "20 gone.ts"]);
    expect(rows.map((row) => row.key)).toContain(fileKey("b.ts"));
    expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
    expect(listOf([], built, heightOf).rows).toEqual([]);
    expect(listed.widest).toBe(Math.max(...[...built.values()].map((file) => file.widest)));
  });

  test("show a file that is not built yet by its opening row alone", () => {
    const some = listOf(files, build(files.slice(0, 1), 60, 1), heightOf).rows;
    expect(some.map((row) => row.kind).slice(9)).toEqual(["line", "file", "file"]);
  });

  test("are built again for a file when what is said about it changes, or the read it is of", () => {
    const stale = (some: readonly ReviewFile[], columns: number, round: number) =>
      staleFiles(some, built, columns, round).map((file) => file.file.path);
    expect(stale(files, 60, 1)).toEqual([]);
    expect(stale(files, 60, 2)).toEqual(["a.ts", "b.ts", "gone.ts"]);
    expect(stale([...files, entry("new.ts")], 60, 1)).toEqual(["new.ts"]);
    const said = { ...entry("b.ts"), comments: [comment({ path: "b.ts", line: 2 })] };
    expect(stale([entry("a.ts"), said], 60, 1)).toEqual(["b.ts"]);
    // Only a file with a card is cut to the width.
    expect(stale(files, 90, 1)).toEqual([]);
    const withCard = build([said], 60, 1);
    expect(staleFiles([said], withCard, 60, 1)).toEqual([]);
    expect(staleFiles([said], withCard, 90, 1)).toEqual([said]);
  });

  test("ask the list for the row that brings a file's head to the top", () => {
    // Ten rows of 20: a screen of 60 shows three of them.
    const heights = Array.from({ length: 10 }, () => 20);
    const tops = heights.map((_height, index) => index * 20);
    const row = (head: number, scrolled: number) => rowToReveal(tops, heights, head, scrolled, 60);
    // A head over the screen comes to the top by itself.
    expect(row(2, 100)).toBe(2);
    expect(row(2, 40)).toBe(2);
    // A head on screen or under it: the last row of the screen that starts at the head.
    expect(row(2, 0)).toBe(4);
    expect(row(5, 0)).toBe(7);
    // Near the end there are fewer rows than a screen.
    expect(row(8, 0)).toBe(9);
    expect(row(9, 0)).toBe(9);
  });

  test("ask the list for the row that shows a line whole, under the head that stays at the top", () => {
    // Ten rows of 20, a screen of 100 and a head of 40 over its top: the rows from 40 to 100 show whole.
    const heights = Array.from({ length: 10 }, () => 20);
    const tops = heights.map((_height, index) => index * 20);
    const row = (line: number, scrolled: number) => rowToShow(tops, heights, line, scrolled, 100, 40);
    // On screen and not under the head: nothing to ask for.
    expect(row(2, 0)).toBeNull();
    expect(row(4, 0)).toBeNull();
    // Under the screen: the row itself, which comes to the bottom edge.
    expect(row(5, 0)).toBe(5);
    // Over the screen or under the head: the row two rows over it, so that the head covers those.
    expect(row(5, 80)).toBe(3);
    expect(row(3, 100)).toBe(1);
    expect(row(1, 100)).toBe(0);
    expect(row(0, 100)).toBe(0);
  });

  test("say which row is the first at or under a point", () => {
    const tops = [0, 40, 60, 80];
    expect(rowUnder(tops, 0)).toBe(0);
    expect(rowUnder(tops, 41)).toBe(2);
    expect(rowUnder(tops, 500)).toBe(3);
    expect(rowUnder([], 10)).toBe(0);
  });

  test("say which file is on show for how far the list is scrolled", () => {
    const { tops, starts } = listed;
    expect(tops.slice(0, 3)).toEqual([0, 40, 60]);
    expect(starts).toEqual([
      { path: "a.ts", top: 0 },
      { path: "b.ts", top: 40 + 9 * 20 },
      { path: "gone.ts", top: 2 * (40 + 9 * 20) },
    ]);
    expect(fileAt(starts, 0)).toBe("a.ts");
    expect(fileAt(starts, 219)).toBe("a.ts");
    expect(fileAt(starts, 220)).toBe("b.ts");
    expect(fileAt(starts, 100_000)).toBe("gone.ts");
    expect(fileAt(starts.slice(1), 0)).toBe("b.ts");
    expect(fileAt([], 0)).toBeNull();
  });
});
