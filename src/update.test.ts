import { afterEach, describe, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const ROOT = join(import.meta.dir, "..");

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

interface Ran {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/** The folder of the machine's git, then the system's programs: no `herdr-app`, so no mod is checked. */
const PATH = `${dirname(Bun.which("git") ?? "")}:/usr/bin:/bin`;

/** Runs a program with a home of its own, so that git reads no setting of the person. */
function run(home: string, command: string[]): Ran {
  const done = Bun.spawnSync(command, {
    env: {
      HOME: home,
      PATH,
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
}

/**
 * A repository of Baton with one mod, the releases `tags` in that order, and a
 * commit after the last one. The machine has a clone of it and the folder of
 * an app that started once.
 */
function setup(tags: readonly string[]): Machine {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "update-")));
  folders.push(home);
  const origin = join(home, "origin");
  mkdirSync(join(origin, "mods/projects"), { recursive: true });
  cpSync(join(ROOT, "install.sh"), join(origin, "install.sh"));
  cpSync(join(ROOT, "update.sh"), join(origin, "update.sh"));
  const git = (...args: string[]) => expect(run(home, ["git", "-C", origin, ...args]).code).toBe(0);
  const commit = (content: string) => {
    writeFileSync(join(origin, "mods/projects/main.js"), content);
    git("add", "-A");
    git("commit", "--quiet", "-m", content);
  };
  expect(run(home, ["git", "init", "--quiet", "--initial-branch", "main", origin]).code).toBe(0);
  for (const tag of tags) {
    commit(`the mod of ${tag}`);
    git("tag", tag);
  }
  commit("work that no release has yet");
  const clone = join(home, "clone");
  expect(run(home, ["git", "clone", "--quiet", origin, clone]).code).toBe(0);
  mkdirSync(join(home, ".config/herdr-app"), { recursive: true });
  return { home, origin, clone };
}

function update(machine: Machine): Ran {
  return run(machine.home, [join(machine.clone, "update.sh")]);
}

function installedMod(machine: Machine): string {
  return readFileSync(join(machine.home, ".config/herdr-app/mods/projects/main.js"), "utf8");
}

describe("update.sh", () => {
  test("moves the clone to the newest release, by its number, and installs it", () => {
    const machine = setup(["v0.1.9", "v0.1.10", "v0.1.2"]);
    const ran = update(machine);
    expect(ran.err).toBe("");
    expect(ran.out).toStartWith("Baton is at v0.1.10\n");
    expect(installedMod(machine)).toBe("the mod of v0.1.10");
  });

  test("finds a release that came after the clone was made", () => {
    const machine = setup(["v0.1.0"]);
    expect(run(machine.home, ["git", "-C", machine.origin, "tag", "v0.2.0"]).code).toBe(0);
    expect(update(machine).out).toStartWith("Baton is at v0.2.0\n");
    expect(installedMod(machine)).toBe("work that no release has yet");
  });

  test("leaves a clone with changes of its own as it is", () => {
    const machine = setup(["v0.1.0"]);
    writeFileSync(join(machine.clone, "mods/projects/main.js"), "my change");
    expect(update(machine)).toEqual({
      code: 1,
      out: "",
      err: "update: this clone has changes of its own: commit them or take them away first\n",
    });
    expect(existsSync(join(machine.home, ".config/herdr-app/mods"))).toBe(false);
  });

  test("says so when Baton has no release yet", () => {
    const ran = update(setup([]));
    expect(ran.code).toBe(1);
    expect(ran.err).toBe("update: Baton has no release yet: stay on main\n");
  });
});
