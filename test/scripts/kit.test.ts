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
import { KIT_VERSION, kitMark, LABELS } from "@baton/projects/model/agent-kit";
import { MAX_DECLARED } from "@baton/projects/model/pulls";

const AGENT = join(import.meta.dir, "../../mods/projects/agent");
/** Where the kit is on a machine, under its home. `put.sh` owns the path, and a test checks it. */
const KIT = ".local/share/baton";
/** What ends each argument that the stand-in for Claude prints. */
const END = "\n--end--\n";

/** The lines of Claude Code's help that name the flags the kit uses, as 2.1.327 prints them. */
const HELP = [
  "  --append-system-prompt <prompt>       Add text to the end of the default",
  "  --append-system-prompt-file <path>    Read that text from a file",
  '  --permission-mode <mode>              Permission mode (choices: "acceptEdits", "auto", "plan")',
  "  --tmux                                Create a tmux session (requires --worktree)",
  "  -w, --worktree [name]                 Create a git worktree for this session",
];

/**
 * A stand-in for Claude Code. Its help is `help`, as the real one lays its
 * options out, and it ends with `code`. Started as a session, it prints each
 * of its arguments, so that a test reads what Claude got.
 */
function claude(help: readonly string[] = HELP, code = 0): string[] {
  return [
    "#!/bin/sh",
    'if [ "$1" = --help ]; then',
    ...help.map((line) => `  echo '${line}'`),
    `  exit ${code}`,
    "fi",
    `printf '%s${END.replaceAll("\n", "\\n")}' "$@"`,
  ];
}

/**
 * A stand-in for `hc` where every machine is this one. For `--version` it
 * prints `hc 0.1.22`, or what a test wrote to `$HOME/hc-version`, and ends
 * with the code in `$HOME/hc-version-code`. A warning on stderr holds another
 * number, which is no version. It writes each other call to
 * `$HOME/hc-calls`. `exec` runs the program in the folder it names, with only
 * the first bytes of its input when `$HOME/cut-stream` says how many. `ls` gives
 * `$HOME/labelled.json` when the call names a label, else
 * `$HOME/terminals.json`; `get` gives `$HOME/terminal.json`. `run` runs the
 * program as the terminal `t9` and keeps what it printed in `$HOME/started`.
 * `send` writes each of its arguments to `$HOME/sends`, and refuses as many
 * times as `$HOME/refuse-sends` says, as the real one does when the status
 * changed. A send that it takes prints `$HOME/send-result`: what became of
 * the message. `read` gives the screen in `$HOME/screen`.
 */
const HC = [
  "#!/bin/sh",
  'if [ "$1" = --version ]; then',
  '  echo "warning: the settings of 0.0.1 are old" >&2',
  '  cat "$HOME/hc-version" 2>/dev/null || echo "hc 0.1.22"',
  '  exit "$(cat "$HOME/hc-version-code" 2>/dev/null || echo 0)"',
  "fi",
  'echo "$*" | tr "\\n" " " >>"$HOME/hc-calls"',
  'echo >>"$HOME/hc-calls"',
  'if [ "$1" = send ]; then',
  '  refusals=$(cat "$HOME/refuse-sends" 2>/dev/null || echo 0)',
  '  if [ "$refusals" -gt 0 ]; then',
  '    echo $((refusals - 1)) >"$HOME/refuse-sends"',
  '    echo "the status changed: nothing was typed" >&2',
  "    exit 10",
  "  fi",
  `  printf '%s${END.replaceAll("\n", "\\n")}' "$@" >>"$HOME/sends"`,
  '  if [ -f "$HOME/send-fails" ]; then echo "typed, then the line dropped" >&2; exit 1; fi',
  '  cat "$HOME/send-result" 2>/dev/null',
  "  exit 0",
  "fi",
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
  '    if [ -f "$HOME/cut-stream" ]; then head -c "$(cat "$HOME/cut-stream")" | "$@"; exit $?; fi',
  '    exec "$@"',
  "    ;;",
  "  ls)",
  '    if [ -f "$HOME/ls-fails" ]; then echo "hc: the core is away" >&2; exit 1; fi',
  '    cat "$HOME/$listed.json" 2>/dev/null || echo \'{"terminals":[]}\'',
  "    ;;",
  '  get) cat "$HOME/terminal.json" ;;',
  '  read) cat "$HOME/screen" ;;',
  "  run)",
  '    HC_TERMINAL_ID=t9 "$@" >"$HOME/started" 2>&1',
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

/**
 * A home with stand-ins for `claude`, `gh` and `hc`, whose login shell finds
 * them. Its `uname` says Linux, also where the tests run on a Mac: a test
 * that needs a Mac makes one (`mac`).
 */
function emptyMachine(prefix = "kit-"): string {
  const home = mkdtempSync(join(tmpdir(), prefix));
  homes.push(home);
  program(home, "claude", claude());
  program(home, "gh", ["#!/bin/sh"]);
  program(home, "hc", HC);
  program(home, "uname", ["#!/bin/sh", "echo Linux"]);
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

/** An empty `path` gives the machine's own programs alone: a colon at the end would add the current folder. */
function environment(home: string, path = process.env.PATH ?? ""): Record<string, string> {
  return { HOME: home, PATH: path === "" ? `${home}/bin` : `${home}/bin:${path}`, SHELL: "/bin/sh" };
}

/** Runs a command on a machine. Its programs come first on the `PATH`, then those of `path`. */
function runIn(home: string, command: string[], path?: string): Ran {
  return ranWith(command, environment(home, path));
}

function ranWith(command: string[], env: Record<string, string>): Ran {
  const done = Bun.spawnSync(command, { env });
  return { code: done.exitCode, out: done.stdout.toString(), err: done.stderr.toString() };
}

/** Runs a script of the kit that the machine has. */
function kit(home: string, script: string, ...args: string[]): Ran {
  return runIn(home, [join(home, KIT, script), ...args]);
}

/** Runs a script of the kit as a program of the terminal `address` does: `hc` names the terminal for it. */
function kitInTerminal(home: string, address: string, script: string, ...args: string[]): Ran {
  return ranWith([join(home, KIT, script), ...args], { ...environment(home), HC_TERMINAL_ID: address });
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

  test("the mod knows each label that the kit puts on a terminal, so that Ungroup takes it away", () => {
    const start = readFileSync(join(AGENT, "start.sh"), "utf8");
    const report = readFileSync(join(AGENT, "report.sh"), "utf8").match(/^hc label .*$/m)?.[0] ?? "";
    const set = new Set([
      ...[...start.matchAll(/--label "([a-z-]+)=/g)].map((found) => found[1]),
      ...[...report.matchAll(/[ "]([a-z-]+)=/g)].map((found) => found[1]),
    ]);
    // Four from start.sh (project, role, kit, title) and six from report.sh.
    expect(set.size).toBe(10);
    expect(LABELS).toEqual(expect.arrayContaining([...set]));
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

  test("keeps every file of the kit on a machine whose `ls` colors what it lists", () => {
    const home = machine();
    const colors = { CLICOLOR: "1", CLICOLOR_FORCE: "1", TERM: "xterm-256color" };
    const done = Bun.spawnSync([join(AGENT, "put.sh")], { env: { ...environment(home), ...colors } });
    expect(done.exitCode).toBe(0);
    expect(readdirSync(join(home, KIT)).sort()).toEqual(readdirSync(AGENT).sort());
    expectWholeKit(home);
  });

  test("leaves a folder in the kit's folder alone", () => {
    const home = machine();
    mkdirSync(join(home, KIT, "notes"));
    expect(runIn(home, [join(AGENT, "put.sh")]).code).toBe(0);
    expect(existsSync(join(home, KIT, "notes"))).toBe(true);
    expectWholeKit(home);
  });

  test("sends nothing when a file of the kit cannot be read", () => {
    const home = machine();
    const source = join(home, "source");
    cpSync(AGENT, source, { recursive: true });
    chmodSync(join(source, "report.sh"), 0o000);
    expect(runIn(home, [join(source, "put.sh")]).code).not.toBe(0);
    expect(hcCalls(home)).toEqual([]);
    expectWholeKit(home);
  });

  test.each([0, 512, 2048, 4096])(
    "leaves the machine's kit as it was when only the first %d bytes of the kit arrive",
    (bytes) => {
      const home = machine();
      write(join(home, KIT, "gone.sh"), "left by an older kit");
      write(join(home, "cut-stream"), `${bytes}\n`);
      const ran = runIn(home, [join(AGENT, "put.sh")]);
      expect(ran.code).not.toBe(0);
      expect(existsSync(join(home, KIT, "gone.sh"))).toBe(true);
      expectWholeKit(home);
      expect(readdirSync(join(home, ".local/share"))).toEqual(["baton"]);
    },
  );

  test("counts the files that arrived: an archive that is whole but lacks one stops the copy", () => {
    const home = machine();
    write(join(home, KIT, "gone.sh"), "left by an older kit");
    // A `tar` that loses one file when it takes an archive apart.
    program(home, "tar", [
      "#!/bin/sh",
      `"${Bun.which("tar")}" "$@" || exit`,
      'case " $* " in *" -xf "*) rm -f "$2/report.sh" ;; esac',
    ]);
    expect(runIn(home, [join(AGENT, "put.sh")])).toEqual({
      code: 1,
      out: `${KIT}\n`,
      err: "the kit did not arrive whole: the copy on this machine stays as it was\n",
    });
    expect(existsSync(join(home, KIT, "gone.sh"))).toBe(true);
    expectWholeKit(home);
    expect(readdirSync(join(home, ".local/share"))).toEqual(["baton"]);
  });

  test.each([
    [
      "at once, of the lock of a copy that is gone",
      (lock: string) => write(lock, `${Bun.spawnSync(["true"]).pid}\n`),
      0,
    ],
    ["after 99 waits, of a lock that a live process holds", (lock: string) => write(lock, `${process.pid}\n`), 99],
    ["after 99 waits, of a lock that names no process", (lock: string) => mkdirSync(lock), 99],
  ])("takes the place, %s", (_, hold, waits) => {
    const home = machine();
    program(home, "sleep", ["#!/bin/sh", 'echo "$*" >>"$HOME/waits"']);
    hold(join(home, `${KIT}.lock`));
    expect(runIn(home, [join(AGENT, "put.sh")])).toEqual({ code: 0, out: `${KIT}\n`, err: "" });
    const waited = existsSync(join(home, "waits")) ? readFileSync(join(home, "waits"), "utf8") : "";
    expect(waited).toBe("0.1\n".repeat(waits));
    expectWholeKit(home);
    expect(readdirSync(join(home, ".local/share"))).toEqual(["baton"]);
  });

  test("leaves a newer kit on the machine, and says so", () => {
    const home = machine();
    write(join(home, KIT, "version"), `${KIT_VERSION + 1}\n`);
    write(join(home, KIT, "land.sh"), "a script of the newer kit");
    expect(runIn(home, [join(AGENT, "put.sh")])).toEqual({
      code: 0,
      out: `${KIT}\n`,
      err: "the kit on this machine is newer than this one: it stays\n",
    });
    expect(readFileSync(join(home, KIT, "version"), "utf8")).toBe(`${KIT_VERSION + 1}\n`);
    expect(existsSync(join(home, KIT, "land.sh"))).toBe(true);
    expect(readdirSync(join(home, ".local/share"))).toEqual(["baton"]);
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

  test.each([
    ["", []],
    // The mkdir of the Rust coreutils 0.2 to 0.8 says so of a folder that another caller made a moment before.
    [", where mkdir says that it made a folder that exists", ["#!/bin/sh", 'exec /bin/mkdir -p "$@"']],
  ])("keeps the kit whole when many copies come at once%s", async (_, mkdir) => {
    const home = machine();
    if (mkdir.length > 0) program(home, "mkdir", mkdir);
    /** Starts a program on the machine, and gives how it ended with what it wrote to stderr. */
    const ended = async (what: string, command: string[]) => {
      const run = Bun.spawn(command, { env: environment(home), stdout: "ignore", stderr: "pipe" });
      const [code, err] = await Promise.all([run.exited, new Response(run.stderr).text()]);
      return { what, code, err };
    };
    const runs = await Promise.all([
      ...Array.from({ length: 12 }, () => ended("a copy", [join(AGENT, "put.sh")])),
      ...Array.from({ length: 12 }, () => ended("a reader", [join(home, KIT, "memory.sh"), "file", "web"])),
    ]);
    expect(runs.filter((run) => run.code !== 0 || run.err !== "")).toEqual([]);
    expectWholeKit(home);
    expect(readdirSync(join(home, ".local/share"))).toEqual(["baton"]);
  });

  // Copies of one version cannot show two of them at work at once: each file is whole either way.
  // An older copy that moves its files after the newer one did leaves the older version.
  test.each([
    ["", () => {}],
    [", also over the lock of a copy that is gone", (lock: string) => write(lock, `${Bun.spawnSync(["true"]).pid}\n`)],
  ])("ends with the newer kit when copies of two versions come at once%s", async (_, hold) => {
    for (let round = 0; round < 3; round++) {
      const home = machine();
      const older = join(home, "older");
      cpSync(AGENT, older, { recursive: true });
      write(join(older, "version"), `${KIT_VERSION - 1}\n`);
      write(join(home, KIT, "version"), `${KIT_VERSION - 1}\n`);
      hold(join(home, `${KIT}.lock`));
      const kits = [older, older, older, AGENT, older, older, older, older];
      const codes = await Promise.all(
        kits.map((from) => Bun.spawn([join(from, "put.sh")], { env: environment(home), stdout: "ignore" }).exited),
      );
      expect(codes).toEqual(kits.map(() => 0));
      expectWholeKit(home);
      expect(readdirSync(join(home, ".local/share"))).toEqual(["baton"]);
    }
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

  /** Runs the checks with only the programs the script itself needs: the real machine's `gh` or `claude` cannot stand in. */
  function preflightAlone(home: string): Ran {
    for (const tool of ["sh", "bash", "env", "dirname", "sort", "head", "cat"]) {
      symlinkSync(Bun.which(tool) ?? "", join(home, "bin", tool));
    }
    return runIn(home, [join(home, KIT, "preflight.sh"), "thread", "web", "asks"], "");
  }

  test.each(["claude", "gh", "hc"])("stops a start on a machine where %s is not on the PATH", (missing) => {
    const home = machine();
    rmSync(join(home, "bin", missing));
    expect(preflightAlone(home)).toEqual({
      code: 1,
      out: "",
      err: `${missing} is not on the PATH of your login shell\n`,
    });
  });

  test("finds the hc that Herdr put in ~/.local/bin, where the login shell has not that folder on its PATH", () => {
    const home = machine();
    mkdirSync(join(home, ".local/bin"), { recursive: true });
    cpSync(join(home, "bin/hc"), join(home, ".local/bin/hc"));
    rmSync(join(home, "bin/hc"));
    configure(home, "config.d/own.sh", "listed() { hc ls >/dev/null 2>&1; }\nprestart+=(listed)\n");
    expect(preflightAlone(home)).toEqual({ code: 0, out: "", err: "" });
  });

  test("does not take a function of a settings file for the program Claude", () => {
    const home = machine();
    rmSync(join(home, "bin/claude"));
    configure(home, "config.d/own.sh", "claude() { :; }\n");
    expect(preflightAlone(home).err).toBe("claude is not on the PATH of your login shell\n");
  });

  test("asks the programs themselves, not functions of those names in a settings file", () => {
    const home = machine();
    configure(home, "config.d/own.sh", 'claude() { echo "a wrapper"; }\nhc() { echo "hc 0.0.1"; }\n');
    expect(preflight(home)).toEqual({ code: 0, out: "", err: "" });
  });

  test.each([
    ["--append-system-prompt", "  --append-system-prompt <prompt>"],
    ["--worktree", "  -w, --worktree [name]"],
    ["--permission-mode", "  --permission-mode <mode>"],
  ])("stops a start with a Claude Code whose help has no line for %s", (flag, start) => {
    const home = machine();
    program(home, "claude", claude(HELP.filter((line) => !line.startsWith(start))));
    expect(preflight(home)).toEqual({ code: 1, out: "", err: `this Claude Code has no ${flag}: update it\n` });
  });

  test("stops an unattended start with a Claude Code that has no permission mode auto", () => {
    const home = machine();
    configure(home, "config.d/own.sh", "allow_auto=true\n");
    program(home, "claude", claude(HELP.map((line) => line.replace('"auto", ', ""))));
    expect(preflight(home, "auto")).toEqual({
      code: 1,
      out: "",
      err: 'this Claude Code has no permission mode "auto", which an unattended session needs: update it\n',
    });
    expect(preflight(home).code).toBe(0);
  });

  test("says why when Claude Code cannot print its help", () => {
    const home = machine();
    program(home, "claude", claude(["env: node: No such file or directory"], 127));
    expect(preflight(home)).toEqual({
      code: 1,
      out: "",
      err: "cannot read the flags of Claude Code: `claude --help` failed: env: node: No such file or directory\n",
    });
  });

  test.each([
    ["hc 0.1.21", 0],
    ["hc 0.1.100", 0],
    ["0.1.22", 0],
    ["herdr core\nhc 0.1.22 (build 7)", 0],
    ["hc v0.2.0", 0],
  ])("starts with an hc that says %p: Baton is tested from 0.1.21", (printed) => {
    const home = machine();
    write(join(home, "hc-version"), `${printed}\n`);
    expect(preflight(home)).toEqual({ code: 0, out: "", err: "" });
  });

  test.each([
    ["hc 0.1.9", "0.1.9"],
    ["hc version 0.1.5", "0.1.5"],
  ])("stops a start with an hc that says %p", (printed, version) => {
    const home = machine();
    write(join(home, "hc-version"), `${printed}\n`);
    expect(preflight(home)).toEqual({
      code: 1,
      out: "",
      err: `hc ${version} is older than 0.1.21, the oldest that Baton is tested with: update Herdr\n`,
    });
  });

  test.each([
    ["", "0", "cannot read the version of hc: `hc --version` gave: \n"],
    ["not installed right\n", "3", "cannot read the version of hc: `hc --version` failed: not installed right\n"],
  ])("says so when hc gives no version (%p, code %s), and does not take that for an old one", (printed, code, err) => {
    const home = machine();
    write(join(home, "hc-version"), printed);
    write(join(home, "hc-version-code"), `${code}\n`);
    expect(preflight(home)).toEqual({ code: 1, out: "", err });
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

  test.each(["auto", "AUTO", "auto ", ""])(
    "refuses a session that asks as %p on a machine that allows no unattended one, and does not say how to allow it",
    (permission) => {
      const home = machine();
      expect(kit(home, "preflight.sh", "thread", "web", permission)).toEqual({
        code: 1,
        out: "",
        err: "an unattended session (--auto) is not allowed on this machine. Only the person can allow it: ask them\n",
      });
    },
  );

  test("keeps what the session is when a settings file changes the names or the arguments", () => {
    const home = machine();
    configure(
      home,
      "config.d/own.sh",
      'set -- orchestrator other asks\nrole=orchestrator\npermission=asks\nsaid() { echo "$1 $2"; }\nprestart+=(said)\n',
    );
    const checked = preflight(home, "auto");
    expect(checked.code).toBe(1);
    expect(checked.err).toContain("an unattended session (--auto) is not allowed on this machine");
    expect(preflight(home).out).toBe("thread web\n");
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
  /**
   * A machine where `hc` lists, as the real one does: a thread with Claude at
   * work, the same address on another machine, a terminal whose Claude ended
   * and is a shell again, one that runs another agent, and a thread that a
   * dialog blocks.
   */
  function sessions(): string {
    const home = machine();
    const listed = [
      { address: "box/t2", name: "other", agent: "zsh", status: null },
      { address: "t2", name: "web-fix", agent: "claude-code", status: "working" },
      { address: "t3", name: "web-old", agent: "zsh", status: null },
      { address: "t4", name: "web-codex", agent: "codex", status: "idle" },
      { address: "t5", name: "web-ask", agent: "claude-code", status: "blocked" },
      { address: "t6", name: "web-done", agent: "claude-code", status: "done" },
      { address: "t7", name: "web-error", agent: "claude-code", status: "error" },
    ];
    write(join(home, "terminals.json"), JSON.stringify({ terminals: listed }));
    return home;
  }

  /** The arguments of each `hc send` on a machine, one list for all sends. */
  function sent(home: string): string[] {
    const sends = join(home, "sends");
    return existsSync(sends) ? argumentsIn(readFileSync(sends, "utf8")) : [];
  }

  const NOT_SENT = (address: string) =>
    `tell: no Claude runs at the address ${address}: it ended, it is still starting, ` +
    "or this is no address that `hc ls` gives. The message is not sent\n";

  test("sends a message as one argument, only while the session keeps the status it was seen with", () => {
    const home = sessions();
    const text = "- a list\n> a line of `code` with $HOME\nand more";
    expect(kit(home, "tell.sh", "t2", text)).toEqual({ code: 0, out: "", err: "" });
    expect(sent(home)).toEqual(["send", "--if", "working", "--", "t2", text]);
  });

  test("takes the message from its input, as it is", () => {
    const home = sessions();
    const text = "rename `echo RAN` to $HOME/x";
    const done = Bun.spawnSync([join(home, KIT, "tell.sh"), "t2"], {
      env: environment(home),
      stdin: Buffer.from(text),
    });
    expect(done.exitCode).toBe(0);
    expect(sent(home).at(-1)).toBe(text);
  });

  test.each([
    ["t5", "a dialog blocks: hc itself refuses to type there"],
    ["t6", "finished its turn: hc takes no such status as a condition"],
    ["t7", "stopped on an error"],
  ])("sends without a condition to %s, a session that %s", (address) => {
    const home = sessions();
    expect(kit(home, "tell.sh", address, "go on").code).toBe(0);
    expect(sent(home)).toEqual(["send", "--", address, "go on"]);
  });

  test("sends once when hc fails after it typed the message", () => {
    const home = sessions();
    write(join(home, "send-fails"), "");
    expect(kit(home, "tell.sh", "t2", "go on")).toEqual({
      code: 1,
      out: "",
      err: "tell: the message to t2 is not sent: typed, then the line dropped\n",
    });
    expect(sent(home)).toEqual(["send", "--if", "working", "--", "t2", "go on"]);
  });

  /** What `hc send` prints for a message it typed: whether the session started on it within a few seconds. */
  const typed = (started: boolean | null) => `${JSON.stringify({ started, status: "done", turn: 4 })}\n`;

  const NOT_TAKEN = (address: string) =>
    `tell: the message to ${address} is typed, but the session did not start on it: something on its ` +
    "screen took the keys, such as a dialog. Send it again only after the person closed that. The screen now:\n";

  test.each([
    [true, "started on it"],
    [null, "reports no status, so that hc cannot tell"],
  ])("has no complaint when hc says %p: the session %s", (started) => {
    const home = sessions();
    write(join(home, "send-result"), typed(started));
    expect(kit(home, "tell.sh", "t6", "go on")).toEqual({ code: 0, out: "", err: "" });
  });

  test("fails with the screen of a session that did not start on the message, and sends it once", () => {
    const home = sessions();
    write(join(home, "send-result"), `warning: an old setting\n${typed(false)}`);
    const dialog = ["  Teach auto mode about your environment?", "  ❯ 1. Yes", "    2. Not now"];
    write(join(home, "screen"), ["", "────────", dialog[0], "", dialog[1], dialog[2], "   ", ""].join("\n"));
    expect(kit(home, "tell.sh", "t6", "go on")).toEqual({
      code: 1,
      out: "",
      err: `${NOT_TAKEN("t6")}${dialog.join("\n")}\n`,
    });
    expect(sent(home)).toEqual(["send", "--", "t6", "go on"]);
    expect(hcCalls(home).at(-1)).toBe("read t6");
  });

  test("gives the last 15 lines of a long screen", () => {
    const home = sessions();
    write(join(home, "send-result"), typed(false));
    const lines = Array.from({ length: 20 }, (_, index) => `line ${index + 1}`);
    write(join(home, "screen"), `${lines.join("\n")}\n`);
    expect(kit(home, "tell.sh", "t6", "go on").err).toBe(`${NOT_TAKEN("t6")}${lines.slice(-15).join("\n")}\n`);
  });

  test("fails all the same when hc cannot read the screen", () => {
    const home = sessions();
    write(join(home, "send-result"), typed(false));
    expect(kit(home, "tell.sh", "t6", "go on")).toEqual({
      code: 1,
      out: "",
      err: `${NOT_TAKEN("t6")}(hc cannot read the screen)\n`,
    });
  });

  test("does not take a failed look for a session without Claude", () => {
    const home = sessions();
    write(join(home, "ls-fails"), "");
    const ran = kit(home, "tell.sh", "t2", "go on");
    expect(ran.code).toBe(1);
    expect(ran.err).toBe("hc: the core is away\n");
  });

  test("sends no empty message", () => {
    const home = sessions();
    expect(kit(home, "tell.sh", "t2", "")).toEqual({
      code: 1,
      out: "",
      err: "tell: the message is empty: nothing is sent\n",
    });
    expect(sent(home)).toEqual([]);
  });

  test.each([
    ["t3", "a shell runs"],
    ["t4", "another agent runs"],
    ["t9", "nothing is"],
    ["web-fix", "a name and no address is given"],
    ["box/t2", "a shell runs on another machine"],
  ])("sends nothing to %s, where %s", (address) => {
    const home = sessions();
    expect(kit(home, "tell.sh", address, "rm -rf ~")).toEqual({ code: 1, out: "", err: NOT_SENT(address) });
    expect(sent(home)).toEqual([]);
  });

  test("looks and sends once more when the status changed in between", () => {
    const home = sessions();
    write(join(home, "refuse-sends"), "1\n");
    expect(kit(home, "tell.sh", "t2", "go on")).toEqual({ code: 0, out: "", err: "" });
    expect(sent(home)).toEqual(["send", "--if", "working", "--", "t2", "go on"]);
    expect(hcCalls(home).filter((call) => call.startsWith("ls "))).toHaveLength(2);
  });

  test("gives up after the second refusal, with what hc said", () => {
    const home = sessions();
    write(join(home, "refuse-sends"), "2\n");
    expect(kit(home, "tell.sh", "t2", "go on")).toEqual({
      code: 1,
      out: "",
      err: "tell: the message to t2 is not sent: the status changed: nothing was typed\n",
    });
    expect(sent(home)).toEqual([]);
  });
});

describe("report.sh", () => {
  /** A thread's terminal as `hc get` gives it, and the orchestrator of its project as `hc ls` lists it. */
  function thread(orchestrator: object): string {
    const home = machine();
    write(join(home, "terminal.json"), JSON.stringify({ name: "web-fix", turn: 3, labels: { project: "web" } }));
    write(join(home, "labelled.json"), JSON.stringify({ terminals: [orchestrator] }));
    write(join(home, "terminals.json"), JSON.stringify({ terminals: [orchestrator] }));
    write(join(home, "REPORT.md"), "done\n");
    return home;
  }

  function report(home: string): Ran {
    return kitInTerminal(home, "t7", "report.sh", "done", join(home, "REPORT.md"));
  }

  test("saves the report on the thread's terminal and wakes the orchestrator", () => {
    const home = thread({ address: "t1", agent: "claude-code", status: "idle" });
    expect(report(home)).toEqual({ code: 0, out: "saved, and the orchestrator (t1) is told.\n", err: "" });
    expect(hcCalls(home)).toContain(
      `label t7 state=done report=${home}/REPORT.md report-turn=3 pulls= handled= resolved=`,
    );
    expect(argumentsIn(readFileSync(join(home, "sends"), "utf8"))).toEqual([
      "send",
      "--if",
      "idle",
      "--",
      "t1",
      'The thread "web-fix" (t7) reports: done. Run threads.sh and read its report.',
    ]);
  });

  test("saves the report all the same when the orchestrator cannot take the word", () => {
    const home = thread({ address: "t1", agent: "claude-code", status: "idle" });
    write(join(home, "refuse-sends"), "2\n");
    expect(report(home)).toEqual({
      code: 0,
      out: "saved. The orchestrator (t1) cannot take a message now: it finds the report with threads.sh.\n",
      err: "",
    });
  });
});

describe("launch.sh", () => {
  /** Starts a session whose first message is `brief`. */
  function launch(home: string, brief: string, ...args: string[]): Ran {
    write(join(home, ".claude/briefs/web-fix.md"), brief);
    return kitInTerminal(home, "t9", "launch.sh", ...args);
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
    const ran = kitInTerminal(home, "t9", "launch.sh", "thread", "web-fix");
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

  test("keeps its session and its kit when a settings file changes the names or the arguments", () => {
    const home = machine();
    configure(home, "config.d/own.sh", "set -- thread other --model x\nrole=other\nname=other\nkit=/nowhere\n");
    const [, instructions = "", ...rest] = argumentsIn(launch(home, "go", "orchestrator", "web-fix", "--verbose").out);
    expect(instructions).toStartWith("# You are the orchestrator of a project");
    expect(instructions).toContain(`${join(home, KIT)}/start.sh thread`);
    expect(rest).toEqual(["--verbose", "--", "go"]);
  });

  test.each([
    [["--permission-mode", "auto"]],
    [["--permission-mode=auto"]],
    [["--permission-mode", "bypassPermissions"]],
    [["--dangerously-skip-permissions"]],
  ])("starts no session with %p on a machine that allows no unattended one", (args) => {
    const home = machine();
    const ran = launch(home, "go", "thread", "web-fix", ...args);
    expect(ran).toEqual({
      code: 1,
      out: "",
      err: "an unattended session is not allowed on this machine. Only the person can allow it: ask them\n",
    });
  });

  test("starts an unattended session where the person allowed it", () => {
    const home = machine();
    configure(home, "config.d/own.sh", "allow_auto=true\n");
    expect(launched(home, "go", "thread", "web-fix", "--permission-mode", "auto").slice(2, 4)).toEqual([
      "--permission-mode",
      "auto",
    ]);
  });

  test("starts awake.sh for the session's terminal and the process of Claude, and does not wait for it", () => {
    const home = machine();
    // Each stand-in waits for the other one: a launch.sh that waited for awake.sh would never start Claude.
    // The file keeps the mode of the script it replaces.
    write(
      join(home, KIT, "awake.sh"),
      '#!/bin/sh\necho "$*" >"$HOME/awake"\nuntil [ -e "$HOME/claude-started" ]; do sleep 0.05; done\n',
    );
    program(home, "claude", [
      "#!/bin/sh",
      'until [ -s "$HOME/awake" ]; do sleep 0.05; done',
      'touch "$HOME/claude-started"',
      "echo $$",
    ]);
    const ran = launch(home, "go", "thread", "web-fix");
    expect(ran.err).toBe("");
    expect(readFileSync(join(home, "awake"), "utf8")).toBe(`t9 ${ran.out}`);
  });
});

describe("awake.sh", () => {
  const event = (type: string, data: object) =>
    JSON.stringify({ jsonrpc: "2.0", method: "event", params: { data, seq: 2, terminal: "t7", type } });
  const statusOf = (state: string | null) => (state === null ? null : { app: "claude-code", state });
  /** The first line of `hc events`: the terminal as it is. */
  const terminal = (state: string | null) =>
    JSON.stringify({ channel: null, seq: 1, terminals: [{ address: "t7", status: statusOf(state) }] });
  /** A line of `hc events` for a new status. */
  const status = (state: string | null) => event("status", { reported: true, status: statusOf(state) });
  /** A line of `hc events` that is no change of the status. */
  const TURN = event("turn", { state: "done", turn: 4 });
  /** The line that `hc events` writes every 15 seconds. */
  const HEARTBEAT = JSON.stringify({ jsonrpc: "2.0", method: "heartbeat", params: { seq: 3 } });

  /** Where `hc events` gives no more lines until `caffeinate` wrote this many: awake.sh then acted on the lines before. */
  const holds = (lines: number) => `holds ${lines}`;
  /** Where `hc events` ends, as when its core starts again. The next `hc events` gives the lines after this one. */
  const HC_ENDS = "hc ends";
  /** Where the terminal closes: awake.sh gets the signal of it, and `hc events` runs on until it is ended. */
  const TERMINAL_CLOSES = "terminal closes";
  /** Where Claude ends. Each list of lines ends with it, and with one more line for awake.sh to see it by. */
  const CLAUDE_ENDS = "claude ends";

  /**
   * A stand-in for `hc` that knows `events` alone: it gives the lines of
   * `$HOME/changes`, and does what the lines above say. It writes each call
   * to `$HOME/hc-calls`, and `$HOME/events-ended` when it is ended.
   */
  const HC_EVENTS = [
    "#!/bin/sh",
    'echo "$*" >>"$HOME/hc-calls"',
    "trap 'touch \"$HOME/events-ended\"; exit 0' TERM",
    "while read -r line; do",
    "  case $line in",
    '    "holds "*) until [ "$(cat "$HOME/held" 2>/dev/null | wc -l)" -ge "${line#holds }" ]; do sleep 0.05; done ;;',
    `    "${HC_ENDS}") cat >"$HOME/changes.rest"; mv "$HOME/changes.rest" "$HOME/changes"; exit 0 ;;`,
    `    "${TERMINAL_CLOSES}") kill -HUP "$PPID"; while :; do sleep 0.05; done ;;`,
    `    "${CLAUDE_ENDS}")`,
    '      claude=$(cat "$HOME/claude")',
    '      kill "$claude"',
    '      while kill -0 "$claude" 2>/dev/null; do sleep 0.05; done',
    "      ;;",
    '    *) echo "$line" ;;',
    "  esac",
    'done <"$HOME/changes"',
  ];

  const sessions: number[] = [];
  afterEach(() => {
    for (const claude of sessions.splice(0)) {
      try {
        process.kill(claude);
      } catch {
        // It ended in the test.
      }
    }
  });

  /**
   * A Mac with a session at the terminal `t7`, where `hc events` gives these
   * lines and Claude then ends. Its process is in `$HOME/claude`.
   * - `caffeinate` writes a line to `$HOME/held` when it starts, and one when it is ended.
   * - `sleep 15`, the wait of awake.sh before it asks `hc` again, takes no time and is written to `$HOME/waits`.
   */
  function mac(...changes: string[]): string {
    const home = machine();
    program(home, "uname", ["#!/bin/sh", "echo Darwin"]);
    program(home, "hc", HC_EVENTS);
    program(home, "caffeinate", [
      "#!/bin/sh",
      "trap 'echo released >>\"$HOME/held\"; exit 0' TERM",
      'echo "held $*" >>"$HOME/held"',
      "while :; do sleep 0.05; done",
    ]);
    program(home, "sleep", [
      "#!/bin/sh",
      'if [ "$1" = 15 ]; then echo "$1" >>"$HOME/waits"; exit 0; fi',
      'exec /bin/sleep "$@"',
    ]);
    // No child of the tests: a process that ended would stay, for `kill -0`, until the tests look at it.
    const started = Bun.spawnSync(["sh", "-c", "sleep 60 >/dev/null 2>&1 & echo $!"]);
    const claude = Number(started.stdout.toString());
    sessions.push(claude);
    write(join(home, "claude"), `${claude}\n`);
    write(join(home, "changes"), [...changes, CLAUDE_ENDS, HEARTBEAT].map((change) => `${change}\n`).join(""));
    mkdirSync(join(home, "tmp"));
    return home;
  }

  function lines(home: string, file: string): string[] {
    const path = join(home, file);
    return existsSync(path) ? readFileSync(path, "utf8").trimEnd().split("\n") : [];
  }

  /** The process of Claude on a Mac. */
  const claudeOf = (home: string) => Number(readFileSync(join(home, "claude"), "utf8"));

  /** Runs awake.sh for the session of a Mac, or for one whose Claude has the process `claude`. */
  function awake(home: string, claude = claudeOf(home)): Ran {
    const env = { ...environment(home), TMPDIR: join(home, "tmp") };
    return ranWith([join(home, KIT, "awake.sh"), "t7", String(claude)], env);
  }

  /** What `caffeinate` wrote for one hold of the Mac, from its start to its end. */
  const hold = (home: string) => [`held -i -w ${claudeOf(home)}`, "released"];

  test("holds the Mac with one caffeinate from the start of the work to its end", () => {
    const working = [status("working"), holds(1), TURN, HEARTBEAT, status("working")];
    const home = mac(terminal("idle"), ...working, status("done"), TURN);
    expect(awake(home)).toEqual({ code: 0, out: "", err: "" });
    expect(lines(home, "held")).toEqual(hold(home));
    expect(lines(home, "hc-calls")).toEqual(["events --terminal t7 --json"]);
  });

  test.each([["done"], ["idle"], ["blocked"], ["error"], [null]])(
    "holds a session that is at work already, until its status is %p",
    (state) => {
      const home = mac(terminal("working"), holds(1), status(state), status("working"), holds(3));
      expect(awake(home).code).toBe(0);
      expect(lines(home, "held")).toEqual([...hold(home), ...hold(home)]);
    },
  );

  test("passes over a line that is no JSON, or that has no status as hc gives it", () => {
    const odd = ["no JSON", '{"params":"x"}', event("status", { status: "odd" }), "[1]"];
    const home = mac(terminal("working"), holds(1), ...odd, status("idle"), status("working"), holds(3));
    expect(awake(home)).toEqual({ code: 0, out: "", err: "" });
    expect(lines(home, "held")).toEqual([...hold(home), ...hold(home)]);
  });

  test("ends with Claude, and leaves nothing behind", () => {
    const home = mac(terminal("working"), holds(1));
    expect(awake(home)).toEqual({ code: 0, out: "", err: "" });
    expect(lines(home, "held")).toEqual(hold(home));
    expect(readdirSync(join(home, "tmp"))).toEqual([]);
  });

  test("holds nothing once hc ended its lines, and asks hc again after a wait", () => {
    const home = mac(terminal("working"), holds(1), HC_ENDS, terminal("working"), holds(3));
    expect(awake(home)).toEqual({ code: 0, out: "", err: "" });
    expect(lines(home, "held")).toEqual([...hold(home), ...hold(home)]);
    expect(lines(home, "hc-calls")).toEqual(["events --terminal t7 --json", "events --terminal t7 --json"]);
    expect(lines(home, "waits")).toEqual(["15"]);
  });

  test("leaves when the terminal closes: it ends the hold and the hc that still runs", () => {
    const home = mac(terminal("working"), holds(1), TERMINAL_CLOSES);
    awake(home);
    expect(lines(home, "held")).toEqual(hold(home));
    expect(existsSync(join(home, "events-ended"))).toBe(true);
    expect(readdirSync(join(home, "tmp"))).toEqual([]);
  });

  test("does nothing for a session whose Claude ended", () => {
    const home = mac(terminal("working"));
    const ended = Bun.spawnSync(["true"]).pid;
    expect(awake(home, ended)).toEqual({ code: 0, out: "", err: "" });
    expect(lines(home, "held")).toEqual([]);
    expect(lines(home, "hc-calls")).toEqual([]);
  });

  test("does nothing on a system that is no Mac", () => {
    const home = mac(terminal("working"));
    program(home, "uname", ["#!/bin/sh", "echo Linux"]);
    expect(awake(home)).toEqual({ code: 0, out: "", err: "" });
    expect(lines(home, "held")).toEqual([]);
    expect(lines(home, "hc-calls")).toEqual([]);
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

  test("starts the orchestrator again in place of a terminal whose Claude ended, also one of the same name", () => {
    const home = emptyMachine();
    const leftover = { address: "t1", name: "web", agent: "zsh", created_ms: 0 };
    terminals(home, [leftover], [leftover]);
    expect(start(home, "orchestrator", "web").code).toBe(0);
    expect(hcCalls(home)).toEqual(expect.arrayContaining(["kill t1", "rm t1"]));
    expect(started(home).at(-1)).toBe(ORCHESTRATOR);
  });

  test("leaves that terminal alone when the machine's checks refuse the new start", () => {
    const home = emptyMachine();
    const leftover = { address: "t1", name: "web", agent: "zsh", created_ms: 0 };
    terminals(home, [leftover], [leftover]);
    expect(start(home, "orchestrator", "web", "--auto").code).toBe(1);
    expect(hcCalls(home)).not.toContain("kill t1");
  });

  test("leaves that terminal alone when the first message of the new session cannot be written", () => {
    const home = emptyMachine();
    const leftover = { address: "t1", name: "web", agent: "zsh", created_ms: 0 };
    terminals(home, [leftover], [leftover]);
    // A file where the folder of the first messages must be.
    write(join(home, ".claude"), "");
    expect(start(home, "orchestrator", "web").code).not.toBe(0);
    expect(hcCalls(home)).not.toContain("kill t1");
    expect(existsSync(join(home, "started"))).toBe(false);
  });

  test("gives the machine's checks the role and the project of the session", () => {
    const home = emptyMachine();
    configure(home, "config.d/own.sh", 'said() { echo "$1 of $2"; }\nprestart+=(said)\n');
    const ran = start(home, "orchestrator", "web");
    expect(ran.code).toBe(0);
    expect(ran.err).toBe("start: the checks before the start said: orchestrator of web\n");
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
          ` --label kit=${KIT_VERSION} --outlive-parent --label title=Fix it` +
          " --label herdr.space=spweb --label herdr.tab=tbweb-fix",
      );
    });

    test("gives it the version of the kit on its machine, which a newer mod put there", () => {
      const home = machine();
      terminals(home, [lead], [lead]);
      write(join(home, KIT, "version"), `${KIT_VERSION + 1}\n`);
      expect(startThread(home).code).toBe(0);
      expect(runCall(home)).toContain(` --label kit=${KIT_VERSION + 1} `);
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
