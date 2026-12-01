import { afterEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const INSTALL = join(import.meta.dir, "../../install.sh");

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function write(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

interface Machine {
  readonly home: string;
  /** A clone with two mods and one layout. */
  readonly clone: string;
  /** The folder of an app that started once. */
  readonly app: string;
}

function setup(): Machine {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "install-")));
  folders.push(home);
  const clone = join(home, "clone");
  mkdirSync(clone);
  cpSync(INSTALL, join(clone, "install.sh"));
  write(join(clone, "mods/projects/main.js"), "projects");
  write(join(clone, "mods/review/main.js"), "review");
  write(join(clone, "layouts/projects.json"), '{"shipped":true}');
  const app = join(home, ".config/herdr-app");
  mkdirSync(app, { recursive: true });
  return { home, clone, app };
}

/**
 * Puts a `herdr-app` on the machine's `PATH` that prints `version` for
 * `--version`, as the real one prints `herdr-app 0.1.18`, with a warning on
 * stderr that holds another number. It writes each check of a mod to `checks`
 * and ends it with `code`, the check of the mod `review` with `reviewCode`.
 */
function herdrApp(machine: Machine, code: number, version = "herdr-app 0.1.18", reviewCode = code): void {
  const lines = [
    "#!/bin/sh",
    `if [ "$1" = --version ]; then echo "warning: the settings of 0.0.1 are old" >&2; echo "${version}"; exit 0; fi`,
    'echo "$@" >>"$HOME/checks"',
    `case $2 in */review) exit ${reviewCode} ;; esac`,
    `exit ${code}`,
  ];
  write(join(machine.home, "bin/herdr-app"), `${lines.join("\n")}\n`);
  chmodSync(join(machine.home, "bin/herdr-app"), 0o755);
}

interface Ran {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/** Runs the clone's install script on the machine. */
function install(machine: Machine, ...options: string[]): Ran {
  const done = Bun.spawnSync([join(machine.clone, "install.sh"), ...options], {
    env: { HOME: machine.home, PATH: `${machine.home}/bin:/usr/bin:/bin` },
  });
  return { code: done.exitCode, out: done.stdout.toString(), err: done.stderr.toString() };
}

describe("install.sh", () => {
  test("links each mod and copies each layout into an app that has none", () => {
    const machine = setup();
    const { clone, app } = machine;
    const ran = install(machine);
    expect(ran.code).toBe(0);
    expect(ran.err).toBe("");
    expect(readlinkSync(join(app, "mods/projects"))).toBe(join(clone, "mods/projects"));
    expect(readlinkSync(join(app, "mods/review"))).toBe(join(clone, "mods/review"));
    expect(readFileSync(join(app, "layouts/projects.json"), "utf8")).toBe('{"shipped":true}');
    expect(ran.out).toContain(`To show it: herdr-app do layout.switch '{"name":"projects"}'`);
  });

  test("changes nothing on a second run: no mod is loaded again, and the app's layout stays", () => {
    const machine = setup();
    const { app } = machine;
    install(machine);
    herdrApp(machine, 0);
    write(join(app, "layouts/projects.json"), '{"mine":true}');
    const linked = lstatSync(join(app, "mods/projects")).mtimeMs;
    expect(install(machine)).toEqual({ code: 0, out: "", err: "" });
    expect(lstatSync(join(app, "mods/projects")).mtimeMs).toBe(linked);
    expect(readFileSync(join(app, "layouts/projects.json"), "utf8")).toBe('{"mine":true}');
    expect(existsSync(join(machine.home, "checks"))).toBe(false);
  });

  test("loads each mod again with --reload, once Herdr checked it in the clone", () => {
    const machine = setup();
    const { clone, app } = machine;
    install(machine);
    herdrApp(machine, 0);
    expect(install(machine, "--reload")).toEqual({
      code: 0,
      out: `reloaded ${app}/mods/projects\nreloaded ${app}/mods/review\n`,
      err: "",
    });
    expect(readFileSync(join(machine.home, "checks"), "utf8")).toBe(
      `check ${clone}/mods/projects\ncheck ${clone}/mods/review\n`,
    );
  });

  test("gives the app no mod when one of them fails Herdr's check", () => {
    const machine = setup();
    herdrApp(machine, 0, undefined, 1);
    expect(install(machine).code).toBe(1);
    expect(existsSync(join(machine.app, "mods"))).toBe(false);
  });

  test("loads no mod again when one of them fails Herdr's check", () => {
    const machine = setup();
    install(machine);
    herdrApp(machine, 0, undefined, 1);
    const linked = lstatSync(join(machine.app, "mods/projects")).mtimeMs;
    expect(install(machine, "--reload")).toMatchObject({ code: 1, out: "" });
    expect(lstatSync(join(machine.app, "mods/projects")).mtimeMs).toBe(linked);
  });

  test.each(["herdr-app 0.1.9", "herdr-app 0.1.17"])(
    "installs nothing into a Herdr app that says %p: the mods need 0.1.18",
    (printed) => {
      const machine = setup();
      herdrApp(machine, 0, printed);
      const version = printed.replace("herdr-app ", "");
      expect(install(machine)).toEqual({
        code: 1,
        out: "",
        err: `install: the Herdr app ${version} is older than 0.1.18, which the mods need: update Herdr\n`,
      });
      expect(existsSync(join(machine.app, "mods"))).toBe(false);
    },
  );

  test.each(["herdr-app 0.1.100", "herdr-app 0.2.0", "0.1.18", "Herdr\nherdr-app 0.1.19 (build 3)"])(
    "installs into a Herdr app that says %p",
    (printed) => {
      const machine = setup();
      herdrApp(machine, 0, printed);
      expect(install(machine).code).toBe(0);
      expect(existsSync(join(machine.app, "mods/projects"))).toBe(true);
    },
  );

  test("says so when the Herdr app gives no version, and does not take that for an old one", () => {
    const machine = setup();
    herdrApp(machine, 0, "");
    expect(install(machine)).toEqual({
      code: 1,
      out: "",
      err: "install: cannot read the version of the Herdr app: `herdr-app --version` gave: \n",
    });
  });

  test("installs into the folder that HERDR_APP_HOME names", () => {
    const machine = setup();
    const app = join(machine.home, "elsewhere");
    mkdirSync(app);
    const done = Bun.spawnSync([join(machine.clone, "install.sh")], {
      env: { HOME: machine.home, PATH: "/usr/bin:/bin", HERDR_APP_HOME: app },
    });
    expect(done.exitCode).toBe(0);
    expect(readlinkSync(join(app, "mods/projects"))).toBe(join(machine.clone, "mods/projects"));
    expect(existsSync(join(machine.app, "mods"))).toBe(false);
  });

  test("refuses to run through a link to the script, where it would find no mod", () => {
    const machine = setup();
    mkdirSync(join(machine.home, "links"));
    symlinkSync(join(machine.clone, "install.sh"), join(machine.home, "links/install.sh"));
    const done = Bun.spawnSync([join(machine.home, "links/install.sh")], {
      env: { HOME: machine.home, PATH: "/usr/bin:/bin" },
    });
    expect(done.exitCode).toBe(1);
    expect(done.stderr.toString()).toContain("run the install.sh of the clone, not a link to it");
  });

  test("refuses when the app has no folder yet", () => {
    const machine = setup();
    rmSync(machine.app, { recursive: true });
    const ran = install(machine);
    expect(ran.code).toBe(1);
    expect(ran.err).toContain("no Herdr app folder");
  });

  test.each([
    ["a folder that works", (target: string) => write(join(target, "main.js"), "other")],
    ["a folder that lost its files", (target: string) => mkdirSync(target, { recursive: true })],
    ["nothing", () => {}],
  ])("stops at a mod's link that leads to %s, and points it here with --relink", (_, make) => {
    const machine = setup();
    const { clone, app } = machine;
    const target = join(machine.home, "elsewhere/projects");
    make(target);
    mkdirSync(join(app, "mods"));
    symlinkSync(target, join(app, "mods/projects"));

    const refused = install(machine);
    expect(refused.code).toBe(1);
    expect(refused.err).toBe(
      `install: ${app}/mods/projects is a link to another folder: run this with --relink to point it to this clone\n`,
    );
    expect(readlinkSync(join(app, "mods/projects"))).toBe(target);

    expect(install(machine, "--relink").code).toBe(0);
    expect(readlinkSync(join(app, "mods/projects"))).toBe(join(clone, "mods/projects"));
    expect(readlinkSync(join(app, "mods/review"))).toBe(join(clone, "mods/review"));
  });

  test("never replaces a mod that is a folder of its own, also with --relink", () => {
    const machine = setup();
    write(join(machine.app, "mods/projects/main.js"), "mine");
    const ran = install(machine, "--relink");
    expect(ran.code).toBe(1);
    expect(ran.err).toContain("is a folder of its own: move it away");
    expect(readFileSync(join(machine.app, "mods/projects/main.js"), "utf8")).toBe("mine");
  });

  test("leaves a layout that is a link to nothing alone", () => {
    const machine = setup();
    const target = join(machine.home, "nowhere.json");
    mkdirSync(join(machine.app, "layouts"));
    symlinkSync(target, join(machine.app, "layouts/projects.json"));
    expect(install(machine).code).toBe(0);
    expect(existsSync(target)).toBe(false);
  });

  test("says how to build a mod that has no bundle", () => {
    const machine = setup();
    rmSync(join(machine.clone, "mods/review/main.js"));
    const ran = install(machine);
    expect(ran.code).toBe(1);
    expect(ran.err).toContain("mods/review/main.js is missing: build it with `bun install && bun run bundle`");
  });

  test("refuses an option it does not know", () => {
    expect(install(setup(), "/some/folder").code).toBe(2);
  });
});

describe("install.sh, for the keys", () => {
  const SHIPPED = { "layout:projects": { "cmd-j": "projects.next-waiting", "cmd-r": "projects.review" } };

  /** A machine whose clone ships keys, and whose app has the keys.json that `mine` gives, as it is. */
  function withKeys(mine: string | null): Machine & { readonly keys: string } {
    const machine = setup();
    write(join(machine.clone, "keys.json"), JSON.stringify(SHIPPED));
    const keys = join(machine.app, "keys.json");
    if (mine !== null) write(keys, mine);
    return { ...machine, keys };
  }

  function read(path: string): unknown {
    return JSON.parse(readFileSync(path, "utf8"));
  }

  test("adds the keys of the clone to the person's file, which keeps all it had", () => {
    const machine = withKeys(
      JSON.stringify({ global: { "cmd-t": "tab.new" }, terminal: { "cmd-c": "terminal.copy" } }),
    );
    const ran = install(machine);
    expect(ran.code).toBe(0);
    expect(read(machine.keys)).toEqual({
      global: { "cmd-t": "tab.new" },
      terminal: { "cmd-c": "terminal.copy" },
      ...SHIPPED,
    });
    expect(ran.out).toContain(`added these keys to ${machine.keys}:`);
    expect(ran.out).toContain("layout:projects  cmd-j  projects.next-waiting");
  });

  test("never changes a key that the person binds in that section", () => {
    const machine = withKeys(JSON.stringify({ "layout:projects": { "cmd-j": "tab.next", "cmd-1": "mine" } }));
    expect(install(machine).code).toBe(0);
    expect(read(machine.keys)).toEqual({
      "layout:projects": { "cmd-j": "tab.next", "cmd-1": "mine", "cmd-r": "projects.review" },
    });
  });

  test("gives no second key to a command that the person binds to a key, in any section", () => {
    const machine = withKeys(JSON.stringify({ global: { "cmd-y": "projects.review" } }));
    expect(install(machine).code).toBe(0);
    expect(read(machine.keys)).toEqual({
      global: { "cmd-y": "projects.review" },
      "layout:projects": { "cmd-j": "projects.next-waiting" },
    });
  });

  test("gives no second key to a command that the person binds with an object, as Herdr takes for arguments", () => {
    const mine = { global: { "cmd-y": { command: "projects.review", args: {} } } };
    const machine = withKeys(JSON.stringify(mine));
    expect(install(machine).code).toBe(0);
    expect(read(machine.keys)).toEqual({ ...mine, "layout:projects": { "cmd-j": "projects.next-waiting" } });
  });

  test("keeps the mode of the person's file", () => {
    const machine = withKeys("{}");
    chmodSync(machine.keys, 0o600);
    expect(install(machine).code).toBe(0);
    expect(read(machine.keys)).toEqual(SHIPPED);
    expect(lstatSync(machine.keys).mode & 0o777).toBe(0o600);
  });

  test("adds nothing on a second run, and leaves the file as it is to the letter", () => {
    const mine = `{"layout:projects":{"cmd-r":"projects.review",   "cmd-j":"projects.next-waiting"}}`;
    const machine = withKeys(mine);
    const ran = install(machine);
    expect(ran.code).toBe(0);
    expect(ran.out).not.toContain("keys");
    expect(readFileSync(machine.keys, "utf8")).toBe(mine);
    expect(existsSync(`${machine.keys}.new`)).toBe(false);
  });

  test("leaves a keys.json that is a link alone, and says where to add the keys", () => {
    const machine = withKeys(null);
    const kept = join(machine.home, "dotfiles/keys.json");
    write(kept, "{}");
    symlinkSync(kept, machine.keys);
    const ran = install(machine);
    expect(ran.code).toBe(0);
    expect(ran.out).toContain(`left ${machine.keys} alone, since it is a link`);
    expect(readFileSync(kept, "utf8")).toBe("{}");
    expect(lstatSync(machine.keys).isSymbolicLink()).toBe(true);
  });

  test("makes no keys.json for an app that has none: a file with these keys alone would have no other key", () => {
    const machine = withKeys(null);
    const ran = install(machine);
    expect(ran.code).toBe(0);
    expect(ran.out).toContain("added no key");
    expect(existsSync(machine.keys)).toBe(false);
  });

  test("leaves a file it cannot read alone, and still installs the mods", () => {
    // No JSON, no object, a section that is no object, an empty file, and two values where one is due.
    for (const mine of ["{ not json", "[]", `{"layout:projects":"all of them"}`, "", "{} {}"]) {
      const machine = withKeys(mine);
      const ran = install(machine);
      expect(ran.code).toBe(0);
      expect(ran.out).toContain(`left ${machine.keys} alone, since jq cannot read it`);
      expect(readFileSync(machine.keys, "utf8")).toBe(mine);
      expect(lstatSync(join(machine.app, "mods/projects")).isSymbolicLink()).toBe(true);
    }
  });
});
