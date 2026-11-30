import { describe, expect, test } from "bun:test";
import { groupOf, mostUrgent, parseReported, parseStatus, withReport } from "../../../src/projects/model/status";

describe("status", () => {
  test("an error counts as blocked, an unknown word as no status", () => {
    expect(parseStatus("error")).toBe("blocked");
    expect(parseStatus("working")).toBe("working");
    expect(parseStatus("starting")).toBeNull();
    expect(parseStatus(undefined)).toBeNull();
  });

  test("a thread that asked for the person waits on them until it works again", () => {
    expect(parseReported("needs-you")).toBe("needs-you");
    expect(parseReported("whatever")).toBeNull();
    expect(withReport("done", "needs-you")).toBe("blocked");
    expect(withReport("idle", "needs-you")).toBe("blocked");
    expect(withReport("working", "needs-you")).toBe("working");
    expect(withReport("done", "done")).toBe("done");
    expect(withReport("idle", null)).toBe("idle");
  });

  test("blocked outranks done, done outranks working", () => {
    expect(mostUrgent(["working", "done", null])).toBe("done");
    expect(mostUrgent(["done", "blocked", "idle"])).toBe("blocked");
    expect(mostUrgent([null, null])).toBeNull();
  });

  test("a resolved thread is put away whatever its status", () => {
    expect(groupOf("working", true)).toBe("resolved");
    expect(groupOf("blocked", false)).toBe("waiting");
    expect(groupOf("done", false)).toBe("finished");
    expect(groupOf("idle", false)).toBe("idle");
    expect(groupOf(null, false)).toBe("idle");
  });
});
