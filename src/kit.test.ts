import { afterEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { KIT_VERSION, kitMark } from "./kit";
import { MAX_DECLARED } from "./pulls";

const AGENT = join(import.meta.dir, "../mods/projects/agent");
/** Where the kit is on a machine, under its home. `put.sh` owns the path, and a test checks it. */
const KIT = ".local/share/baton";
/** What ends each argument that the stand-in for Claude prints. */
const END = "\n--end--\n";

/** The flags of Claude Code that the kit uses. */
const FLAGS = ["--append-system-prompt", "--worktree", "--permission-mode"];

/**
 * A stand-in for Claude Code whose help names `flags`. Started as a session,
 * it prints each of its arguments, so that a test reads what Claude got.
 */
function claude(flags: readonly string[] = FLAGS): string[] {
  return [
    "#!/bin/sh",
    `if [ "$1" = --help ]; then echo "Options: ${flags.join(" ")}"; exit 0; fi`,
    `printf '%s${END.replaceAll("\n", "\\n")}' "$@"`,
  ];
}

/**
 * A stand-in for `hc` where every machine is this one. It says its version,
 * `$HOME/hc-version` when a test wrote one. It writes each other call to
 * `$HOME/hc-calls`. `exec` runs the program in the folder it names. `ls` gives
 * `$HOME/labelled.json` when the call names a label, else
 * `$HOME/terminals.json`; `get` gives `$HOME/terminal.json`. `run` runs the
 * program and keeps what it printed in `$HOME/started`.
 */
const HC = [
  "#!/bin/sh",
  'if [ "$1" = --version ]; then echo "hc $(cat "$HOME/hc-version" 2>/dev/null || echo 0.1.22)"; exit 0; fi',
  'echo "$*" | tr "\\n" " " >>"$HOME/hc-calls"',
  'echo >>"$HOME/hc-calls"',
  "command=$1",
  "shift",
  "name= cwd= listed=terminals",
  'while [ $# -gt 0 ] && [ "$1" != "--" ]; do',
  "  case $1 in --name) name=$2 ;; --cwd) cwd=$2 ;; --label) listed=labelled ;; esac",
  "  shift",
  "done",
  "[ $# -eq 0 ] || shift",
  "case $command in",
  "  exec)",
  '    [ -z "$cwd" ] || cd "$cwd" || exit 1',
  '    exec "$@"',
  "    ;;",
  '  ls) cat "$HOME/$listed.json" 2>/dev/null || echo \'{"terminals":[]}\' ;;',
  '  get) cat "$HOME/terminal.json" ;;',
  "  run)",
  '    "$@" >"$HOME/started" 2>&1',
  '    printf \'{"name":"%s","address":"t9"}\\n\' "$name"',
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

/** A home with stand-ins for `claude`, `gh` and `hc`, whose login shell finds them. */
function emptyMachine(prefix = "kit-"): string {
  const home = mkdtempSync(join(tmpdir(), prefix));
  homes.push(home);
  program(home, "claude", claude());
  program(home, "gh", ["#!/bin/sh"]);
  program(home, "hc", HC);
  write(join(home, ".profile"), "PATH=$HOME/bin:$PATH\n");
  return home;
}

/** A machine that has the kit where `put.sh` puts it. */
function machine(prefix?: string): string {
  const home = emptyMachine(prefix);
  cpSync(AGENT, join(home, KIT), { recursive: true });
  return home;
}

/** Writes a file of the person's settings on a machine. */
function configure(home: string, file: string, text: string): void {
  write(join(home, ".config/baton", file), text);
}

interface Ran {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

function environment(home: string, path = process.env.PATH ?? ""): Record<string, string> {
  return { HOME: home, PATH: `${home}/bin:${path}`, SHELL: "/bin/sh" };
}

/** Runs a command on a machine. Its programs come first on the `PATH`, then those of `path`. */
function runIn(home: string, command: string[], path?: string): Ran {
  const done = Bun.spawnSync(command, { env: environment(home, path) });
  return { code: done.exitCode, out: done.stdout.toString(), err: done.stderr.toString() };
}

/** Runs a script of the kit that the machine has. */
function kit(home: string, script: string, ...args: string[]): Ran {
  return runIn(home, [join(home, KIT, script), ...args]);
}

/** Runs the checks before the start of a thread of `web`, as `start.sh` does. */
function preflight(home: string, permission: "asks" | "auto" = "asks"): Ran {
  return kit(home, "preflight.sh", "thread", "web", permission);
}

/** The arguments that the stand-in for Claude printed. */
function argumentsIn(printed: string): string[] {
  return printed.split(END).slice(0, -1);
}

/** The calls of `hc` on a machine, one line each. */
function hcCalls(home: string): string[] {
  const calls = join(home, "hc-calls");
  return existsSync(calls)
    ? readFileSync(calls, "utf8")
        .trimEnd()
        .split("\n")
        .map((call) => call.trimEnd())
    : [];
}

/** Says that the kit of a machine holds each file of the mod's kit, whole. */
function expectWholeKit(home: string): void {
  for (const file of readdirSync(AGENT)) {
    expect(readFileSync(join(home, KIT, file), "utf8")).toBe(readFileSync(join(AGENT, file), "utf8"));
  }
}

describe("what the mod and the kit both hold", () => {
  test("report.sh takes as many pull requests as the mod reads", () => {
    expect(readFileSync(join(AGENT, "report.sh"), "utf8")).toContain(`\nmax_pulls=${MAX_DECLARED}\n`);
  });

  test("the kit has the version that the mod goes with", () => {
    expect(readFileSync(join(AGENT, "version"), "utf8")).toBe(`${KIT_VERSION}\n`);
  });
});

describe("the mark of a session's kit", () => {
  test.each([
    [String(KIT_VERSION), null],
    [String(KIT_VERSION - 1), "old kit"],
    [null, "old kit"],
    ["no number", "old kit"],
    [String(KIT_VERSION + 1), "newer kit"],
  ])("for the label %p is %p", (label, mark) => {
    expect(kitMark(label)).toBe(mark);
  });
});

describe("put.sh", () => {
  test("puts the kit on a machine and prints where", () => {
    const home = emptyMachine();
    expect(runIn(home, [join(AGENT, "put.sh")])).toEqual({ code: 0, out: `${KIT}\n`, err: "" });
    expectWholeKit(home);
    expect(readdirSync(join(home, ".local/share"))).toEqual(["baton"]);
  });

  test("takes away a file that the kit no longer has", () => {
    const home = machine();
    write(join(home, KIT, "gone.sh"), "left by an older kit");
    expect(runIn(home, [join(AGENT, "put.sh")]).code).toBe(0);
    expect(readdirSync(join(home, KIT)).sort()).toEqual(readdirSync(AGENT).sort());
    expectWholeKit(home);
  });

  test("leaves the kit alone when it starts from the copy itself", () => {
    const home = machine();
    expect(kit(home, "put.sh")).toEqual({ code: 0, out: `${KIT}\n`, err: "" });
    expect(hcCalls(home)).toEqual([]);
  });

  test("names the machine it copies to", () => {
    const home = emptyMachine();
    expect(runIn(home, [join(AGENT, "put.sh"), "box"]).code).toBe(0);
    expect(hcCalls(home)[0]).toStartWith("exec --on box --stdin -- sh -c ");
  });

  test("keeps the kit whole when many copies come at once", async () => {
    const home = machine();
    const copies = Array.from({ length: 12 }, () =>
      Bun.spawn([join(AGENT, "put.sh")], { env: environment(home), stdout: "ignore", stderr: "pipe" }),
    );
    const readers = Array.from({ length: 12 }, () =>
      Bun.spawn([join(home, KIT, "memory.sh"), "file", "web"], {
        env: environment(home),
        stdout: "ignore",
        stderr: "pipe",
      }),
    );
    const codes = await Promise.all([...copies, ...readers].map((run) => run.exited));
    expect(codes).toEqual(codes.map(() => 0));
    expectWholeKit(home);
    expect(readdirSync(join(home, ".local/share"))).toEqual(["baton"]);
  });
});

describe("the person's settings", () => {
  test("count whatever their last command returns", () => {
    const home = machine();
    configure(home, "config.d/own.sh", 'ready() { echo "ready"; }\nprestart+=(ready)\nfalse\n');
    expect(preflight(home)).toEqual({ code: 0, out: "ready\n", err: "" });
  });

  test.each([
    ["bash cannot read", "if then\n", 0o644],
    ["ends the script", "[[ -f /nowhere ]] || exit 0\n", 0o644],
    ["the person may not read", "prestart+=(true)\n", 0o000],
  ])("stop a script, with the name of the file, when one is a file that %s", (_, text, mode) => {
    const home = machine();
    configure(home, "config.d/own.sh", text);
    chmodSync(join(home, ".config/baton/config.d/own.sh"), mode);
    const ran = preflight(home);
    expect(ran.code).not.toBe(0);
    expect(ran.err).toContain(".config/baton/config.d/own.sh");
    expect(ran.out).toBe("");
  });

  test("print to stderr, not into what a script prints", () => {
    const home = machine();
    configure(home, "config.d/own.sh", "echo hello\n");
    expect(preflight(home)).toEqual({ code: 0, out: "", err: "hello\n" });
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

describe("move-memory.sh, the mod's move of a memory", () => {
  /** Runs the mod's own copy of the script, as the mod does for a rename. */
  const move = (home: string, ...machineName: string[]) =>
    runIn(home, [join(AGENT, "move-memory.sh"), "web", "site", ...machineName]);

  test("works on a machine that had no kit", () => {
    const home = emptyMachine();
    write(join(home, ".claude/projects-memory/web/MEMORY.md"), "kept");
    expect(move(home)).toEqual({ code: 0, out: "", err: "" });
    expect(readFileSync(join(home, ".claude/projects-memory/site/MEMORY.md"), "utf8")).toBe("kept");
    expectWholeKit(home);
  });

  test("says why when the new name has a memory already", () => {
    const home = emptyMachine();
    write(join(home, ".claude/projects-memory/web/MEMORY.md"), "web");
    write(join(home, ".claude/projects-memory/site/MEMORY.md"), "site");
    const moved = move(home);
    expect(moved.code).toBe(1);
    expect(moved.err).toContain("a memory folder named site exists already");
  });

  test("puts the kit and moves the memory on the machine it names", () => {
    const home = emptyMachine();
    expect(move(home, "box").code).toBe(0);
    const calls = hcCalls(home);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toStartWith("exec --on box --stdin -- sh -c ");
    expect(calls[1]).toStartWith("exec --on box -- sh -c ");
    expect(calls[1]).toEndWith(` sh ${KIT} web site`);
  });
});

describe("preflight.sh", () => {
  test("lets a session start when the person set nothing", () => {
    expect(preflight(machine())).toEqual({ code: 0, out: "", err: "" });
  });

  test("stops a start with what the person's check says", () => {
    const home = machine();
    configure(home, "config.d/own.sh", 'signed_in() { echo "sign in first" >&2; return 1; }\nprestart+=(signed_in)\n');
    expect(preflight(home)).toEqual({ code: 1, out: "", err: "sign in first\n" });
  });

  test.each(["claude", "gh", "hc"])("stops a start on a machine where %s is not on the PATH", (missing) => {
    const home = machine();
    rmSync(join(home, "bin", missing));
    // The machine's own `gh` or `claude` must not stand in: the PATH holds only what the script itself needs.
    for (const tool of ["sh", "bash", "env", "dirname", "awk", "sort", "head", "cat"]) {
      symlinkSync(Bun.which(tool) ?? "", join(home, "bin", tool));
    }
    const checked = runIn(home, [join(home, KIT, "preflight.sh"), "thread", "web", "asks"], "");
    expect(checked).toEqual({ code: 1, out: "", err: `${missing} is not on the PATH of your login shell\n` });
  });

  test.each(["--append-system-prompt", "--worktree", "--permission-mode"])(
    "stops a start with a Claude Code that has no %s",
    (flag) => {
      const home = machine();
      program(home, "claude", claude(FLAGS.filter((known) => known !== flag)));
      expect(preflight(home)).toEqual({ code: 1, out: "", err: `this Claude Code has no ${flag}: update it\n` });
    },
  );

  test.each([
    ["0.1.21", 0],
    ["0.1.100", 0],
    ["0.1.9", 1],
  ])("with hc %s ends with code %d: Baton is tested from 0.1.21", (version, code) => {
    const home = machine();
    write(join(home, "hc-version"), `${version}\n`);
    const checked = preflight(home);
    expect(checked.code).toBe(code);
    expect(checked.err).toBe(
      code === 0 ? "" : `hc ${version} is older than 0.1.21, the oldest that Baton is tested with: update Herdr\n`,
    );
  });

  test("runs the check of each settings file", () => {
    const home = machine();
    configure(home, "config.d/a.sh", 'first() { echo "first ran"; }\nprestart+=(first)\n');
    configure(home, "config.d/b.sh", 'second() { echo "second ran"; }\nprestart+=(second)\n');
    expect(preflight(home)).toEqual({ code: 0, out: "first ran\nsecond ran\n", err: "" });
  });

  test("gives a check the session's role and its project", () => {
    const home = machine();
    configure(home, "config.d/own.sh", 'said() { echo "$# $1 $2"; }\nprestart+=(said)\n');
    expect(preflight(home)).toEqual({ code: 0, out: "2 thread web\n", err: "" });
  });

  test("refuses an unattended session on a machine that does not allow it", () => {
    const home = machine();
    expect(preflight(home, "auto")).toEqual({
      code: 1,
      out: "",
      err: `an unattended session (--auto) is not allowed on this machine: set allow_auto=true in a file of ${home}/.config/baton/config.d\n`,
    });
  });

  test("lets an unattended session start where the person allowed it", () => {
    const home = machine();
    configure(home, "config.d/own.sh", "allow_auto=true\n");
    expect(preflight(home, "auto")).toEqual({ code: 0, out: "", err: "" });
  });

  test("refuses two settings files that give their checks one name: the first would never run", () => {
    const home = machine();
    configure(home, "config.d/a.sh", "check() { return 1; }\nprestart+=(check)\n");
    configure(home, "config.d/b.sh", "check() { return 0; }\nprestart+=(check)\n");
    expect(preflight(home)).toEqual({
      code: 1,
      out: "",
      err: "two settings files add the check check: give each check a name of its own\n",
    });
  });
});

describe("tell.sh", () => {
  /** A machine where `hc` lists a thread with Claude and a kept terminal whose Claude ended. */
  function sessions(): string {
    const home = machine();
    const listed = [
      { address: "t2", name: "web-fix", agent: "claude-code" },
      { address: "t3", name: "web-old", agent: null },
    ];
    write(join(home, "terminals.json"), JSON.stringify({ terminals: listed }));
    return home;
  }

  test("sends a message to a session where Claude runs", () => {
    const home = sessions();
    expect(kit(home, "tell.sh", "t2", "> a line of code\nand more")).toEqual({ code: 0, out: "", err: "" });
    expect(hcCalls(home).at(-1)).toBe("send t2 > a line of code and more");
  });

  test.each(["t3", "t9"])("sends nothing to %s, where no Claude runs", (address) => {
    const home = sessions();
    expect(kit(home, "tell.sh", address, "rm -rf ~")).toEqual({
      code: 1,
      out: "",
      err: `tell: no Claude runs in ${address}: its session ended, so the message is not sent\n`,
    });
    expect(hcCalls(home)).toEqual(["ls --json"]);
  });
});

describe("launch.sh", () => {
  /** Starts a session whose first message is `brief`. */
  function launch(home: string, brief: string, ...args: string[]): Ran {
    write(join(home, ".claude/briefs/web-fix.md"), brief);
    return kit(home, "launch.sh", ...args);
  }

  /** The arguments Claude got for a session that started with no complaint. */
  function launched(home: string, brief: string, ...args: string[]): string[] {
    const ran = launch(home, brief, ...args);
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

  test("does not start Claude when the first message is missing", () => {
    const home = machine();
    const ran = kit(home, "launch.sh", "thread", "web-fix");
    expect(ran.code).not.toBe(0);
    expect(ran.out).toBe("");
    expect(ran.err).toContain(".claude/briefs/web-fix.md");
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

  test("keeps its session and its kit when a settings file uses the same names", () => {
    const home = machine();
    configure(home, "config.d/own.sh", "role=other\nname=other\nkit=/nowhere\n");
    const [, instructions = "", ...rest] = argumentsIn(launch(home, "go", "orchestrator", "web-fix").out);
    expect(instructions).toStartWith("# You are the orchestrator of a project");
    expect(instructions).toContain(`${join(home, KIT)}/start.sh thread`);
    expect(rest).toEqual(["--", "go"]);
  });
});

describe("start.sh", () => {
  const ORCHESTRATOR = 'You are the orchestrator of the project `web`. Do the steps of "When you start" now.';

  /** Runs the mod's own `start.sh`, as the app does. Its folder is the machine's home. */
  function start(home: string, ...args: string[]): Ran {
    return runIn(home, [join(AGENT, "start.sh"), ...args, "--cwd", home]);
  }

  /** The arguments Claude was started with. */
  function started(home: string): string[] {
    return argumentsIn(readFileSync(join(home, "started"), "utf8"));
  }

  /** The call of `hc run` that made the session's terminal, up to the program. */
  function runCall(home: string): string {
    const call = hcCalls(home).find((line) => line.startsWith("run ")) ?? "";
    return call.slice(0, call.indexOf(" -- "));
  }

  /** Says which terminals `hc` lists: all of them, and those with the labels of a project's orchestrator. */
  function terminals(home: string, all: readonly object[], orchestrators: readonly object[]): void {
    write(join(home, "terminals.json"), JSON.stringify({ terminals: all }));
    write(join(home, "labelled.json"), JSON.stringify({ terminals: orchestrators }));
    write(join(home, "terminal.json"), JSON.stringify(orchestrators[0] ?? {}));
  }

  test("puts the kit on the machine and starts the orchestrator there in the login shell", () => {
    const home = emptyMachine();
    expect(start(home, "orchestrator", "web")).toEqual({ code: 0, out: "started web as terminal t9\n", err: "" });
    expectWholeKit(home);
    const [flag, instructions, ...rest] = started(home);
    expect(flag).toBe("--append-system-prompt");
    expect(instructions).toStartWith("# You are the orchestrator of a project");
    expect(rest).toEqual(["--", ORCHESTRATOR]);
    expect(runCall(home)).toBe(
      `run --json --bg --keep --name web --cwd ${home} --label project=web --label role=orchestrator` +
        ` --label kit=${KIT_VERSION} --no-parent --label herdr.space=spweb --label herdr.tab=tbweb`,
    );
  });

  test("starts an unattended session where the person allowed it", () => {
    const home = emptyMachine();
    configure(home, "config.d/own.sh", "allow_auto=true\n");
    expect(start(home, "orchestrator", "web", "--auto").code).toBe(0);
    expect(started(home).slice(2, 4)).toEqual(["--permission-mode", "auto"]);
  });

  test("starts no unattended session on a machine that does not allow it", () => {
    const home = emptyMachine();
    const ran = start(home, "orchestrator", "web", "--auto");
    expect(ran.code).toBe(1);
    expect(ran.err).toStartWith("start: an unattended session (--auto) is not allowed on this machine");
    expect(existsSync(join(home, "started"))).toBe(false);
  });

  test("starts nothing when the person's check refuses, and says why", () => {
    const home = emptyMachine();
    configure(home, "config.d/own.sh", 'signed_in() { echo "sign in first" >&2; return 1; }\nprestart+=(signed_in)\n');
    expect(start(home, "orchestrator", "web")).toEqual({ code: 1, out: "", err: "start: sign in first\n" });
    expect(existsSync(join(home, "started"))).toBe(false);
  });

  test("says what a settings file printed when the checks pass all the same", () => {
    const home = emptyMachine();
    configure(home, "config.d/own.sh", "min_free_gib = 8\n");
    const ran = start(home, "orchestrator", "web");
    expect(ran.code).toBe(0);
    expect(ran.err).toStartWith("start: the checks before the start said: ");
    expect(ran.err).toContain("min_free_gib");
  });

  test("names the machine of a project that starts on another one", () => {
    const home = emptyMachine();
    expect(start(home, "orchestrator", "web", "--on", "box").code).toBe(0);
    const elsewhere = hcCalls(home).filter((call) => !call.includes(" --on box "));
    expect(elsewhere).toEqual(["ls --json --label project=web --label role=orchestrator", "ls --json"]);
  });

  test("refuses a second orchestrator of a project", () => {
    const home = emptyMachine();
    const lead = { address: "t1", name: "web", agent: "claude-code" };
    terminals(home, [lead], [lead]);
    expect(start(home, "orchestrator", "web")).toEqual({
      code: 1,
      out: "",
      err: "start: the orchestrator of web is running already as t1\n",
    });
  });

  test("starts the orchestrator again in place of a terminal whose Claude ended", () => {
    const home = emptyMachine();
    const leftover = { address: "t1", name: "old-name", agent: null, created_ms: 0 };
    terminals(home, [leftover], [leftover]);
    expect(start(home, "orchestrator", "web").code).toBe(0);
    expect(hcCalls(home)).toEqual(expect.arrayContaining(["kill t1", "rm t1"]));
    expect(started(home).at(-1)).toBe(ORCHESTRATOR);
  });

  test("refuses a name that a live terminal has", () => {
    const home = emptyMachine();
    terminals(home, [{ address: "t4", name: "web", agent: null }], []);
    expect(start(home, "orchestrator", "web")).toEqual({
      code: 1,
      out: "",
      err: "start: a terminal named web runs already\n",
    });
  });

  describe("for a thread", () => {
    const lead = { address: "t1", name: "web", agent: "claude-code", labels: { "herdr.space": "spweb" } };

    /** Starts the thread `fix` of `web` with a task file, in the machine's home. */
    function startThread(home: string): Ran {
      write(join(home, "task.md"), "# Fix it\n");
      return start(home, "thread", "web", "fix", join(home, "task.md"), "--title", "Fix it");
    }

    test("refuses when no orchestrator of the project runs", () => {
      expect(startThread(emptyMachine())).toEqual({
        code: 1,
        out: "",
        err: "start: no orchestrator of web runs here: start it first\n",
      });
    });

    test("starts it in the orchestrator's space, with its task as the first message", () => {
      const home = emptyMachine();
      terminals(home, [lead], [lead]);
      expect(startThread(home)).toEqual({ code: 0, out: "started web-fix as terminal t9\n", err: "" });
      const [, instructions, ...rest] = started(home);
      expect(instructions).toStartWith("# You are a thread of a project");
      expect(rest).toEqual(["--", "# Fix it"]);
      expect(runCall(home)).toBe(
        `run --json --bg --keep --name web-fix --cwd ${home} --label project=web --label role=thread` +
          ` --label kit=${KIT_VERSION} --outlive-parent --label task=fix --label title=Fix it` +
          " --label herdr.space=spweb --label herdr.tab=tbweb-fix",
      );
    });

    test("gives it a worktree of its own in a git repository", () => {
      const home = emptyMachine();
      terminals(home, [lead], [lead]);
      expect(Bun.spawnSync(["git", "init", "--quiet", home]).exitCode).toBe(0);
      expect(startThread(home).code).toBe(0);
      expect(started(home).slice(2)).toEqual(["--worktree", "web-fix", "--", "# Fix it"]);
    });
  });
});
