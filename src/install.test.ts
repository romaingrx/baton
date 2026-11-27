import { afterEach, describe, expect, test } from "bun:test";
import {
  cpSync,
  existsSync,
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

const INSTALL = join(import.meta.dir, "../install.sh");

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function write(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/** A clone with two mods and one layout, and the folder of an app that started once. */
function setup(): { clone: string; app: string } {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "install-")));
  folders.push(root);
  const clone = join(root, "clone");
  mkdirSync(clone);
  cpSync(INSTALL, join(clone, "install.sh"));
  write(join(clone, "mods/projects/main.js"), "projects");
  write(join(clone, "mods/review/main.js"), "review");
  write(join(clone, "layouts/projects.json"), '{"shipped":true}');
  const app = join(root, "app");
  mkdirSync(app);
  return { clone, app };
}

interface Ran {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/** Runs the clone's install script. The `PATH` has no `herdr-app`, so no mod is checked. */
function install(clone: string, ...args: string[]): Ran {
  const done = Bun.spawnSync([join(clone, "install.sh"), ...args], { env: { PATH: "/usr/bin:/bin" } });
  return { code: done.exitCode, out: done.stdout.toString(), err: done.stderr.toString() };
}

describe("install.sh", () => {
  test("links each mod and copies each layout into an app that has none", () => {
    const { clone, app } = setup();
    const ran = install(clone, app);
    expect(ran.code).toBe(0);
    expect(ran.err).toBe("");
    expect(readlinkSync(join(app, "mods/projects"))).toBe(join(clone, "mods/projects"));
    expect(readlinkSync(join(app, "mods/review"))).toBe(join(clone, "mods/review"));
    expect(readFileSync(join(app, "layouts/projects.json"), "utf8")).toBe('{"shipped":true}');
    expect(ran.out).toContain(`To show it: herdr-app do layout.switch '{"name":"projects"}'`);
  });

  test("on a second run, reloads the mods and leaves the app's layout as it is", () => {
    const { clone, app } = setup();
    install(clone, app);
    write(join(app, "layouts/projects.json"), '{"mine":true}');
    expect(install(clone, app)).toEqual({
      code: 0,
      out: `reloaded ${app}/mods/projects\nreloaded ${app}/mods/review\n`,
      err: "",
    });
    expect(readFileSync(join(app, "layouts/projects.json"), "utf8")).toBe('{"mine":true}');
  });

  test("refuses an app folder that is not there", () => {
    const { clone, app } = setup();
    const ran = install(clone, join(app, "missing"));
    expect(ran.code).toBe(1);
    expect(ran.err).toContain("no Herdr app folder");
  });

  test.each([
    ["a folder that works", (target: string) => write(join(target, "main.js"), "other")],
    ["a folder that lost its files", (target: string) => mkdirSync(target, { recursive: true })],
    ["nothing", () => {}],
  ])("stops at a mod's link that leads to %s, and points it here with --relink", (_, make) => {
    const { clone, app } = setup();
    const target = join(dirname(app), "elsewhere/projects");
    make(target);
    mkdirSync(join(app, "mods"));
    symlinkSync(target, join(app, "mods/projects"));

    const refused = install(clone, app);
    expect(refused.code).toBe(1);
    expect(refused.err).toBe(
      `install: ${app}/mods/projects is a link to another folder: run this with --relink to point it to this clone\n`,
    );
    expect(readlinkSync(join(app, "mods/projects"))).toBe(target);

    expect(install(clone, "--relink", app).code).toBe(0);
    expect(readlinkSync(join(app, "mods/projects"))).toBe(join(clone, "mods/projects"));
    expect(readlinkSync(join(app, "mods/review"))).toBe(join(clone, "mods/review"));
  });

  test("never replaces a mod that is a folder of its own, also with --relink", () => {
    const { clone, app } = setup();
    write(join(app, "mods/projects/main.js"), "mine");
    const ran = install(clone, "--relink", app);
    expect(ran.code).toBe(1);
    expect(ran.err).toContain("is a folder of its own: move it away");
    expect(readFileSync(join(app, "mods/projects/main.js"), "utf8")).toBe("mine");
  });

  test("leaves a layout that is a link to nothing alone", () => {
    const { clone, app } = setup();
    const target = join(dirname(app), "nowhere.json");
    mkdirSync(join(app, "layouts"));
    symlinkSync(target, join(app, "layouts/projects.json"));
    expect(install(clone, app).code).toBe(0);
    expect(existsSync(target)).toBe(false);
  });

  test("says how to build a mod that has no bundle", () => {
    const { clone, app } = setup();
    rmSync(join(clone, "mods/review/main.js"));
    const ran = install(clone, app);
    expect(ran.code).toBe(1);
    expect(ran.err).toContain("mods/review/main.js is missing: build it with `bun install && bun run bundle`");
  });
});
