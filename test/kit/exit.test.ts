import { describe, expect, test } from "bun:test";
import { coreWords, outputOf } from "@baton/kit/exit";
import { fail, ok } from "@baton/kit/result";

describe("the run of a program", () => {
  const ended = (code: number, stdout: string, stderr: string) => ok({ code, stdout, stderr });

  test("gives what the program printed when it ended well", () => {
    expect(outputOf(ended(0, "main\n", "a warning"), "git")).toEqual(ok("main\n"));
  });

  test("fails with what the program wrote on stderr", () => {
    expect(outputOf(ended(1, "", "  no such branch\n"), "git")).toEqual(fail("no such branch"));
  });

  test("fails with the exit code of a program that wrote nothing", () => {
    expect(outputOf(ended(3, "half", " \n"), "start.sh")).toEqual(fail("start.sh ended with code 3"));
  });

  test("fails with why the program could not start", () => {
    expect(outputOf(fail("gh: command not found"), "gh")).toEqual(fail("gh: command not found"));
    expect(outputOf(fail(""), "gh")).toEqual(fail("gh could not start"));
  });
});

describe("why hc failed", () => {
  test("is the message of the failure that hc wrote as JSON", () => {
    const written = '{"error":{"hint":"kill it first: hc kill t7","kind":"live","message":"t7 is still running"}}';
    expect(coreWords(written)).toBe("t7 is still running");
  });

  test("is what hc wrote when that holds no message of a failure", () => {
    expect(coreWords("hc: no core runs")).toBe("hc: no core runs");
    expect(coreWords('{"error":{}}')).toBe('{"error":{}}');
    expect(coreWords('{"error":"t7 is gone"}')).toBe('{"error":"t7 is gone"}');
    expect(coreWords('{"error":{"message":7}}')).toBe('{"error":{"message":7}}');
    expect(coreWords("[1]")).toBe("[1]");
  });
});
