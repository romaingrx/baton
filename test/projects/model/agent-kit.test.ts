import { describe, expect, test } from "bun:test";
import { KIT_VERSION, staleMachines, startedAddress } from "@baton/projects/model/agent-kit";
import type { Terminal } from "@baton/projects/model/terminal";
import { threadDetail } from "@baton/projects/model/thread-summary";
import { projectThreads } from "@baton/projects/model/threads";
import { terminal, snapshot, only } from "../../fixtures/projects";

describe("the kit of a thread's session", () => {
  const kits = (sessions: Terminal[]) => projectThreads(snapshot({}), only(sessions)).map((thread) => thread.kit);

  test("is marked when it is not the mod's own, for a session that the kit started", () => {
    const current = terminal({ address: "t1", project: "p", role: "thread" });
    const older = terminal({ address: "t2", project: "p", role: "thread", kit: null });
    expect(kits([current, older])).toEqual([null, "old kit"]);
  });

  test("is not marked for a terminal that a person put in the project", () => {
    expect(kits([terminal({ address: "t1", project: "p", kit: null })])).toEqual([null]);
  });

  test("shows under the thread's title, after where it runs", () => {
    const sessions = [
      terminal({ address: "box/t1", project: "p", role: "thread", kit: null }),
      terminal({ address: "t2", project: "p", role: "thread" }),
    ];
    const [older, current] = projectThreads(snapshot({}), only(sessions));
    if (!older || !current) throw new Error("no thread");
    expect(threadDetail(older)).toBe("box · old kit");
    expect(threadDetail(current)).toBe("local");
  });

  test("names the machines whose copy of the kit the mod brings up to date", () => {
    const sessions = [
      terminal({ address: "box/t1", role: "orchestrator", kit: null }),
      terminal({ address: "box/t2", role: "thread", kit: "0" }),
      terminal({ address: "t3", role: "thread", kit: null }),
      terminal({ address: "vps/t4", role: "thread" }),
      terminal({ address: "vps/t5", kit: null }),
      terminal({ address: "new/t6", role: "thread", kit: String(KIT_VERSION + 1) }),
    ];
    expect(staleMachines(sessions)).toEqual(["box", null]);
  });

  test("a session that ended brings no kit up to date: it gets the kit of the day it is resumed", () => {
    const ended = terminal({ address: "far/t1", role: "thread", kit: null, live: false, ended: true });
    expect(staleMachines([ended])).toEqual([]);
  });
});

describe("what start.sh prints", () => {
  test("names the terminal of the session it started", () => {
    expect(startedAddress("started web-fix as terminal t9\n")).toBe("t9");
    expect(startedAddress("started web-fix as terminal box/t1b\n")).toBe("box/t1b");
  });

  test("names it also after what a settings file printed", () => {
    expect(startedAddress("a word of a check\nstarted web-fix as terminal t9\n")).toBe("t9");
  });

  test.each([[""], ["started web-fix"], ["web-fix runs as t9"]])("names none in %p", (printed) => {
    expect(startedAddress(printed)).toBeNull();
  });
});
