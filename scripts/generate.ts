// Writes the files that are made from the commands of each mod: the palette
// of `mods/projects/mod.json`, the shipped `keys.json`, and the tables of keys
// in `docs/guide.md`. Run it with `bun run generate` after a change to a list
// of commands. A test fails while a file is not what this script writes.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { paletteOf, sectionOf, tableOf } from "../src/kit/commands";
import { isRecord, parseJson } from "../src/kit/parse";
import { fail, ok, type Result } from "../src/kit/result";
import { MOD } from "../src/projects/mod";
import {
  BOUND_COMMANDS,
  COMMANDS as PROJECT_COMMANDS,
  KEY_SECTION,
  PALETTE_GROUP,
  SCOPES as PROJECT_SCOPES,
} from "../src/projects/model/commands";
import { REVIEW } from "../src/review/mod";
import { COMMANDS as REVIEW_COMMANDS, SCOPES as REVIEW_SCOPES } from "../src/review/model/commands";

const ROOT = join(import.meta.dir, "..");

/** A file of the repository, by its path from the root, with the text it must hold. */
export interface Made {
  readonly path: string;
  readonly text: string;
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** A part of a file that this script writes: what is between its two marks. */
interface Part {
  readonly name: string;
  readonly body: string;
}

function marks(name: string): readonly [string, string] {
  return [`<!-- made:${name} by \`bun run generate\` -->`, `<!-- /made:${name} -->`];
}

/** The text with what is between the two marks of a part replaced by the part's body. */
export function withPart(text: string, part: Part): Result<string> {
  const [start, end] = marks(part.name);
  const from = text.indexOf(start);
  const to = text.indexOf(end);
  if (from < 0 || to < from) return fail(`the marks of "${part.name}" are missing: ${start} … ${end}`);
  return ok(`${text.slice(0, from + start.length)}\n${part.body}\n${text.slice(to)}`);
}

function withParts(text: string, parts: readonly Part[]): Result<string> {
  return parts.reduce<Result<string>>((made, part) => (made.ok ? withPart(made.value, part) : made), ok(text));
}

/** The text of a `mod.json` with its palette replaced: what else the file says of the mod stays. */
export function withPalette(text: string, palette: unknown): Result<string> {
  const read = parseJson(text);
  if (!read.ok) return read;
  return isRecord(read.value) ? ok(json({ ...read.value, palette })) : fail("the mod.json does not hold an object");
}

const GUIDE = "docs/guide.md";
const MOD_FILE = `mods/${MOD}/mod.json`;

/** Every file that is made from the commands, given how to read a file as it is now. */
export function made(read: (path: string) => string): Result<Made[]> {
  const tables = withParts(read(GUIDE), [
    { name: "project-keys", body: tableOf(MOD, PROJECT_COMMANDS, PROJECT_SCOPES) },
    { name: "review-keys", body: tableOf(REVIEW, REVIEW_COMMANDS, REVIEW_SCOPES) },
  ]);
  if (!tables.ok) return tables;
  const mod = withPalette(read(MOD_FILE), paletteOf(MOD, PALETTE_GROUP, BOUND_COMMANDS));
  if (!mod.ok) return mod;
  return ok([
    { path: MOD_FILE, text: mod.value },
    { path: "keys.json", text: json({ [KEY_SECTION]: sectionOf(MOD, BOUND_COMMANDS) }) },
    { path: GUIDE, text: tables.value },
  ]);
}

/** A file of the repository as it is now. */
export function current(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

if (import.meta.main) {
  const files = made(current);
  if (!files.ok) throw new Error(files.error);
  for (const file of files.value) writeFileSync(join(ROOT, file.path), file.text);
}
