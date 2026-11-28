import { afterEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "../..");
const GIT = Bun.which("git") ?? "";

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

interface Ran {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/**
 * Runs a program on a machine. Its `PATH` holds the machine's own tools, then
 * the system's programs: git alone at first, so that no `herdr-app` and no
 * other bash of the real machine take part. Git reads no setting of the person.
 */
function run(home: string, command: string[]): Ran {
  const done = Bun.spawnSync(command, {
    env: {
      HOME: home,
      PATH: `${home}/tools:/usr/bin:/bin`,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "A",
      GIT_AUTHOR_EMAIL: "a@example.com",
      GIT_COMMITTER_NAME: "A",
      GIT_COMMITTER_EMAIL: "a@example.com",
    },
  });
  return { code: done.exitCode, out: done.stdout.toString(), err: done.stderr.toString() };
}

interface Machine {
  readonly home: string;
  /** The repository that the clone comes from. */
  readonly origin: string;
  readonly clone: string;
  /** Where the app has the mod. */
  readonly mod: string;
}

function tool(home: string, name: string, lines: readonly string[]): void {
  writeFileSync(join(home, "tools", name), `${lines.join("\n")}\n`);
  chmodSync(join(home, "tools", name), 0o755);
}

/** Runs git in a repository of the machine, and says that it worked. */
function git(machine: Pick<Machine, "home">, repository: string, ...args: string[]): string {
  const ran = run(machine.home, ["git", "-C", repository, ...args]);
  expect(ran).toMatchObject({ code: 0 });
  return ran.out.trim();
}

/** Makes a commit in origin whose mod is `content`. */
function commit(machine: Pick<Machine, "home" | "origin">, content: string): void {
  writeFileSync(join(machine.origin, "mods/projects/main.js"), content);
  git(machine, machine.origin, "add", "-A");
  git(machine, machine.origin, "commit", "--quiet", "-m", content);
}

/**
 * A repository of Baton with one mod and the releases `tags`, each on a commit
 * of its own, then a commit that no release has. The machine has a clone of it
 * and the folder of an app that started once.
 */
function setup(tags: readonly string[]): Machine {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "update-")));
  folders.push(home);
  mkdirSync(join(home, "tools"));
  symlinkSync(GIT, join(home, "tools/git"));
  const origin = join(home, "origin");
  mkdirSync(join(origin, "mods/projects"), { recursive: true });
  cpSync(join(ROOT, "install.sh"), join(origin, "install.sh"));
  cpSync(join(ROOT, "update.sh"), join(origin, "update.sh"));
  expect(run(home, ["git", "init", "--quiet", "--initial-branch", "main", origin]).code).toBe(0);
  const made = { home, origin };
  for (const tag of tags) {
    commit(made, `the mod of ${tag}`);
    git(made, origin, "tag", tag);
  }
  commit(made, "work that no release has yet");
  const clone = join(home, "clone");
  expect(run(home, ["git", "clone", "--quiet", origin, clone]).code).toBe(0);
  mkdirSync(join(home, ".config/herdr-app"), { recursive: true });
  return { home, origin, clone, mod: join(home, ".config/herdr-app/mods/projects") };
}

function update(machine: Machine): Ran {
  return run(machine.home, [join(machine.clone, "update.sh")]);
}

/** The mod that the app has, by what its bundle holds. */
function installed(machine: Machine): string {
  return readFileSync(join(machine.mod, "main.js"), "utf8");
}

describe("update.sh", () => {
  test("moves the clone to the newest release, by its number, and installs it", () => {
    const machine = setup(["v0.1.9", "v0.1.10", "v0.1.2"]);
    const ran = update(machine);
    expect(ran.err).toBe("");
    expect(ran.out).toEndWith("Baton is at v0.1.10\n");
    expect(installed(machine)).toBe("the mod of v0.1.10");
  });

  test.each(["v0.2.0-rc1", "vnext", "v0.2.0.beta"])("does not take the tag %s for a release", (trial) => {
    const machine = setup(["v0.1.0", trial]);
    expect(update(machine).out).toEndWith("Baton is at v0.1.0\n");
  });

  test("does not take a tag of the clone alone for a release", () => {
    const machine = setup(["v0.1.0"]);
    git(machine, machine.clone, "tag", "v9.0.0");
    expect(update(machine).out).toEndWith("Baton is at v0.1.0\n");
  });

  test("gets a release that came after the clone was made, and makes Herdr load it", () => {
    const machine = setup(["v0.1.0"]);
    update(machine);
    commit(machine, "the mod of v0.2.0");
    git(machine, machine.origin, "tag", "v0.2.0");
    expect(update(machine)).toEqual({ code: 0, out: `reloaded ${machine.mod}\nBaton is at v0.2.0\n`, err: "" });
    expect(installed(machine)).toBe("the mod of v0.2.0");
  });

  test("follows a release that origin moved to another commit", () => {
    const machine = setup(["v0.1.0"]);
    update(machine);
    commit(machine, "the mod of v0.1.0, made again");
    git(machine, machine.origin, "tag", "--force", "v0.1.0");
    expect(update(machine).code).toBe(0);
    expect(installed(machine)).toBe("the mod of v0.1.0, made again");
  });

  test("installs what the clone holds when Baton has no release yet", () => {
    const machine = setup([]);
    const ran = update(machine);
    expect(ran.code).toBe(0);
    expect(ran.out).toStartWith("Baton has no release yet: this clone stays as it is\n");
    expect(installed(machine)).toBe("work that no release has yet");
  });

  test("leaves a clone with a change to a file of Baton as it is, and names the file", () => {
    const machine = setup(["v0.1.0"]);
    writeFileSync(join(machine.clone, "mods/projects/main.js"), "my change");
    expect(update(machine)).toEqual({
      code: 1,
      out: "",
      err:
        "update: this clone has changes of its own: take them away, or keep them on a branch, first\n" +
        " M mods/projects/main.js\n",
    });
    expect(existsSync(machine.mod)).toBe(false);
  });

  test("is not stopped by a file that git does not track", () => {
    const machine = setup(["v0.1.0"]);
    writeFileSync(join(machine.clone, ".DS_Store"), "");
    expect(update(machine).out).toEndWith("Baton is at v0.1.0\n");
  });

  test("leaves a clone whose last commit is on no branch as it is", () => {
    const machine = setup(["v0.1.0"]);
    update(machine);
    writeFileSync(join(machine.clone, "mods/projects/main.js"), "my change");
    git(machine, machine.clone, "commit", "--quiet", "-am", "my change");
    const ran = update(machine);
    expect(ran.code).toBe(1);
    expect(ran.err).toBe(
      "update: this clone has a commit that is on no branch: keep it with `git branch <name>` first\n",
    );
    expect(installed(machine)).toBe("my change");
  });

  test("puts the clone back where it was when the release's install fails", () => {
    const machine = setup(["v0.1.0"]);
    tool(machine.home, "herdr-app", [
      "#!/bin/sh",
      'if [ "$1" = --version ]; then echo "herdr-app 0.1.18"; exit 0; fi',
      "exit 1",
    ]);
    const ran = update(machine);
    expect(ran.code).toBe(1);
    expect(ran.err).toEndWith("update: the install failed: this clone is where it was before\n");
    expect(ran.out).not.toContain("Baton is at");
    expect(git(machine, machine.clone, "symbolic-ref", "--short", "HEAD")).toBe("main");
    expect(existsSync(machine.mod)).toBe(false);
  });

  test("stops when git fails, and does not take that for a clean clone", () => {
    const machine = setup(["v0.1.0"]);
    rmSync(join(machine.home, "tools/git"));
    tool(machine.home, "git", ["#!/bin/sh", 'case " $* " in *" status "*) exit 128 ;; esac', `exec "${GIT}" "$@"`]);
    expect(update(machine).code).toBe(128);
    expect(existsSync(machine.mod)).toBe(false);
  });

  test("refuses to run through a link in another repository, which it would move", () => {
    const machine = setup(["v0.1.0"]);
    const other = join(machine.home, "other");
    expect(run(machine.home, ["git", "clone", "--quiet", machine.origin, other]).code).toBe(0);
    rmSync(join(other, "update.sh"));
    rmSync(join(other, "install.sh"));
    symlinkSync(join(machine.clone, "update.sh"), join(other, "update.sh"));
    const ran = run(machine.home, [join(other, "update.sh")]);
    expect(ran).toEqual({ code: 1, out: "", err: "update: run the update.sh of a clone of Baton, not a link to it\n" });
    expect(git(machine, other, "symbolic-ref", "--short", "HEAD")).toBe("main");
  });

  test("refuses to run as a copy of Baton inside another repository, which it would move", () => {
    const machine = setup(["v0.1.0"]);
    const other = join(machine.home, "other");
    expect(run(machine.home, ["git", "clone", "--quiet", machine.origin, other]).code).toBe(0);
    const copy = join(other, "vendor/baton");
    cpSync(machine.clone, copy, { recursive: true, filter: (path) => !path.endsWith(".git") });
    const ran = run(machine.home, [join(copy, "update.sh")]);
    expect(ran).toEqual({ code: 1, out: "", err: "update: run the update.sh of a clone of Baton, not a link to it\n" });
    expect(git(machine, other, "symbolic-ref", "--short", "HEAD")).toBe("main");
  });

  test("takes a clone whose path is typed in another case, where the disk lets it", () => {
    const machine = setup(["v0.1.0"]);
    const typed = machine.clone.replace(/clone$/, "CLONE");
    if (!existsSync(typed)) return;
    expect(run(machine.home, [join(typed, "update.sh")]).out).toEndWith("Baton is at v0.1.0\n");
  });
});
