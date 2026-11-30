import { describe, expect, test } from "bun:test";
import { parseViews, rememberedThread, withView } from "../../../src/projects/model/views";

describe("what each project has open", () => {
  test("a project remembers its thread while that thread is still its own", () => {
    const views = withView(withView({}, "a", "t1"), "b", null);
    expect(rememberedThread(views, "a", ["t1", "t2"])).toBe("t1");
    expect(rememberedThread(views, "a", ["t2"])).toBeNull();
    expect(rememberedThread(views, "b", ["t1"])).toBeNull();
    expect(rememberedThread(views, "c", ["t1"])).toBeNull();
  });

  test("stored views are read back, anything else is dropped", () => {
    expect(parseViews({ a: "t1", b: null, c: 3 })).toEqual({ a: "t1", b: null });
    expect(parseViews(["t1"])).toEqual({});
    expect(parseViews(null)).toEqual({});
  });
});
