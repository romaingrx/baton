import { describe, expect, test } from "bun:test";
import { holdsRepository } from "../../../src/kit/github";
import { parseRequest } from "../../../src/review/request";
import { baseRefs, parseBranchDiff, parseDiff, rangeLabel, reviewRange } from "../../../src/review/model/diff";
import { MODIFIED, ADDED, DELETED, RENAMED, BINARY, LAYER, only } from "../../fixtures/review";

describe("a branch's diff", () => {
  test("is read file by file, with each line's number on both sides", () => {
    const file = only(MODIFIED);
    expect(file).toMatchObject({
      path: "src/app.ts",
      from: null,
      change: "modified",
      binary: false,
      added: 3,
      removed: 2,
    });
    expect(file.hunks.map((hunk) => hunk.now)).toEqual([
      { start: 1, size: 5 },
      { start: 21, size: 1 },
    ]);
    expect(file.hunks[0]?.lines).toEqual([
      { sign: " ", old: 1, now: 1, text: "const a = 1;" },
      { sign: "-", old: 2, now: null, text: "const b = 2;" },
      { sign: "+", old: null, now: 2, text: "const b = 3;" },
      { sign: "+", old: null, now: 3, text: "const c = 4;" },
      { sign: " ", old: 3, now: 4, text: "return a;" },
      { sign: " ", old: 4, now: 5, text: "}" },
    ]);
    expect(file.hunks[1]?.lines).toEqual([
      { sign: "-", old: 20, now: null, text: "old" },
      { sign: "+", old: null, now: 21, text: "new" },
    ]);
  });

  test("knows a new file, a deleted one, a moved one and a binary one", () => {
    expect(only(ADDED)).toMatchObject({ path: "notes/to do.md", change: "added", added: 2, removed: 0 });
    expect(only(DELETED)).toMatchObject({ path: "gone.ts", change: "deleted", added: 0, removed: 1 });
    expect(only(RENAMED)).toMatchObject({ path: "new name.ts", from: "old name.ts", change: "renamed", hunks: [] });
    expect(only(BINARY)).toMatchObject({ path: "logo.png", binary: true, hunks: [] });
  });

  test("keeps a file apart whose path git quotes", () => {
    const quoted = `diff --git "a/odd\\"name.ts" "b/odd\\"name.ts"\n--- "a/odd\\"name.ts"\n+++ "b/odd\\"name.ts"\n@@ -1 +1 @@\n-a\n+b\n`;
    const files = parseDiff(MODIFIED + quoted);
    expect(files.map((file) => [file.path, file.added])).toEqual([
      ["src/app.ts", 3],
      ['odd\\"name.ts', 1],
    ]);
  });

  test("takes a line that looks like a header as a line of its hunk", () => {
    expect(only(ADDED).hunks[0]?.lines.map((line) => line.text)).toEqual(["--- a/not a header", "second"]);
  });

  test("reads every file of one output, and the base before them", () => {
    const diff = parseBranchDiff(`origin/main\n${MODIFIED}${ADDED}${DELETED}${RENAMED}${BINARY}`);
    expect(diff.base).toBe("origin/main");
    expect(diff.files.map((file) => file.path)).toEqual([
      "src/app.ts",
      "notes/to do.md",
      "gone.ts",
      "new name.ts",
      "logo.png",
    ]);
    expect(parseBranchDiff("origin/main\n")).toEqual({ base: "origin/main", files: [] });
  });

  test("is against the pull request's base first, then the main branch", () => {
    expect(baseRefs("feat/base")).toEqual([
      "origin/feat/base",
      "feat/base",
      "origin/HEAD",
      "origin/main",
      "origin/master",
      "main",
      "master",
    ]);
    expect(baseRefs("main")).toEqual(["origin/main", "main", "origin/HEAD", "origin/master", "master"]);
    expect(baseRefs(null)[0]).toBe("origin/HEAD");
  });

  test("is read from the folder for the layer that is checked out, and from its branch for a lower one", () => {
    expect(reviewRange(null, "top")).toEqual({ bases: baseRefs(null), tip: null });
    expect(reviewRange({ ...LAYER, head: "top", base: "low" }, "top")).toEqual({ bases: baseRefs("low"), tip: null });
    expect(reviewRange(LAYER, "top")).toEqual({ bases: baseRefs("main"), tip: "low" });
  });

  test("is read with git only in a folder that holds the pull request's repository", () => {
    const place = { host: "github.com", owner: "o", name: "r", number: 1 };
    const remotes = (url: string) => `origin\t${url} (fetch)\norigin\t${url} (push)\n`;
    expect(holdsRepository(remotes("git@github.com:o/r.git"), place)).toBe(true);
    expect(holdsRepository(remotes("https://github.com/O/R"), place)).toBe(true);
    expect(holdsRepository(remotes("ssh://git@github.com/o/r.git"), place)).toBe(true);
    expect(holdsRepository(remotes("https://user:token@github.com/o/r.git"), place)).toBe(true);
    expect(holdsRepository(remotes("git@github.com:o/dotfiles.git"), place)).toBe(false);
    expect(holdsRepository(remotes("git@gitlab.com:o/r.git"), place)).toBe(false);
    expect(holdsRepository("", place)).toBe(false);
  });

  test("is opened with what it needs, and nothing else", () => {
    const request = {
      title: "Fix it",
      place: { folder: "/work", machine: "box" },
      branch: "low",
      layers: [LAYER, { ...LAYER, url: "not a pull request" }, "oops"],
      opens: 136,
      sendTo: { terminal: "box/t1", command: ["/kit/tell.sh", "box/t1"] },
    };
    expect(parseRequest(request)).toEqual({ ...request, layers: [LAYER] });
    expect(parseRequest({ ...request, place: { folder: "work" } })).toBeNull();
    expect(parseRequest({ ...request, sendTo: { terminal: "t1", command: [] } })?.sendTo).toEqual({
      terminal: "t1",
      command: null,
    });
    expect(parseRequest({ ...request, branch: "" })).toBeNull();
    expect(parseRequest(null)).toBeNull();
  });

  test("names what it compares once the branch is known and the diff is read", () => {
    expect(rangeLabel(null, "top", "origin/main")).toBe("top → origin/main");
    expect(rangeLabel(LAYER, "top", "origin/main")).toBe("low → origin/main");
    expect(rangeLabel({ ...LAYER, head: "top" }, "top", "main")).toBe("top → main");
    expect(rangeLabel(LAYER, "top", undefined)).toBeNull();
  });
});
