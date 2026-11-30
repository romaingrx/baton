import { describe, expect, test } from "bun:test";
import {
  NO_DRAFT,
  parseDrafts,
  reviewMessage,
  withComment,
  type About,
  type Anchor,
  type Span,
} from "../../../src/review/model/draft";
import {
  fileRows,
  lineKey,
  MAX_LINES,
  MAX_REMARK_LINES,
  unchangedBefore,
  quoteOf,
  reviewFiles,
  spanBetween,
  spanRows,
  untab,
  widest,
  wrap,
  type Row,
} from "../../../src/review/model/rows";
import { MODIFIED, RENAMED, BINARY, only, ABOUT, comment, discussion } from "../../fixtures/review";

function texts(rows: readonly Row[]): string[] {
  return rows.map((row) =>
    row.kind === "card"
      ? `> ${row.lines.map((line) => line.text).join(" / ")}`
      : row.kind === "file"
        ? row.entry.file.path
        : row.text,
  );
}

describe("the rows of a file", () => {
  const file = only(MODIFIED);

  test("are its hunks and lines, with a comment under its line", () => {
    const on = comment({ path: "src/app.ts", line: 2, body: "Why 3?" });
    const [entry] = reviewFiles([file], [on], []);
    if (!entry) throw new Error("expected a file");
    const rows = fileRows(entry, 40);
    expect(texts(rows)).toEqual([
      "const a = 1;",
      "const b = 2;",
      "const b = 3;",
      "> Why 3?",
      "const c = 4;",
      "return a;",
      "}",
      "15 unchanged lines",
      "old",
      "new",
    ]);
    const commented = rows.filter((row) => row.kind === "line" && row.commented).map((row) => row.key);
    expect(commented).toEqual([lineKey(on)]);
    expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
    expect(widest(rows)).toBe("const a = 1;".length);
  });

  test("start with the cards whose line is not in the diff", () => {
    const [entry] = reviewFiles([file], [comment({ path: "src/app.ts", line: 99, body: "Old." })], []);
    if (!entry) throw new Error("expected a file");
    const [first] = fileRows(entry, 60);
    expect(first).toMatchObject({ kind: "card", from: "draft", stale: true });
    expect(texts([first as Row])).toEqual(["> Line 99, which is not in the diff: / Old."]);
  });

  test("say over an answer that it is a reply on GitHub too", () => {
    const card = (post: About["post"]) => {
      const answer = comment({ path: "src/app.ts", line: 3, body: "Good point.", about: { ...ABOUT, post } });
      const [entry] = reviewFiles([file], [answer], []);
      if (!entry) throw new Error("expected a file");
      return texts(fileRows(entry, 60).filter((row) => row.kind === "card"));
    };
    expect(card("none")).toEqual(["> Good point."]);
    expect(card("due")).toEqual(["> A reply on GitHub too, when you send the review: / Good point."]);
    expect(card("done")).toEqual(["> Posted on GitHub: / Good point."]);
  });

  test("mark each line of a discussion on several lines, and say its lines on its card", () => {
    const talk = discussion({ path: "src/app.ts", line: 4, start: { side: "old", line: 2 } });
    const [entry] = reviewFiles([file], [comment({ path: "src/app.ts", line: 1 })], [talk]);
    if (!entry) throw new Error("expected a file");
    const rows = fileRows(entry, 60);
    const marks = rows.flatMap((row) => (row.kind === "line" ? [`${row.text} ${row.commented} ${row.discussed}`] : []));
    expect(marks.slice(0, 6)).toEqual([
      "const a = 1; true false",
      "const b = 2; false true",
      "const b = 3; false true",
      "const c = 4; false true",
      "return a; false true",
      "} false false",
    ]);
    const card = rows.find((row) => row.kind === "card" && row.from === "github");
    expect(texts(card ? [card] : [])).toEqual(["> On lines 2-4: / @ana on GitHub / Rename this."]);
  });

  test("show a discussion on GitHub under its line, before the person's answer", () => {
    const remarks = [
      { author: "ana", body: "Rename this.", url: "https://example.test/pull/7#r1" },
      {
        author: "bo",
        body: Array.from({ length: MAX_REMARK_LINES + 3 }, (_, index) => `line ${index}`).join("\n"),
        url: "u",
      },
    ];
    const talk = discussion({ path: "src/app.ts", line: 3, remarks });
    const answer = comment({ path: "src/app.ts", line: 3, body: "Address this comment." });
    const [entry] = reviewFiles([file], [answer], [talk, discussion({ path: "src/app.ts", line: 3 })]);
    if (!entry) throw new Error("expected a file");
    const rows = fileRows(entry, 60);
    const at = rows.findIndex((row) => row.key === lineKey(talk));
    const under = rows.slice(at + 1, at + 4);
    expect(under.map((row) => (row.kind === "card" ? row.from : row.kind))).toEqual(["github", "github", "draft"]);
    const [first] = under;
    if (first?.kind !== "card") throw new Error("expected a card");
    expect(first.lines.filter((line) => line.head).map((line) => line.text)).toEqual([
      "@ana on GitHub",
      "@bo on GitHub",
    ]);
    expect(first.lines).toHaveLength(2 + 1 + MAX_REMARK_LINES + 1);
    expect(first.lines.at(-1)?.text).toBe("…");
    expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
  });

  test("keep a file that only has comments or discussions left, after the files of the diff", () => {
    const files = reviewFiles(
      [file],
      [comment({ path: "gone.ts", line: 4 })],
      [discussion({ path: "old.ts", line: 8 })],
    );
    expect(
      files.map((entry) => [entry.file.path, entry.gone, entry.comments.length, entry.discussions.length]),
    ).toEqual([
      ["src/app.ts", false, 0, 0],
      ["gone.ts", true, 1, 0],
      ["old.ts", true, 0, 1],
    ]);
    const [, gone, old] = files;
    if (!gone || !old) throw new Error("expected three files");
    expect(texts(fileRows(gone, 60))).toEqual([
      "> Line 4, which is not in the diff: / Fix this.",
      "This file is no longer in the diff.",
    ]);
    expect(texts(fileRows(old, 60))[0]).toBe("> Line 8, which is not in the diff: / @ana on GitHub / Rename this.");
  });

  test("say how many lines the branch did not change lie over a hunk", () => {
    const hunk = (start: number, size: number) => ({ now: { start, size }, lines: [] });
    expect(unchangedBefore(file.hunks)).toEqual([0, 15]);
    expect(unchangedBefore([hunk(8, 4), hunk(21, 1), hunk(41, 0)])).toEqual([7, 9, 20]);
    expect(unchangedBefore([hunk(1, 3)])).toEqual([0]);
    expect(unchangedBefore([])).toEqual([]);
  });

  test("say why a file has no line to show", () => {
    const rowsOf = (text: string) =>
      texts(fileRows({ file: only(text), comments: [], discussions: [], gone: false }, 60));
    expect(rowsOf(BINARY)).toEqual(["A binary file: it has no text to show."]);
    expect(rowsOf(RENAMED)).toEqual(["No line of this file changed."]);
  });

  test("stop after the first lines of a long diff", () => {
    const lines = Array.from({ length: MAX_LINES + 10 }, (_, index) => `+line ${index}`).join("\n");
    const long = only(
      `diff --git a/big.txt b/big.txt\n--- /dev/null\n+++ b/big.txt\n@@ -0,0 +1,${MAX_LINES + 10} @@\n${lines}\n`,
    );
    const rows = fileRows({ file: long, comments: [], discussions: [], gone: false }, 60);
    expect(rows.filter((row) => row.kind === "line")).toHaveLength(MAX_LINES);
    expect(rows.at(-1)).toMatchObject({ kind: "note" });
  });

  test("cut a comment into lines that fit, between words where they can", () => {
    expect(wrap("one two three four", 9)).toEqual(["one two", "three", "four"]);
    expect(wrap("abcdefghij", 4)).toEqual(["abcd", "efgh", "ij"]);
    expect(wrap("first\n\nlast", 20)).toEqual(["first", "", "last"]);
    expect(wrap("short", 0)).toEqual(["s", "h", "o", "r", "t"]);
  });

  test("draw a tab as the spaces to the next tab stop", () => {
    expect(untab("\tx")).toBe("    x");
    expect(untab("ab\tc")).toBe("ab  c");
    expect(untab("abcd\te")).toBe("abcd    e");
    expect(untab("a\t\tb\tc\t")).toBe("a       b   c   ");
    expect(untab("no tab here")).toBe("no tab here");
    expect(untab("")).toBe("");
  });
});

describe("a comment on several lines", () => {
  const file = only(MODIFIED);
  const rows = fileRows({ file, comments: [], discussions: [], gone: false }, 60);
  const at = (side: "old" | "new", line: number): Anchor => ({ path: "src/app.ts", side, line });
  const texts = (span: Span) => spanRows(rows, span).map((row) => row.text);

  test("goes from the line picked first to the other one, whichever the diff lists first", () => {
    const down = spanBetween(rows, at("old", 2), at("new", 4));
    expect(down).toEqual({ path: "src/app.ts", side: "new", line: 4, start: { side: "old", line: 2 } });
    expect(spanBetween(rows, at("new", 4), at("old", 2))).toEqual(down);
    expect(spanBetween(rows, at("new", 3), at("new", 3))).toEqual({ ...at("new", 3), start: null });
    expect(texts(down)).toEqual(["const b = 2;", "const b = 3;", "const c = 4;", "return a;"]);
  });

  test("covers its last line when the diff does not show its first one, and none when it shows neither", () => {
    expect(texts({ ...at("new", 3), start: { side: "new", line: 90 } })).toEqual(["const c = 4;"]);
    expect(texts({ ...at("new", 90), start: { side: "new", line: 2 } })).toEqual([]);
    expect(texts({ ...at("new", 1), start: null })).toEqual(["const a = 1;"]);
  });

  test("marks each of its lines, and shows under the last one", () => {
    const span = spanBetween(rows, at("new", 2), at("new", 4));
    const [entry] = reviewFiles([file], [comment({ ...span, body: "Too long." })], []);
    if (!entry) throw new Error("expected a file");
    const drawn = fileRows(entry, 60);
    expect(drawn.filter((row) => row.kind === "line" && row.commented).map((row) => row.key)).toEqual(
      [at("new", 2), at("new", 3), at("new", 4)].map(lineKey),
    );
    const card = drawn.findIndex((row) => row.kind === "card");
    expect(drawn[card - 1]?.key).toBe(lineKey(at("new", 4)));
  });

  test("is told to the thread with its lines and their text", () => {
    const span = spanBetween(rows, at("new", 2), at("new", 3));
    const code = quoteOf(spanRows(rows, span));
    const draft = withComment(NO_DRAFT, span, { code, body: "One name for both.", about: null });
    expect(parseDrafts(JSON.parse(JSON.stringify({ t1: draft }))).t1).toEqual(draft);
    expect(reviewMessage(draft, ["src/app.ts"], null)).toBe(
      [
        "Review of your branch: 1 comment.",
        "1. src/app.ts:2-3\n   > const b = 3;\n   > const c = 4;\n   One name for both.",
      ].join("\n\n"),
    );
  });

  test("quotes the first lines of a long one", () => {
    const added = Array.from({ length: 14 }, (_, index) => `+line ${index}`).join("\n");
    const long = only(`diff --git a/big.txt b/big.txt\n--- /dev/null\n+++ b/big.txt\n@@ -0,0 +1,14 @@\n${added}\n`);
    const all: Span = { path: "big.txt", side: "new", line: 14, start: { side: "new", line: 1 } };
    const quote = quoteOf(
      spanRows(fileRows({ file: long, comments: [], discussions: [], gone: false }, 60), all),
    ).split("\n");
    expect(quote).toHaveLength(13);
    expect(quote.at(-1)).toBe("…");
  });
});
