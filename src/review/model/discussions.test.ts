import { describe, expect, test } from "bun:test";
import { aboutOf, discussionsAt, parseDiscussions, type Discussion } from "./discussions";
import { ABOUT, discussion } from "../../test/review-fixtures";

describe("the discussions of a pull request on GitHub", () => {
  const thread = (fields: Record<string, unknown>) => ({
    id: "D1",
    isResolved: false,
    isOutdated: false,
    path: "src/app.ts",
    line: 3,
    originalLine: 2,
    diffSide: "RIGHT",
    comments: {
      nodes: [{ author: { login: "ana" }, body: "Rename this.\nIt reads badly.", url: "https://example.test/r1" }],
    },
    ...fields,
  });
  const answer = (nodes: unknown[]) => ({ data: { repository: { pullRequest: { reviewThreads: { nodes } } } } });

  test("are read from GitHub's answer: the open ones that have a line and a comment", () => {
    const removed = { author: null, body: "Why?", url: "https://example.test/r2" };
    const read = parseDiscussions(
      answer([
        thread({}),
        thread({ isResolved: true }),
        thread({
          id: "D2",
          line: null,
          isOutdated: true,
          diffSide: "LEFT",
          comments: { nodes: [removed, { body: "" }] },
        }),
        thread({ line: null, originalLine: null }),
        thread({ id: null }),
        thread({ comments: { nodes: [] } }),
        "oops",
      ]),
    );
    expect(read).toEqual([
      {
        id: "D1",
        path: "src/app.ts",
        side: "new",
        line: 3,
        start: null,
        outdated: false,
        remarks: [{ author: "ana", body: "Rename this.\nIt reads badly.", url: "https://example.test/r1" }],
      },
      {
        id: "D2",
        path: "src/app.ts",
        side: "old",
        line: 2,
        start: null,
        outdated: true,
        remarks: [{ ...removed, author: "ghost" }],
      },
    ]);
    expect(parseDiscussions({ errors: [] })).toEqual([]);
    expect(parseDiscussions(null)).toEqual([]);
  });

  test("know the first line of a discussion on several lines, and its side", () => {
    const starts = (fields: Record<string, unknown>) => parseDiscussions(answer([thread(fields)]))[0]?.start;
    expect(starts({ startLine: 1 })).toEqual({ side: "new", line: 1 });
    expect(starts({ startLine: 1, startDiffSide: "LEFT" })).toEqual({ side: "old", line: 1 });
    expect(starts({ startLine: null, originalStartLine: 2, diffSide: "LEFT" })).toEqual({ side: "old", line: 2 });
    expect(starts({ startLine: null, originalStartLine: null })).toBeNull();
  });

  test("are found by their line, and name what an answer is about", () => {
    const talks = [discussion({ path: "a.ts", line: 3 }), discussion({ path: "a.ts", line: 3, side: "old" })];
    expect(discussionsAt(talks, { path: "a.ts", side: "new", line: 3 })).toEqual([talks[0] as Discussion]);
    expect(discussionsAt(talks, { path: "a.ts", side: "new", line: 4 })).toEqual([]);
    const long = discussion({
      path: "a.ts",
      line: 1,
      remarks: [{ author: "ana", body: `${"x".repeat(200)}\nmore`, url: "u" }],
    });
    expect(aboutOf(talks[0] as Discussion)).toEqual(ABOUT);
    expect(aboutOf(long)?.quote).toBe(`${"x".repeat(160)}…`);
    expect(aboutOf(discussion({ path: "a.ts", line: 1, remarks: [] }))).toBeNull();
  });
});
