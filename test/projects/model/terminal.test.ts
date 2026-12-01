import { describe, expect, test } from "bun:test";
import { parseTerminal, STARTING } from "@baton/projects/model/terminal";

/** The time of every read here, in ms since the epoch. */
const NOW = 1_000_000;

describe("parseTerminal", () => {
  test("reads the labels and the report of a live terminal", () => {
    const parsed = parseTerminal(
      {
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
      },
      NOW,
    );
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
      live: true,
      ended: false,
    });
  });

  test("a report from an earlier turn is behind the thread", () => {
    const labels = { state: "needs-you", "report-turn": "3" };
    expect(parseTerminal({ address: "t1", state: "live", turn: 3, labels }, NOW)?.reported).toBe("needs-you");
    expect(parseTerminal({ address: "t1", state: "live", turn: 4, labels }, NOW)?.reported).toBeNull();
    expect(
      parseTerminal({ address: "t1", state: "live", turn: 3, labels: { state: "needs-you" } }, NOW)?.reported,
    ).toBeNull();
  });

  test("a thread is known by its title label", () => {
    const labels = { title: "Fix tax", resolved: "true" };
    expect(parseTerminal({ address: "t1", state: "live", labels }, NOW)).toMatchObject({
      heading: "Fix tax",
      resolved: true,
    });
  });

  test("skips a terminal that has no address, and one that ended and is no thread", () => {
    expect(parseTerminal({ state: "live" }, NOW)).toBeNull();
    expect(parseTerminal({ address: "t1", state: "finished" }, NOW)).toBeNull();
    expect(parseTerminal({ address: "t1", state: "finished", labels: { role: "orchestrator" } }, NOW)).toBeNull();
  });

  test("keeps the finished terminal of a thread: it is what brings the thread back", () => {
    const labels = { role: "thread", project: "billing", resolved: "true", pulls: "https://example.test/o/r/pull/4" };
    expect(parseTerminal({ address: "t1", state: "finished", labels }, NOW)).toMatchObject({
      live: false,
      ended: true,
      resolved: true,
      project: "billing",
      declared: ["https://example.test/o/r/pull/4"],
    });
  });

  describe("a live terminal of a session", () => {
    const old = NOW - STARTING - 1;
    const session = { address: "t1", state: "live", labels: { role: "thread" } };

    test("has ended when it runs no agent and is past the time that one takes to come up", () => {
      expect(parseTerminal({ ...session, created_ms: old }, NOW)).toMatchObject({ live: true, ended: true });
      const lead = { ...session, labels: { role: "orchestrator" }, created_ms: old };
      expect(parseTerminal(lead, NOW)?.ended).toBe(true);
    });

    test("is one that starts until then", () => {
      expect(parseTerminal({ ...session, created_ms: NOW - STARTING }, NOW)?.ended).toBe(false);
      expect(parseTerminal(session, NOW)?.ended).toBe(false);
    });

    test("has not ended while an agent runs there, or reports a status", () => {
      expect(parseTerminal({ ...session, created_ms: old, program: { agent: true } }, NOW)?.ended).toBe(false);
      expect(parseTerminal({ ...session, created_ms: old, status: "idle" }, NOW)?.ended).toBe(false);
    });
  });

  test("a shell that a person put in a project is no session, and has not ended", () => {
    const labels = { project: "billing" };
    expect(parseTerminal({ address: "t1", state: "live", created_ms: 0, labels }, NOW)?.ended).toBe(false);
  });

  test("survives missing and malformed fields", () => {
    const parsed = parseTerminal({ address: "t1", state: "live", labels: "oops", report: null }, NOW);
    expect(parsed).toMatchObject({ machine: null, project: null, activity: null, agent: false, reported: null });
  });
});
