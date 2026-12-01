import { describe, expect, test } from "bun:test";
import type { ReviewFile } from "@baton/review/model/rows";
import { fileTree, filterFiles, filterMiss, inTreeOrder } from "@baton/review/model/tree";
import { MODIFIED, only } from "../../fixtures/review";

describe("the tree of a review's files", () => {
  const entry = (path: string): ReviewFile => ({
    file: { ...only(MODIFIED), path },
    comments: [],
    discussions: [],
    gone: false,
  });
  const files = [
    "README.md",
    "config/app/mods/a.ts",
    "config/app/mods/src/b.ts",
    "config/app/x.ts",
    "docs/guide/one.md",
  ].map(entry);
  const shape = (folded: string[] = []) =>
    fileTree(files, new Set(folded)).map(
      (row) => `${"  ".repeat(row.depth)}${row.name}${row.kind === "folder" ? "/" : ""}`,
    );

  test("has the folders of a folder first, then its files; a folder with one folder in it takes one row", () => {
    expect(shape()).toEqual([
      "config/app/",
      "  mods/",
      "    src/",
      "      b.ts",
      "    a.ts",
      "  x.ts",
      "docs/guide/",
      "  one.md",
      "README.md",
    ]);
  });

  test("keeps the files whose path has what is typed in the filter", () => {
    const paths = (typed: string) => filterFiles(files, typed).map((file) => file.file.path);
    expect(paths("MODS")).toEqual(["config/app/mods/a.ts", "config/app/mods/src/b.ts"]);
    expect(paths("  ")).toHaveLength(files.length);
    expect(paths("nope")).toEqual([]);
  });

  test("says so when the filter leaves no file, and nothing when the review has no file at all", () => {
    expect(filterMiss(files, " nope ")).toBe('No file has "nope" in its path.');
    expect(filterMiss(files, "MODS")).toBeNull();
    expect(filterMiss(files, "")).toBeNull();
    // A review without a file says why where the diff would be.
    expect(filterMiss([], "")).toBeNull();
    expect(filterMiss([], "nope")).toBeNull();
  });

  test("shows nothing under a folded folder", () => {
    expect(shape(["config/app/mods"])).toEqual([
      "config/app/",
      "  mods/",
      "  x.ts",
      "docs/guide/",
      "  one.md",
      "README.md",
    ]);
    expect(shape(["config/app", "docs/guide"])).toEqual(["config/app/", "docs/guide/", "README.md"]);
    expect(fileTree(files, new Set(["config/app"])).find((row) => row.kind === "folder")).toMatchObject({
      path: "config/app",
      open: false,
    });
  });

  test("gives the files in the order it lists them, whatever is folded", () => {
    expect(inTreeOrder(files).map((file) => file.file.path)).toEqual([
      "config/app/mods/src/b.ts",
      "config/app/mods/a.ts",
      "config/app/x.ts",
      "docs/guide/one.md",
      "README.md",
    ]);
    expect(inTreeOrder([])).toEqual([]);
    expect(fileTree([], new Set())).toEqual([]);
  });
});
