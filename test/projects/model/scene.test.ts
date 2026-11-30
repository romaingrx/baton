import { describe, expect, test } from "bun:test";
import { buildScene, usualFolder } from "../../../src/projects/model/scene";
import { terminal, tab, pane, space, snapshot } from "../../fixtures/projects";

describe("scene", () => {
  const blocked = terminal({ address: "t1", project: "p", status: "blocked" });
  const working = terminal({ address: "t2", project: "p", status: "working" });

  test("shows the focused terminal's project, else none", () => {
    expect(buildScene(snapshot({ terminals: [blocked, working], focused: "t2" }), []).shown?.name).toBe("p");
    expect(buildScene(snapshot({ terminals: [blocked] }), []).shown).toBeNull();
  });

  test("offers the folder a machine's first space works in", () => {
    const home = space({ id: "s1", machine: "box", folder: "/made/here" }, [tab({ id: "a" })]);
    const live = snapshot({ spaces: [home], panes: [pane({ pane: "p1", tab: "a", cwd: "/live/here" })] });
    expect(usualFolder(live, "box")).toBe("/live/here");
    expect(usualFolder(snapshot({ spaces: [home] }), "box")).toBe("/made/here");
    expect(usualFolder(snapshot({ spaces: [home] }), null)).toBeNull();
  });
});
