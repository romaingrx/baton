import { describe, expect, test } from "bun:test";
import { parseTerminal } from "../../../src/projects/model/terminal";

describe("parseTerminal", () => {
  test("reads the labels and the report of a live terminal", () => {
    const parsed = parseTerminal({
      address: "box/t7",
      state: "live",
      status: "working",
      status_ms: 42,
      turn: 3,
      labels: {
        project: "billing",
        role: "thread",
        task: "fix-tax",
        title: "Fix the tax rule",
        state: "needs-you",
        "report-turn": "3",
        kit: "7",
      },
      report: { msg: "Running tests" },
      program: { agent: true },
    });
    expect(parsed).toMatchObject({
      kit: "7",
      address: "box/t7",
      machine: "box",
      status: "working",
      activity: "Running tests",
      since: 42,
      agent: true,
      project: "billing",
      role: "thread",
      heading: "Fix the tax rule",
      reported: "needs-you",
      resolved: false,
    });
  });

  test("a report from an earlier turn is behind the thread", () => {
    const labels = { state: "needs-you", "report-turn": "3" };
    expect(parseTerminal({ address: "t1", state: "live", turn: 3, labels })?.reported).toBe("needs-you");
    expect(parseTerminal({ address: "t1", state: "live", turn: 4, labels })?.reported).toBeNull();
    expect(
      parseTerminal({ address: "t1", state: "live", turn: 3, labels: { state: "needs-you" } })?.reported,
    ).toBeNull();
  });

  test("a thread is known by its title label", () => {
    const parsed = parseTerminal({ address: "t1", state: "live", labels: { title: "Fix tax", resolved: "true" } });
    expect(parsed).toMatchObject({ heading: "Fix tax", resolved: true });
  });

  test("skips a terminal that ended or has no address", () => {
    expect(parseTerminal({ address: "t1", state: "finished" })).toBeNull();
    expect(parseTerminal({ state: "live" })).toBeNull();
  });

  test("survives missing and malformed fields", () => {
    const parsed = parseTerminal({ address: "t1", state: "live", labels: "oops", report: null });
    expect(parsed).toMatchObject({ machine: null, project: null, activity: null, agent: false, reported: null });
  });
});
