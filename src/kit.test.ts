import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { KIT, MOVE_MEMORY } from "./kit";

const AGENT = join(import.meta.dir, "../mods/projects/agent");
/** What ends each argument that the stand-in for Claude prints. */
const END = "\n--end--\n";

/** Prints each of its arguments, so that a test reads what Claude was started with. */
const CLAUDE = ["#!/bin/sh", `printf '%s${END.replaceAll("\n", "\\n")}' "$@"`];

/**
 * A stand-in for `hc` where every machine is this one and no terminal runs.
 * `exec` runs the program, and `run` runs it too and keeps what it printed in
 * `$HOME/started`.
 */
const HC = [
  "#!/bin/sh",
  "command=$1",
  "shift",
  "name=",
  'while [ $# -gt 0 ] && [ "$1" != "--" ]; do',
  '  if [ "$1" = "--name" ]; then name=$2; fi',
  "  shift",
  "done",
  "[ $# -eq 0 ] || shift",
  "case $command in",
  '  exec) exec "$@" ;;',
  "  ls) echo '{\"terminals\":[]}' ;;",
  "  run)",
  '    "$@" >"$HOME/started" 2>&1',
  '    printf \'{"name":"%s","address":"t1"}\\n\' "$name"',
  "    ;;",
  "esac",
];

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function write(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function program(home: string, name: string, lines: readonly string[]): void {
  write(join(home, "bin", name), `${lines.join("\n")}\n`);
  chmodSync(join(home, "bin", name), 0o755);
}

/** A home with stand-ins for `claude` and `hc`, whose login shell finds them. */
function emptyMachine(prefix = "kit-"): string {
  const home = mkdtempSync(join(tmpdir(), prefix));
  homes.push(home);
  program(home, "claude", CLAUDE);
  program(home, "hc", HC);
  write(join(home, ".profile"), "PATH=$HOME/bin:$PATH\n");
  return home;
}

/** A machine that has the kit where `start.sh` puts it. */
function machine(prefix?: string): string {
  const home = emptyMachine(prefix);
  cpSync(AGENT, join(home, KIT), { recursive: true });
  return home;
}

/** Writes a file of the person's settings on a machine. */
function configure(home: string, file: string, text: string): void {
  write(join(home, ".config/baton", file), text);
}

/** Makes `free` say that `gib` GiB of memory are available. */
function freeMemory(home: string, gib: number): void {
  program(home, "free", [
    "#!/bin/sh",
    "echo 'total used free shared buff/cache available'",
    `echo 'Mem: 16 8 2 0 6 ${gib}'`,
  ]);
}

interface Ran {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/** Runs a command on a machine. Its programs come first on the `PATH`, then those of `path`. */
function runIn(home: string, command: string[], path = process.env.PATH ?? ""): Ran {
  const done = Bun.spawnSync(command, { env: { HOME: home, PATH: `${home}/bin:${path}`, SHELL: "/bin/sh" } });
  return { code: done.exitCode, out: done.stdout.toString(), err: done.stderr.toString() };
}

/** Runs a script of the kit that the machine has. */
function kit(home: string, script: string, ...args: string[]): Ran {
  return runIn(home, [join(home, KIT, script), ...args]);
}

/** The arguments that the stand-in for Claude printed. */
function argumentsIn(printed: string): string[] {
  return printed.split(END).slice(0, -1);
}

describe("the kit's folder", () => {
  test("is where start.sh puts it", () => {
    expect(readFileSync(join(AGENT, "start.sh"), "utf8")).toContain(`\ninstalled=${KIT}\n`);
  });
});

describe("the person's settings", () => {
  test("count whatever their last command returns", () => {
    const home = machine();
    configure(home, "config.d/own.sh", "memory=$HOME/notes\nfalse\n");
    expect(kit(home, "memory.sh", "file", "web")).toEqual({
      code: 0,
      out: `${join(home, "notes/web/MEMORY.md")}\n`,
      err: "",
    });
  });

  test("stop a script when bash cannot read them, with the file that is wrong", () => {
    const home = machine();
    configure(home, "config.d/own.sh", "if then\n");
    const ran = kit(home, "memory.sh", "file", "web");
    expect(ran.code).not.toBe(0);
    expect(ran.err).toContain(".config/baton/config.d/own.sh");
    expect(ran.out).toBe("");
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

  test.each(["../web", ".web", "a/b", ""])("refuses the name %p, which is no name of one folder", (name) => {
    const home = machine();
    const ran = kit(home, "memory.sh", "file", name);
    expect(ran).toEqual({ code: 1, out: "", err: `a project's name is no path: ${name}\n` });
    expect(existsSync(join(home, ".claude"))).toBe(false);
  });
});

describe("the mod's move of a memory", () => {
  /** What the mod runs for a rename: the kit goes to the machine, then the kit moves the memory. */
  function rename(home: string): Ran {
    const put = runIn(home, [join(AGENT, "put.sh"), KIT]);
    return put.code === 0 ? runIn(home, ["sh", "-c", MOVE_MEMORY, "sh", KIT, "web", "site"]) : put;
  }

  test("works on a machine that had no kit", () => {
    const home = emptyMachine();
    write(join(home, ".claude/projects-memory/web/MEMORY.md"), "kept");
    expect(rename(home)).toEqual({ code: 0, out: "", err: "" });
    expect(readFileSync(join(home, ".claude/projects-memory/site/MEMORY.md"), "utf8")).toBe("kept");
  });

  test("moves the memory in the folder the person set", () => {
    const home = emptyMachine();
    configure(home, "config.d/own.sh", "memory=$HOME/notes\n");
    write(join(home, "notes/web/MEMORY.md"), "kept");
    expect(rename(home).code).toBe(0);
    expect(readFileSync(join(home, "notes/site/MEMORY.md"), "utf8")).toBe("kept");
  });
});

describe("preflight.sh", () => {
  test("lets a session start when the person set nothing", () => {
    expect(kit(machine(), "preflight.sh")).toEqual({ code: 0, out: "", err: "" });
  });

  test("stops a start with what the person's check says", () => {
    const home = machine();
    configure(home, "config.d/own.sh", 'signed_in() { echo "sign in first" >&2; return 1; }\nprestart+=(signed_in)\n');
    expect(kit(home, "preflight.sh")).toEqual({ code: 1, out: "", err: "sign in first\n" });
  });

  test("stops a start on a machine where Claude is not on the PATH", () => {
    const home = machine();
    rmSync(join(home, "bin/claude"));
    const checked = runIn(home, [join(home, KIT, "preflight.sh")], "/usr/bin:/bin");
    expect(checked).toEqual({ code: 1, out: "", err: "claude is not on the PATH of your login shell\n" });
  });

  test("runs the check of each settings file", () => {
    const home = machine();
    configure(home, "config.d/a.sh", 'first() { echo "first ran"; }\nprestart+=(first)\n');
    configure(home, "config.d/b.sh", 'second() { echo "second ran"; }\nprestart+=(second)\n');
    expect(kit(home, "preflight.sh")).toEqual({ code: 0, out: "first ran\nsecond ran\n", err: "" });
  });

  test("refuses a memory limit that is no number", () => {
    const home = machine();
    configure(home, "config.d/own.sh", "min_free_gib=lots\n");
    const checked = kit(home, "preflight.sh");
    expect(checked.code).toBe(1);
    expect(checked.err).toContain("min_free_gib takes a whole number: lots");
  });

  test.each([
    ["3", 0],
    ["4", 1],
    ["08", 1],
  ])("with 3 GiB free, a limit of %s ends with code %d", (limit, code) => {
    const home = machine();
    freeMemory(home, 3);
    configure(home, "config.d/own.sh", `min_free_gib=${limit}\n`);
    const checked = kit(home, "preflight.sh");
    expect(checked.code).toBe(code);
    expect(checked.err).toBe(code === 0 ? "" : "only 3 GiB of memory is free: close idle sessions first\n");
  });
});

describe("launch.sh", () => {
  /** The arguments Claude got for a session whose first message is `brief`. */
  function launched(home: string, brief: string, ...args: string[]): string[] {
    write(join(home, ".claude/briefs/web-fix.md"), brief);
    const ran = kit(home, "launch.sh", ...args);
    expect(ran.err).toBe("");
    return argumentsIn(ran.out);
  }

  test("gives Claude the role, the session's own arguments, then the first message", () => {
    const home = machine();
    const [flag, instructions, ...rest] = launched(home, "-- fix it", "thread", "web-fix", "--worktree", "web-fix");
    expect(flag).toBe("--append-system-prompt");
    expect(instructions).toStartWith("# You are a thread of a project");
    expect(rest).toEqual(["--worktree", "web-fix", "--", "-- fix it"]);
  });

  test("names the kit's real folder in the instructions, also one with an `&`", () => {
    const home = machine("kit&-");
    const [, instructions = ""] = launched(home, "go", "orchestrator", "web-fix");
    expect(instructions).toContain(`${join(home, KIT)}/start.sh thread`);
    expect(instructions).not.toContain("<kit>");
  });

  test("adds what the person wrote for the role, a file for each concern, in the order of their names", () => {
    const home = machine();
    configure(home, "thread.d/b.md", "Then ask for a review.\n");
    configure(home, "thread.d/a.md", "Run the tests with <kit>/../check.\n");
    configure(home, "orchestrator.d/a.md", "Not for a thread.\n");
    const [, instructions] = launched(home, "go", "thread", "web-fix");
    expect(instructions).toEndWith(`\n\nRun the tests with ${join(home, KIT)}/../check.\n\nThen ask for a review.`);
  });

  test("gives Claude the arguments that each settings file adds, also one with a space", () => {
    const home = machine();
    configure(home, "config.d/a.sh", 'claude_args+=(--settings "$HOME/own file.json")\n');
    configure(home, "config.d/b.sh", "claude_args+=(--model opus)\n");
    expect(launched(home, "go", "thread", "web-fix").slice(0, 5)).toEqual([
      "--settings",
      `${home}/own file.json`,
      "--model",
      "opus",
      "--append-system-prompt",
    ]);
  });

  test("keeps its session when the person's settings use the same names", () => {
    const home = machine();
    configure(home, "config.d/own.sh", "role=other\nname=other\n");
    const [, instructions, ...rest] = launched(home, "go", "thread", "web-fix");
    expect(instructions).toStartWith("# You are a thread of a project");
    expect(rest).toEqual(["--", "go"]);
  });
});

describe("start.sh", () => {
  /** Starts the orchestrator of `web` from the mod's own kit, as the app does. */
  function start(home: string, ...options: string[]): Ran {
    return runIn(home, [join(AGENT, "start.sh"), "orchestrator", "web", "--cwd", home, ...options]);
  }

  test("puts the kit on the machine and starts Claude there in the login shell", () => {
    const home = emptyMachine();
    expect(start(home)).toEqual({ code: 0, out: "started web as terminal t1\n", err: "" });
    expect(existsSync(join(home, KIT, "launch.sh"))).toBe(true);
    const [flag, instructions, ...rest] = argumentsIn(readFileSync(join(home, "started"), "utf8"));
    expect(flag).toBe("--append-system-prompt");
    expect(instructions).toStartWith("# You are the orchestrator of a project");
    expect(rest).toEqual([
      "--",
      'You are the orchestrator of the project `web`. Do the steps of "When you start" now.',
    ]);
  });

  test("passes the arguments of an unattended session to Claude", () => {
    const home = emptyMachine();
    expect(start(home, "--auto").code).toBe(0);
    expect(argumentsIn(readFileSync(join(home, "started"), "utf8")).slice(2, 4)).toEqual(["--permission-mode", "auto"]);
  });

  test("starts nothing when the person's check refuses, and says why", () => {
    const home = emptyMachine();
    configure(home, "config.d/own.sh", 'signed_in() { echo "sign in first" >&2; return 1; }\nprestart+=(signed_in)\n');
    expect(start(home)).toEqual({ code: 1, out: "", err: "start: sign in first\n" });
    expect(existsSync(join(home, "started"))).toBe(false);
  });
});
