import { describe, expect, test } from "bun:test";
import type { Card } from "../../../src/review/model/rows";
import { cardWidth, commentColumns, diffWidth, gutter, rowHeight, type Type } from "../../../src/review/view/metrics";

const TYPE: Type = { family: "JetBrains Mono", size: 10, weight: 500, ligatures: false, row: 13, char: 6.4 };

const CARD: Card = {
  kind: "card",
  key: "c",
  anchor: { path: "a.ts", side: "new", line: 1 },
  from: "draft",
  lines: [],
  stale: false,
};

describe("the geometry of the diff", () => {
  test("puts the text of a line after the mark, the line number and a gap", () => {
    // 3 for the mark, ceil(5 × 6.4) for the number, ceil(2 × 6.4) for the gap.
    expect(gutter(TYPE)).toBe(3 + 32 + 13);
  });

  test("cuts comments to what is left of the width after the gutter, the card's room and the diff's end", () => {
    expect(commentColumns(900, TYPE)).toBe(Math.floor((900 - 48 - 20 - 16) / 6.4));
    expect(commentColumns(100, TYPE)).toBe(24);
  });

  test("makes a card wide enough for its columns, and the diff for its longest line", () => {
    expect(cardWidth(10, TYPE)).toBe(64 + 20);
    expect(diffWidth(10, TYPE)).toBe(64 + 48 + 16);
  });

  test("gives each kind of row its height", () => {
    expect(rowHeight({ kind: "note", key: "n", text: "" }, TYPE)).toBe(13);
    expect(rowHeight({ kind: "hunk", key: "h", text: "" }, TYPE)).toBe(13);
    expect(rowHeight({ ...CARD, lines: [{ text: "a", head: true }] }, TYPE)).toBe(13 + 2 * (4 + 6));
    expect(rowHeight({ ...CARD, lines: [] }, TYPE)).toBe(20);
  });
});
