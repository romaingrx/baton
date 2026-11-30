import { describe, expect, test } from "bun:test";
import installed from "../../../layouts/projects.json";
import shipped from "../../../mods/projects/layout.json";
import { findNode, withThread, type LayoutNode } from "../../../src/projects/model/layout-tree";

describe("withThread", () => {
  const base: LayoutNode = {
    id: "root",
    type: "row",
    children: [
      { id: "main", type: "block" },
      {
        id: "panel-body",
        type: "stack",
        active: "threads",
        children: [
          { id: "threads", type: "block" },
          { id: "files", type: "block" },
        ],
      },
    ],
  };
  const ids = (tree: LayoutNode) => findNode(tree, "panel-body")?.children?.map((child) => child.id);

  test("adds a header and the thread's terminal to the panel's stack", () => {
    const tree = withThread(base, "box/t7");
    expect(ids(tree)).toEqual(["threads", "files", "thread"]);
    expect(findNode(tree, "thread")?.children?.map((child) => child.id)).toEqual([
      "thread-head",
      "thread-terminal",
      "thread-drawer",
    ]);
    expect(findNode(tree, "thread-terminal")?.content?.terminal).toBe("box/t7");
    expect(findNode(tree, "main")).toEqual({ id: "main", type: "block" });
  });

  test("another thread takes the place of the open one, and null removes it", () => {
    const tree = withThread(withThread(base, "t1"), "t2");
    expect(ids(tree)).toEqual(["threads", "files", "thread"]);
    expect(findNode(tree, "thread-terminal")?.content?.terminal).toBe("t2");
    expect(ids(withThread(tree, null))).toEqual(["threads", "files"]);
  });

  test("leaves the base untouched", () => {
    withThread(base, "t1");
    expect(ids(base)).toEqual(["threads", "files"]);
  });
});

/** How deep an argument of an app command may nest when a mod sends it: Herdr refuses more. */
const HOST_NESTING_LIMIT = 16;

/** How many objects and arrays lie on the deepest path of a value. */
function nesting(value: unknown): number {
  if (typeof value !== "object" || value === null) return 0;
  return 1 + Math.max(0, ...Object.values(value).map(nesting));
}

describe("the shipped layout", () => {
  test("stays within what Herdr accepts as an argument, with a thread open", () => {
    expect(nesting({ a: [{ b: 1 }] })).toBe(3);
    const sent = { layout: withThread(shipped as LayoutNode, "box/t7") };
    expect(nesting(sent)).toBeLessThanOrEqual(HOST_NESTING_LIMIT);
  });

  test("is the layout a new install starts from", () => {
    expect(installed).toEqual(shipped);
  });

  test("has the blocks the mod drives", () => {
    for (const id of ["sidebar", "work-head", "main", "panel", "panel-body", "threads"]) {
      expect(findNode(shipped as LayoutNode, id)?.id).toBe(id);
    }
  });
});
