import { describe, expect, test } from "bun:test";
import {
  awaitsResumed,
  keyboardLeft,
  parseViews,
  rememberedThread,
  withView,
  type PanelView,
} from "@baton/projects/model/views";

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

describe("the panel at the end of a resume", () => {
  const resumed = { key: "t7", project: "web" };
  const list: PanelView = { active: "threads", thread: null, known: false, project: "web" };
  const view: PanelView = { active: "thread", thread: "t7", known: true, project: "web" };

  test("takes the thread's new terminal while it shows the list of the thread's project", () => {
    expect(awaitsResumed(list, resumed)).toBe(true);
    // The list keeps the terminal of the thread it showed last.
    expect(awaitsResumed({ ...list, thread: "t2", known: true }, resumed)).toBe(true);
  });

  test("keeps the list of another project, and of none", () => {
    expect(awaitsResumed({ ...list, project: "billing" }, resumed)).toBe(false);
    expect(awaitsResumed({ ...list, project: null }, resumed)).toBe(false);
  });

  test("takes it while it shows the thread that ended, whatever has the keyboard", () => {
    expect(awaitsResumed(view, resumed)).toBe(true);
    // The keyboard was in the terminal that ended: no project is on show then.
    expect(awaitsResumed({ ...view, known: false, project: null }, resumed)).toBe(true);
  });

  test("takes it while it shows a thread that is gone, as the one that ended is once it is removed", () => {
    expect(awaitsResumed({ ...view, thread: null, known: false }, resumed)).toBe(true);
    expect(awaitsResumed({ ...view, thread: "t9", known: false, project: null }, resumed)).toBe(true);
  });

  test("the keyboard follows the thread while it is still in the terminal that ended, or in none", () => {
    expect(keyboardLeft("t7", "t7")).toBe(true);
    expect(keyboardLeft(null, "t7")).toBe(true);
    // The person took it to the orchestrator meanwhile.
    expect(keyboardLeft("t1", "t7")).toBe(false);
  });

  test("keeps another thread that the person opened meanwhile, and Files or Changes", () => {
    expect(awaitsResumed({ ...view, thread: "t2" }, resumed)).toBe(false);
    expect(awaitsResumed({ ...list, active: "files" }, resumed)).toBe(false);
    expect(awaitsResumed({ ...list, active: null }, resumed)).toBe(false);
  });
});
