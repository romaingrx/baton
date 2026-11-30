import { describe, expect, test } from "bun:test";
import {
  cursorFrom,
  cursorInFile,
  headPlace,
  moved,
  pickedEnds,
  pickedKeys,
  stretched,
  type Cursor,
} from "@baton/review/model/cursor";
import { buildFile, listOf } from "@baton/review/model/layout";
import type { ReviewFile, Row } from "@baton/review/model/rows";
import { MODIFIED, only } from "../../fixtures/review";

describe("the keyboard in the diff", () => {
  const entry = (path: string): ReviewFile => ({
    file: { ...only(MODIFIED), path },
    comments: [],
    discussions: [],
    gone: false,
  });
  // Two files, one after the other: each has a head, rows that are no line, and lines.
  const files = [entry("a.ts"), entry("b.ts")];
  const built = new Map(files.map((file) => [file.file.path, buildFile(file, 80, 1)]));
  const { rows }: { rows: readonly Row[] } = listOf(files, built, () => 20);
  const kinds = rows.map((row) => row.kind);
  const lines = rows.flatMap((row, place) => (row.kind === "line" ? [place] : []));
  const at = (place: number | undefined): string => rows[place ?? -1]?.key ?? "none";
  const on = (place: number | undefined): Cursor => ({ pivot: at(place), head: at(place) });
  const secondFile = kinds.lastIndexOf("file");
  const lastOfFirst = lines.filter((place) => place < secondFile).at(-1);
  const firstOfSecond = lines.find((place) => place > secondFile);

  test("starts on the first line at or under the first row on screen", () => {
    expect(kinds[0]).toBe("file");
    expect(moved(rows, null, 1, 0)).toEqual(on(lines[0]));
    expect(moved(rows, null, -1, secondFile)).toEqual(on(firstOfSecond));
    expect(cursorFrom(rows, rows.length)).toBeNull();
  });

  test("moves one line, over the rows that are no line and from one file to the next", () => {
    expect(moved(rows, on(lines[0]), 1, 0)).toEqual(on(lines[1]));
    expect(moved(rows, on(lines[1]), -1, 0)).toEqual(on(lines[0]));
    expect(moved(rows, on(lastOfFirst), 1, 0)).toEqual(on(firstOfSecond));
  });

  test("stays at an end of the list, as one line", () => {
    const last = lines.at(-1);
    expect(moved(rows, on(lines[0]), -1, 0)).toEqual(on(lines[0]));
    expect(moved(rows, { pivot: at(lines.at(-2)), head: at(last) }, 1, 0)).toEqual(on(last));
  });

  test("starts again from the screen when its line is gone", () => {
    expect(moved(rows, { pivot: "gone", head: "gone" }, 1, secondFile)).toEqual(on(firstOfSecond));
  });

  test("takes more lines from its pivot, and gives them back", () => {
    const two = stretched(rows, on(lines[0]), 1);
    expect(two).toEqual({ pivot: at(lines[0]), head: at(lines[1]) });
    expect(pickedKeys(rows, two)).toEqual([at(lines[0]), at(lines[1])]);
    expect(stretched(rows, two, -1)).toEqual(on(lines[0]));
  });

  test("takes no line of another file", () => {
    expect(stretched(rows, on(lastOfFirst), 1)).toEqual(on(lastOfFirst));
    expect(stretched(rows, on(firstOfSecond), -1)).toEqual(on(firstOfSecond));
  });

  test("picks the lines from its pivot to its head, in the order of the list, without the rows between that are no line", () => {
    const up: Cursor = { pivot: at(lines[3]), head: at(lines[1]) };
    expect(pickedKeys(rows, up)).toEqual([at(lines[1]), at(lines[2]), at(lines[3])]);
    expect(pickedKeys(rows, null)).toEqual([]);
    expect(pickedKeys(rows, { pivot: "gone", head: at(lines[0]) })).toEqual([]);
  });

  test("goes to the first line of a file, and to none in a file that shows no line", () => {
    expect(cursorInFile(rows, 0)).toEqual(on(lines[0]));
    expect(cursorInFile(rows, secondFile)).toEqual(on(firstOfSecond));
    // A file with its head alone, as one that is binary or not built yet: the next file's lines are not its own.
    const bare: Row[] = [...rows.slice(0, 1), ...rows.slice(secondFile)];
    expect(cursorInFile(bare, 0)).toBeNull();
    expect(cursorInFile(rows.slice(0, 1), 0)).toBeNull();
  });

  test("keeps taking lines when its pivot is gone, from where its head was", () => {
    const lost: Cursor = { pivot: "gone", head: at(lines[1]) };
    const two = stretched(rows, lost, 1);
    expect(two).toEqual({ pivot: at(lines[1]), head: at(lines[2]) });
    expect(pickedKeys(rows, two)).toEqual([at(lines[1]), at(lines[2])]);
  });

  test("gives the line picked first and the line it is on, or nothing when one of them is gone", () => {
    const ends = pickedEnds(rows, { pivot: at(lines[2]), head: at(lines[0]) });
    expect([ends?.pivot.key, ends?.head.key]).toEqual([at(lines[2]), at(lines[0])]);
    expect(pickedEnds(rows, null)).toBeNull();
    expect(pickedEnds(rows, { pivot: "gone", head: at(lines[0]) })).toBeNull();
    // A row that is no line, such as a file's head, is no end of a comment.
    expect(pickedEnds(rows, on(0))).toBeNull();
  });

  test("says where its head is in the list", () => {
    expect(headPlace(rows, on(lines[2]))).toBe(lines[2] ?? null);
    expect(headPlace(rows, null)).toBeNull();
  });
});
