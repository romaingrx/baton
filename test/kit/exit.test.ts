import { describe, expect, test } from "bun:test";
import { outputOf } from "../../src/kit/exit";
import { fail, ok } from "../../src/kit/result";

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
