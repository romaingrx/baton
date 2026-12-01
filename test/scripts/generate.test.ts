import { describe, expect, test } from "bun:test";
import { sameKey, writesText } from "@baton/kit/keys";
import { COMMANDS as PROJECT_COMMANDS } from "@baton/projects/model/commands";
import { COMMANDS as REVIEW_COMMANDS } from "@baton/review/model/commands";
import { current, made, withPalette, withPart } from "../../scripts/generate";

describe("the files made from the commands", () => {
  test("are in the repository as `bun run generate` writes them", () => {
    const files = made(current);
    if (!files.ok) throw new Error(files.error);
    expect(files.value.map((file) => file.path)).toEqual(["mods/projects/mod.json", "keys.json", "docs/guide.md"]);
    for (const file of files.value) expect(current(file.path)).toBe(file.text);
  });

  test("a part of a file is what is between its two marks: the rest of the file stays", () => {
    const text = "before\n<!-- made:keys by `bun run generate` -->\nold\n<!-- /made:keys -->\nafter\n";
    expect(withPart(text, { name: "keys", body: "new" })).toEqual({
      ok: true,
      value: "before\n<!-- made:keys by `bun run generate` -->\nnew\n<!-- /made:keys -->\nafter\n",
    });
  });

  test("a file without the marks of a part is a failure that names them", () => {
    const missing = withPart("no marks", { name: "keys", body: "new" });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error).toContain("made:keys");
  });

  test("only the palette of a mod.json is replaced: what else it says of the mod stays", () => {
    const text = JSON.stringify({ place: "none", focusable: true, palette: ["old"] });
    const made = withPalette(text, ["new"]);
    expect(made.ok && JSON.parse(made.value)).toEqual({ place: "none", focusable: true, palette: ["new"] });
    expect(withPalette("[]", []).ok).toBe(false);
    expect(withPalette("{ not json", []).ok).toBe(false);
  });
});

describe("the keys of the two mods", () => {
  test("do not meet: while a review is open, a key of the layout with Command is no key of the review", () => {
    const layout = PROJECT_COMMANDS.flatMap((command) => command.keys);
    const review = REVIEW_COMMANDS.flatMap((command) => command.keys).filter((key) => !writesText(key));
    const both = review.filter((key) => layout.some((other) => sameKey(other, key)));
    expect(both).toEqual([]);
  });
});
