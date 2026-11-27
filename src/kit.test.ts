import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { KIT, MOVE_MEMORY } from "./kit";

const AGENT = join(import.meta.dir, "../mods/projects/agent");
/** What ends each argument that the stand-in for Claude prints. */
const END = "\n--end--\n";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function write(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/** A home with the kit where `start.sh` puts it, and a `claude` that prints its arguments. */
function machine(): string {
  const home = mkdtempSync(join(tmpdir(), "kit-"));
  homes.push(home);
  cpSync(AGENT, join(home, KIT), { recursive: true });
  write(join(home, "bin/claude"), `#!/bin/sh\nprintf '%s${END.replaceAll("\n", "\\n")}' "$@"\n`);
  chmodSync(join(home, "bin/claude"), 0o755);
  return home;
}

function configure(home: string, file: string, text: string): void {
  write(join(home, ".config/herdr-projects", file), text);
}

interface Ran {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

function runIn(home: string, command: string[]): Ran {
  const { PATH = "" } = process.env;
  const done = Bun.spawnSync(command, { env: { HOME: home, PATH: `${home}/bin:${PATH}` } });
  return { code: done.exitCode, out: done.stdout.toString(), err: done.stderr.toString() };
}

function kit(home: string, script: string, ...args: string[]): Ran {
  return runIn(home, [join(home, KIT, script), ...args]);
}

describe("the kit's folder", () => {
  test("is where start.sh puts it", () => {
    expect(readFileSync(join(AGENT, "start.sh"), "utf8")).toContain(`\ninstalled=${KIT}\n`);
  });
});

describe("memory.sh", () => {
  test("makes a project's memory file and prints its path", () => {
    const home = machine();
    const file = join(home, ".claude/projects-memory/web/MEMORY.md");
    expect(kit(home, "memory.sh", "file", "web")).toEqual({ code: 0, out: `${file}\n`, err: "" });
    expect(existsSync(file)).toBe(true);
  });

  test("leaves a memory file that is there as it is", () => {
    const home = machine();
    const file = join(home, ".claude/projects-memory/web/MEMORY.md");
    write(file, "kept");
    kit(home, "memory.sh", "file", "web");
    expect(readFileSync(file, "utf8")).toBe("kept");
  });

  test("keeps the memory in the folder the person set", () => {
    const home = machine();
    configure(home, "config.sh", "memory=$HOME/notes\n");
    expect(kit(home, "memory.sh", "file", "web").out).toBe(`${join(home, "notes/web/MEMORY.md")}\n`);
  });

  test("moves a project's memory to its new name", () => {
    const home = machine();
    write(join(home, ".claude/projects-memory/web/MEMORY.md"), "kept");
    expect(kit(home, "memory.sh", "move", "web", "site").code).toBe(0);
    expect(readFileSync(join(home, ".claude/projects-memory/site/MEMORY.md"), "utf8")).toBe("kept");
    expect(existsSync(join(home, ".claude/projects-memory/web"))).toBe(false);
  });

  test("refuses a new name that has a memory already", () => {
    const home = machine();
    write(join(home, ".claude/projects-memory/web/MEMORY.md"), "web");
    write(join(home, ".claude/projects-memory/site/MEMORY.md"), "site");
    const moved = kit(home, "memory.sh", "move", "web", "site");
    expect(moved.code).toBe(1);
    expect(moved.err).toContain("a memory folder named site exists already");
    expect(readFileSync(join(home, ".claude/projects-memory/site/MEMORY.md"), "utf8")).toBe("site");
  });

  test("leaves a project without a memory alone", () => {
    expect(kit(machine(), "memory.sh", "move", "web", "site")).toEqual({ code: 0, out: "", err: "" });
  });
});

describe("the mod's move of a memory", () => {
  const move = (home: string) => runIn(home, ["sh", "-c", MOVE_MEMORY, "sh", KIT, "web", "site"]);

  test("goes through the kit of the machine", () => {
    const home = machine();
    write(join(home, ".claude/projects-memory/web/MEMORY.md"), "kept");
    expect(move(home).code).toBe(0);
    expect(existsSync(join(home, ".claude/projects-memory/site/MEMORY.md"))).toBe(true);
  });

  test("does nothing on a machine without the kit", () => {
    const home = machine();
    rmSync(join(home, KIT), { recursive: true });
    expect(move(home)).toEqual({ code: 0, out: "", err: "" });
  });
});

describe("preflight.sh", () => {
  test("lets a session start when the person set nothing", () => {
    expect(kit(machine(), "preflight.sh")).toEqual({ code: 0, out: "", err: "" });
  });

  test("stops a start with what the person's check says", () => {
    const home = machine();
    configure(home, "config.sh", 'prestart() { echo "sign in first" >&2; return 1; }\n');
    expect(kit(home, "preflight.sh")).toEqual({ code: 1, out: "", err: "sign in first\n" });
  });

  test("refuses a memory limit that is no number", () => {
    const home = machine();
    configure(home, "config.sh", "min_free_gib=lots\n");
    const checked = kit(home, "preflight.sh");
    expect(checked.code).toBe(1);
    expect(checked.err).toContain("min_free_gib takes a whole number: lots");
  });
});

describe("launch.sh", () => {
  /** The arguments Claude got for a session whose first message is `brief`. */
  function launched(home: string, brief: string, ...args: string[]): string[] {
    write(join(home, ".claude/briefs/web-fix.md"), brief);
    const ran = kit(home, "launch.sh", ...args);
    expect(ran.err).toBe("");
    return ran.out.split(END).slice(0, -1);
  }

  test("gives Claude the role, the session's own arguments, then the first message", () => {
    const home = machine();
    const [flag, instructions, ...rest] = launched(home, "-- fix it", "thread", "web-fix", "--worktree", "web-fix");
    expect(flag).toBe("--append-system-prompt");
    expect(instructions).toStartWith("# You are a thread of a project");
    expect(rest).toEqual(["--worktree", "web-fix", "--", "-- fix it"]);
  });

  test("names the kit's real folder in the instructions", () => {
    const home = machine();
    const [, instructions = ""] = launched(home, "go", "orchestrator", "web-fix");
    expect(instructions).toContain(`${join(home, KIT)}/start.sh thread`);
    expect(instructions).not.toContain("<kit>");
  });

  test("adds what the person wrote for the role", () => {
    const home = machine();
    configure(home, "thread.md", "Run the tests with <kit>/../check.\n");
    const [, instructions] = launched(home, "go", "thread", "web-fix");
    expect(instructions).toEndWith(`\n\nRun the tests with ${join(home, KIT)}/../check.`);
  });

  test("starts Claude the way the person set", () => {
    const home = machine();
    configure(home, "config.sh", 'run_claude() { exec claude --settings "$HOME/own.json" "$@"; }\n');
    expect(launched(home, "go", "thread", "web-fix").slice(0, 3)).toEqual([
      "--settings",
      `${home}/own.json`,
      "--append-system-prompt",
    ]);
  });
});
