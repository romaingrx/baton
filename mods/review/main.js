// src/mods/review.ts
import { View, div as div10 } from "gpui-kit";
import { checking, props } from "herdr";

// src/kit/result.ts
function ok(value) {
  return { ok: true, value };
}
function fail(error) {
  return { ok: false, error };
}
var DONE = ok(null);
function messageOf(thrown) {
  return thrown instanceof Error ? thrown.message : String(thrown);
}
async function attempt(work) {
  try {
    return ok(await work());
  } catch (thrown) {
    return fail(messageOf(thrown));
  }
}
function attemptSync(step) {
  try {
    return ok(step());
  } catch (thrown) {
    return fail(messageOf(thrown));
  }
}
function flat(nested) {
  return nested.ok ? nested.value : nested;
}
async function settle(step) {
  return flat(await attempt(async () => step()));
}

// src/kit/parse.ts
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function asRecord(value) {
  return isRecord(value) ? value : {};
}
function text(value) {
  return typeof value === "string" && value !== "" ? value : null;
}
function parseJson(json) {
  return attemptSync(() => JSON.parse(json));
}
function parseRecord(value, parseOne) {
  if (!isRecord(value))
    return {};
  const entries = Object.entries(value).map(([key, entry]) => [key, parseOne(entry)]);
  return Object.fromEntries(entries.filter((entry) => entry[1] !== undefined));
}

// src/review/dialog.ts
import { h_flex as h_flex8, InputState, TextareaState, v_flex as v_flex6, VirtualListScrollHandle } from "gpui-base";
import { closeOverlay, nextCommand } from "herdr";

// src/kit/keys.ts
var HELD = ["ctrl", "alt", "shift", "cmd"];
var HELD_SIGNS = { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘" };
var KEY_SIGNS = {
  enter: "↩",
  escape: "Esc",
  backspace: "⌫",
  tab: "⇥",
  space: "Space",
  up: "↑",
  down: "↓",
  left: "←",
  right: "→"
};
function chordOf(keys) {
  const cut = keys.endsWith("-") ? keys.length - 2 : keys.lastIndexOf("-");
  if (cut < 0)
    return { held: [], key: keys };
  return { held: keys.slice(0, cut).split("-"), key: keys.slice(cut + 1) };
}
function spelled(keys) {
  const { held, key } = chordOf(keys);
  const known = HELD.filter((name) => held.includes(name));
  const others = held.filter((name) => !known.includes(name)).sort();
  return [...known, ...others, key].join("-");
}
function sameKey(a, b) {
  return spelled(a) === spelled(b);
}
var NEVER_WRITES = /^(escape|f\d+)$/;
function writesText(keys) {
  const { held, key } = chordOf(keys);
  return !NEVER_WRITES.test(key) && held.every((name) => name === "shift");
}
function formatKey(keys) {
  const { held, key } = chordOf(keys);
  const signs = HELD.filter((name) => held.includes(name)).map((name) => HELD_SIGNS[name] ?? name);
  return `${signs.join("")}${KEY_SIGNS[key] ?? key.toUpperCase()}`;
}
function withKey(tip, keys) {
  return keys === null ? tip : `${tip} (${formatKey(keys)})`;
}
function pressIs(press, keys) {
  if (sameKey(press.keystroke, keys))
    return true;
  return keys.length === 1 && press.typed === keys && writesText(press.keystroke);
}

// src/kit/commands.ts
function actionOf(mod, id) {
  return `${mod}.${id}`;
}
function titleOf(commands, id) {
  return commands.find((command) => command.id === id)?.title ?? id;
}
function keyOf(commands, id) {
  return commands.find((command) => command.id === id)?.keys[0] ?? null;
}
function commandOn(commands, press, typing, scopes) {
  if (typing && writesText(press.keystroke))
    return null;
  const applies = (command) => scopes.includes(command.scope) && command.keys.some((keys) => pressIs(press, keys));
  return commands.find(applies) ?? null;
}
function familyRow(members, family) {
  const bound = members.flatMap((keys) => keys.slice(0, 1));
  const [first] = bound;
  const last = bound[bound.length - 1];
  if (first === undefined || last === undefined)
    return { keys: [], through: false, title: family };
  return bound.length > 1 ? { keys: [first, last], through: true, title: family } : { keys: [first], through: false, title: family };
}
function rowsOf(commands, keysOf) {
  return commands.flatMap((command) => {
    const { family } = command;
    if (family === undefined)
      return [{ keys: keysOf(command), through: false, title: command.title }];
    const members = commands.filter((other) => other.family === family);
    return members[0] === command ? [familyRow(members.map(keysOf), family)] : [];
  });
}
function keyGroups(commands, scopes, active, keysOf = (command) => command.keys) {
  return scopes.map((scope) => ({
    title: scope.title,
    live: active.includes(scope.id),
    rows: rowsOf(commands.filter((command) => command.scope === scope.id), keysOf)
  }));
}

// src/kit/notices.ts
import { notify } from "herdr";
function reportFailure(title, outcome) {
  if (!outcome.ok)
    notify({ title, body: outcome.error, level: "error" });
}

// src/kit/step.ts
function neighbor(items, from, step) {
  const count = items.length;
  const start = from ?? (step === 1 ? -1 : 0);
  return items[(start + step + count) % count];
}

// src/review/model/cursor.ts
function lineFrom(rows, from, step, stops) {
  for (let at = from;at >= 0 && at < rows.length; at += step) {
    const kind = rows[at]?.kind;
    if (kind === "line")
      return at;
    if (kind !== undefined && stops.includes(kind))
      return null;
  }
  return null;
}
function placeOf(rows, key) {
  const at = rows.findIndex((row) => row.key === key);
  return at < 0 ? null : at;
}
function lineAt(rows, key) {
  const row = rows.find((candidate) => candidate.key === key);
  return row?.kind === "line" ? row : null;
}
function cursorAt(rows, at) {
  const key = at === null ? undefined : rows[at]?.key;
  return key === undefined ? null : { pivot: key, head: key };
}
function cursorFrom(rows, from) {
  return cursorAt(rows, lineFrom(rows, from, 1, []));
}
function cursorInFile(rows, head) {
  return cursorAt(rows, lineFrom(rows, head + 1, 1, ["file"]));
}
function moved(rows, cursor, step, top) {
  const head = cursor ? placeOf(rows, cursor.head) : null;
  if (head === null)
    return cursorFrom(rows, top);
  return cursorAt(rows, lineFrom(rows, head + step, step, []) ?? head);
}
function stretched(rows, cursor, step) {
  const head = placeOf(rows, cursor.head);
  const next = head === null ? null : lineFrom(rows, head + step, step, ["file"]);
  const key = next === null ? undefined : rows[next]?.key;
  const pivot = placeOf(rows, cursor.pivot) === null ? cursor.head : cursor.pivot;
  return key === undefined ? { ...cursor, pivot } : { pivot, head: key };
}
function headPlace(rows, cursor) {
  return cursor ? placeOf(rows, cursor.head) : null;
}
function pickedKeys(rows, cursor) {
  const pivot = cursor ? placeOf(rows, cursor.pivot) : null;
  const head = headPlace(rows, cursor);
  if (pivot === null || head === null)
    return [];
  return rows.slice(Math.min(pivot, head), Math.max(pivot, head) + 1).filter((row) => row.kind === "line").map((row) => row.key);
}
function pickedEnds(rows, cursor) {
  const pivot = cursor ? lineAt(rows, cursor.pivot) : null;
  const head = cursor ? lineAt(rows, cursor.head) : null;
  return pivot && head ? { pivot, head } : null;
}

// src/kit/text.ts
function count(amount, noun) {
  return `${amount} ${noun}${amount === 1 ? "" : "s"}`;
}

// src/review/model/draft.ts
var NO_DRAFT = { note: "", comments: [] };
function anchorKey(anchor) {
  return `${anchor.side}:${anchor.line}:${anchor.path}`;
}
function anchorOf(path, line) {
  return line.now === null ? { path, side: "old", line: line.old ?? 0 } : { path, side: "new", line: line.now };
}
function isSide(value) {
  return value === "old" || value === "new";
}
function parseMark(value) {
  if (!isRecord(value) || !isSide(value.side) || typeof value.line !== "number")
    return null;
  return { side: value.side, line: value.line };
}
function parsePosting(value) {
  return value === "due" || value === "done" ? value : "none";
}
function parseAbout(value) {
  if (!isRecord(value))
    return null;
  const author = text(value.author);
  const url = text(value.url);
  const discussion = text(value.discussion);
  if (!author || !url || !discussion)
    return null;
  return { author, url, discussion, post: parsePosting(value.post) };
}
function parseComment(value) {
  if (!isRecord(value))
    return null;
  const path = text(value.path);
  const body = text(value.body);
  const last = parseMark(value);
  if (!path || !body || !last || typeof value.code !== "string")
    return null;
  const start = parseMark(value.start);
  return { path, ...last, start, code: value.code, body, about: parseAbout(value.about) };
}
function parseDraft(value) {
  if (!isRecord(value))
    return NO_DRAFT;
  const comments = Array.isArray(value.comments) ? value.comments.map(parseComment) : [];
  return {
    note: typeof value.note === "string" ? value.note : "",
    comments: comments.filter((comment) => comment !== null)
  };
}
function isEmpty(draft) {
  return draft.comments.length === 0 && draft.note.trim() === "";
}
function parseDrafts(value) {
  return parseRecord(value, (stored) => {
    const draft = parseDraft(stored);
    return isEmpty(draft) ? undefined : draft;
  });
}
function withDraft(drafts, thread, draft) {
  const kept = Object.entries({ ...drafts, [thread]: draft });
  return Object.fromEntries(kept.filter(([, value]) => !isEmpty(value)));
}
function commentAt(draft, anchor) {
  const key = anchorKey(anchor);
  return draft.comments.find((comment) => anchorKey(comment) === key);
}
function withoutComment(draft, anchor) {
  const key = anchorKey(anchor);
  return { ...draft, comments: draft.comments.filter((comment) => anchorKey(comment) !== key) };
}
function withComment(draft, span, written) {
  const rest = withoutComment(draft, span);
  const { path, side, line, start } = span;
  const body = written.body.trim();
  return body ? { ...rest, comments: [...rest.comments, { path, side, line, start, ...written, body }] } : rest;
}
function withNote(draft, note) {
  return { ...draft, note };
}
function duePosts(draft) {
  return draft.comments.filter((comment) => comment.about?.post === "due");
}
function withPosted(draft, anchor) {
  const key = anchorKey(anchor);
  const posted = (comment) => anchorKey(comment) === key && comment.about ? { ...comment, about: { ...comment.about, post: "done" } } : comment;
  return { ...draft, comments: draft.comments.map(posted) };
}
function inOrder(comments, paths) {
  const place = (comment) => {
    const index = paths.indexOf(comment.path);
    return index < 0 ? paths.length : index;
  };
  return [...comments].sort((a, b) => place(a) - place(b) || a.path.localeCompare(b.path) || a.line - b.line || a.side.localeCompare(b.side));
}
var INDENT = "   ";
function indent(text) {
  return text.split(`
`).map((line) => line ? INDENT + line : "").join(`
`);
}
function linesOf(span) {
  return span.start ? `${span.start.line}-${span.line}` : String(span.line);
}
function quoted(code) {
  if (!code.trim())
    return [];
  return [
    indent(code.split(`
`).map((line) => `> ${line.trim()}`).join(`
`))
  ];
}
function answerText(about) {
  const posted = about.post === "done" ? ", where this answer is posted too" : "";
  return `In answer to @${about.author} on GitHub (${about.url})${posted}:`;
}
function commentText(comment, index) {
  const removed = comment.side === "old" ? " (a line the branch removes)" : "";
  const answers = comment.about ? [indent(answerText(comment.about))] : [];
  return [
    `${index + 1}. ${comment.path}:${linesOf(comment)}${removed}`,
    ...quoted(comment.code),
    ...answers,
    indent(comment.body)
  ].join(`
`);
}
function draftKey(terminal, layer) {
  return layer ? `${terminal}#${layer.number}` : terminal;
}
function reviewMessage(draft, paths, layer) {
  const comments = inOrder(draft.comments, paths);
  const what = layer ? `pull request #${layer.number} (${layer.url})` : "your branch";
  const head = comments.length ? `Review of ${what}: ${count(comments.length, "comment")}.` : `Review of ${what}.`;
  const note = draft.note.trim();
  return [head, ...note ? [note] : [], ...comments.map(commentText)].join(`

`);
}

// src/review/model/rows.ts
var MAX_LINES = 5000;
var MAX_REMARK_LINES = 12;
var TAB = 4;
function untab(text) {
  if (!text.includes("\t"))
    return text;
  const parts = text.split("\t");
  const last = parts.pop() ?? "";
  let padded = "";
  for (const part of parts) {
    padded += part;
    padded += " ".repeat(TAB - padded.length % TAB);
  }
  return padded + last;
}
function wrapLine(line, columns) {
  const lines = [];
  let rest = line;
  while (rest.length > columns) {
    const space = rest.lastIndexOf(" ", columns);
    const cut = space > 0 ? space : columns;
    lines.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  return [...lines, rest];
}
function wrap(text, columns) {
  const width = Math.max(1, Math.floor(columns));
  return text.split(`
`).flatMap((line) => wrapLine(untab(line), width));
}
function gone(path) {
  return { path, from: null, change: "modified", binary: false, hunks: [], added: 0, removed: 0 };
}
function reviewFiles(files, comments, discussions) {
  const entry = (file, isGone) => ({
    file,
    comments: comments.filter((comment) => comment.path === file.path),
    discussions: discussions.filter((discussion) => discussion.path === file.path),
    gone: isGone
  });
  const changed = new Set(files.map((file) => file.path));
  const spoken = [...comments, ...discussions].map((anchor) => anchor.path);
  const left = [...new Set(spoken)].filter((path) => !changed.has(path));
  return [...files.map((file) => entry(file, false)), ...left.map((path) => entry(gone(path), true))];
}
function lineKey(anchor) {
  return `line:${anchorKey(anchor)}`;
}
function body(text, columns) {
  return wrap(text, columns).map((line) => ({ text: line, head: false }));
}
function whereLine(anchor, stale) {
  return stale ? [{ text: `Line ${anchor.line}, which is not in the diff:`, head: true }] : [];
}
var POSTING = {
  none: null,
  due: "A reply on GitHub too, when you send the review:",
  done: "Posted on GitHub:"
};
function postingLine(comment) {
  const text = POSTING[comment.about?.post ?? "none"];
  return text ? [{ text, head: true }] : [];
}
function commentCard(comment, columns, stale) {
  const lines = [...whereLine(comment, stale), ...postingLine(comment), ...body(comment.body, columns)];
  return { kind: "card", key: `comment:${anchorKey(comment)}`, anchor: comment, from: "draft", lines, stale };
}
function remarkLines(remark, columns) {
  const lines = body(remark.body.trim(), columns);
  const cut = lines.length > MAX_REMARK_LINES ? [{ text: "…", head: false }] : [];
  return [{ text: `@${remark.author} on GitHub`, head: true }, ...lines.slice(0, MAX_REMARK_LINES), ...cut];
}
function discussionCard(discussion, index, columns, stale) {
  const span = discussion.start && !stale ? [{ text: `On lines ${linesOf(discussion)}:`, head: true }] : [];
  const lines = [
    ...whereLine(discussion, stale),
    ...span,
    ...discussion.remarks.flatMap((remark) => remarkLines(remark, columns))
  ];
  return {
    kind: "card",
    key: `discussion:${discussion.path}:${index}`,
    anchor: discussion,
    from: "github",
    lines,
    stale
  };
}
function unchangedBefore(hunks) {
  let next = 1;
  return hunks.map((hunk) => {
    const { start, size } = hunk.now;
    const first = size === 0 ? start + 1 : start;
    const gap = Math.max(0, first - next);
    next = first + size;
    return gap;
  });
}
function emptyText(entry) {
  if (entry.gone)
    return "This file is no longer in the diff.";
  if (entry.file.binary)
    return "A binary file: it has no text to show.";
  return entry.file.hunks.length === 0 ? "No line of this file changed." : null;
}
function cardsOf(entry, columns, stale) {
  const cards = new Map;
  const add = (anchor, card) => {
    const key = anchorKey(anchor);
    cards.set(key, [...cards.get(key) ?? [], card]);
  };
  entry.discussions.forEach((discussion, index) => add(discussion, discussionCard(discussion, index, columns, stale)));
  for (const comment of entry.comments)
    add(comment, commentCard(comment, columns, stale));
  return cards;
}
function staleCards(entry, columns) {
  const { file } = entry;
  const lines = file.hunks.flatMap((hunk) => hunk.lines);
  const shown = new Set(lines.map((line) => anchorKey(anchorOf(file.path, line))));
  return [...cardsOf(entry, columns, true)].filter(([key]) => !shown.has(key)).flatMap(([, cards]) => cards);
}
function gapRows(path, index, gap) {
  if (gap <= 0)
    return [];
  return [{ kind: "hunk", key: `hunk:${path}:${index}`, text: count(gap, "unchanged line") }];
}
function linesWithCards(path, lines, cards) {
  return lines.flatMap((line) => {
    const anchor = anchorOf(path, line);
    const under = cards.get(anchorKey(anchor)) ?? [];
    const mark = { commented: false, discussed: false };
    return [{ kind: "line", key: lineKey(anchor), anchor, line, text: untab(line.text), ...mark }, ...under];
  });
}
function hunkRows(file, cards) {
  const gaps = unchangedBefore(file.hunks);
  const rows = [];
  let drawn = 0;
  for (const [index, hunk] of file.hunks.entries()) {
    if (drawn >= MAX_LINES)
      break;
    rows.push(gapRows(file.path, index, gaps[index] ?? 0));
    rows.push(linesWithCards(file.path, hunk.lines.slice(0, MAX_LINES - drawn), cards));
    drawn += hunk.lines.length;
  }
  return rows.flat();
}
function cutNote(file) {
  const lines = file.hunks.reduce((sum, hunk) => sum + hunk.lines.length, 0);
  if (lines <= MAX_LINES)
    return [];
  const text = `This diff is long: only its first ${MAX_LINES} lines show.`;
  return [{ kind: "note", key: `note:cut:${file.path}`, text }];
}
function marked(rows, entry) {
  const covered = (spans) => new Set(spans.flatMap((span) => spanRows(rows, span).map((row) => row.key)));
  const commented = covered(entry.comments);
  const discussed = covered(entry.discussions);
  return rows.map((row) => row.kind === "line" ? { ...row, commented: commented.has(row.key), discussed: discussed.has(row.key) } : row);
}
function fileRows(entry, columns) {
  const { file } = entry;
  const stale = staleCards(entry, columns);
  const empty = emptyText(entry);
  if (empty)
    return [...stale, { kind: "note", key: `note:empty:${file.path}`, text: empty }];
  const cards = cardsOf(entry, columns, false);
  return marked([...stale, ...hunkRows(file, cards), ...cutNote(file)], entry);
}
function lineRows(rows) {
  return rows.filter((row) => row.kind === "line");
}
function spanRows(rows, span) {
  const lines = lineRows(rows);
  const last = lines.findIndex((row) => row.key === lineKey(span));
  if (last < 0)
    return [];
  const from = span.start ? lineKey({ path: span.path, ...span.start }) : null;
  const first = lines.findIndex((row) => row.key === from);
  return lines.slice(first < 0 || first > last ? last : first, last + 1);
}
function spanBetween(rows, a, b) {
  const lines = lineRows(rows);
  const at = (anchor) => lines.findIndex((row) => row.key === lineKey(anchor));
  const [first, last] = at(a) <= at(b) ? [a, b] : [b, a];
  const start = anchorKey(first) === anchorKey(last) ? null : { side: first.side, line: first.line };
  return { path: last.path, side: last.side, line: last.line, start };
}
var MAX_QUOTE = 12;
function quoteOf(lines) {
  const texts = lines.slice(0, MAX_QUOTE).map((row) => row.line.text);
  return [...texts, ...lines.length > MAX_QUOTE ? ["…"] : []].join(`
`);
}
function widest(rows) {
  return rows.reduce((longest, row) => row.kind === "line" ? Math.max(longest, row.text.length) : longest, 0);
}
function fileKey(path) {
  return `file:${path}`;
}

// src/review/model/layout.ts
function builtFrom(entry, columns, edition) {
  const said = entry.comments.map((comment) => `${anchorKey(comment)} ${comment.start?.line} ${comment.about?.post} ${comment.body}`);
  const cards = said.length + entry.discussions.length > 0;
  return JSON.stringify([edition, cards ? columns : null, said, entry.discussions.length]);
}
function buildFile(entry, columns, edition) {
  const rows = fileRows(entry, columns);
  return { signature: builtFrom(entry, columns, edition), rows, widest: widest(rows) };
}
function staleFiles(files, built, columns, edition) {
  return files.filter((entry) => built.get(entry.file.path)?.signature !== builtFrom(entry, columns, edition));
}
function listOf(files, built, heightOf) {
  const rows = [];
  const heights = [];
  const tops = [];
  const starts = [];
  let longest = 0;
  let top = 0;
  const add = (row) => {
    const height = heightOf(row);
    rows.push(row);
    heights.push(height);
    tops.push(top);
    top += height;
  };
  for (const entry of files) {
    const own = built.get(entry.file.path);
    starts.push({ path: entry.file.path, top });
    add({ kind: "file", key: fileKey(entry.file.path), entry });
    for (const row of own?.rows ?? [])
      add(row);
    longest = Math.max(longest, own?.widest ?? 0);
  }
  return { rows, heights, tops, starts, widest: longest };
}
function fileAt(starts, scrolled) {
  const [first] = starts;
  if (!first)
    return null;
  const over = starts.filter((start) => start.top <= scrolled);
  return (over[over.length - 1] ?? first).path;
}
function rowToReveal(tops, heights, head, scrolled, screen) {
  const top = tops[head] ?? 0;
  if (top <= scrolled)
    return head;
  const fits = (row) => (tops[row] ?? 0) + (heights[row] ?? 0) <= top + screen;
  let last = head;
  while (last + 1 < tops.length && fits(last + 1))
    last++;
  return last;
}
function rowUnder(tops, point) {
  const at = tops.findIndex((top) => top >= point);
  return at < 0 ? Math.max(tops.length - 1, 0) : at;
}
function rowToShow(tops, heights, row, scrolled, screen, covered) {
  const top = tops[row] ?? 0;
  if (top < scrolled + covered) {
    let first = row;
    while (first > 0 && top - (tops[first] ?? 0) < covered)
      first--;
    return first;
  }
  return top + (heights[row] ?? 0) > scrolled + screen ? row : null;
}

// src/review/cursor.ts
class DiffCursor {
  scroll;
  at = null;
  constructor(scroll) {
    this.scroll = scroll;
  }
  set(key) {
    this.at = { pivot: key, head: key };
  }
  clear() {
    this.at = null;
  }
  move(list, step) {
    const top = rowUnder(list.tops, this.scroll.offset().y + this.covered(list));
    this.at = moved(list.rows, this.at, step, top);
    this.show(list);
  }
  stretch(list, step) {
    if (!this.at) {
      this.move(list, step);
      return;
    }
    this.at = stretched(list.rows, this.at, step);
    this.show(list);
  }
  toFile(list, path) {
    const head = list.rows.findIndex((row) => row.key === fileKey(path));
    this.at = head < 0 ? null : cursorInFile(list.rows, head);
  }
  picked(rows) {
    return pickedKeys(rows, this.at);
  }
  ends(rows) {
    return pickedEnds(rows, this.at);
  }
  covered(list) {
    return list.heights[0] ?? 0;
  }
  show(list) {
    const row = headPlace(list.rows, this.at);
    if (row === null)
      return;
    const scrolled = this.scroll.offset().y;
    const screen = this.scroll.viewport_size().height;
    const ask = rowToShow(list.tops, list.heights, row, scrolled, screen, this.covered(list));
    if (ask !== null)
      this.scroll.scroll_to_item(ask, "top");
  }
}

// src/review/mod.ts
var REVIEW = "review";

// src/review/model/commands.ts
var SCOPES = [
  { id: "diff", title: "On the diff" },
  { id: "comment", title: "In a comment" },
  { id: "note", title: "In the note on the branch" },
  { id: "anywhere", title: "Anywhere in the review" }
];
var LIST = [
  { id: "next-line", title: "Next line", keys: ["j", "down"], scope: "diff" },
  { id: "prev-line", title: "Previous line", keys: ["k", "up"], scope: "diff" },
  {
    id: "more-below",
    title: "Take the next line too, for a comment on several lines",
    keys: ["shift-j", "shift-down"],
    scope: "diff"
  },
  { id: "more-above", title: "Take the line above too", keys: ["shift-k", "shift-up"], scope: "diff" },
  { id: "next-file", title: "Next file", keys: ["]"], scope: "diff" },
  { id: "prev-file", title: "Previous file", keys: ["["], scope: "diff" },
  {
    id: "comment",
    title: "Write a comment on the lines, or go back to the one that is open",
    keys: ["enter", "c"],
    scope: "diff"
  },
  { id: "next-pull", title: "Next pull request of the stack", keys: ["}"], scope: "diff" },
  { id: "prev-pull", title: "Previous pull request of the stack", keys: ["{"], scope: "diff" },
  { id: "filter", title: "Filter the files", keys: ["/"], scope: "diff" },
  { id: "note", title: "Write a word on the whole branch", keys: ["m"], scope: "diff" },
  { id: "refresh", title: "Read the diff again", keys: ["r"], scope: "diff" },
  { id: "keys", title: "Show these keys, or hide them", keys: ["?"], scope: "diff" },
  { id: "close", title: "Close the review. The draft stays", keys: ["q"], scope: "diff" },
  {
    id: "keep",
    title: "Keep the comment. An answer goes where it went before: to the thread only, unless you chose GitHub",
    keys: ["cmd-enter"],
    scope: "comment"
  },
  { id: "reply", title: "Keep the answer as a reply on GitHub", keys: ["cmd-g"], scope: "comment" },
  { id: "delete", title: "Delete the open comment", keys: ["cmd-shift-backspace"], scope: "comment" },
  { id: "send", title: "Send the review to the thread", keys: ["cmd-enter"], scope: "note" },
  {
    id: "back",
    title: "Close the comment and keep what is typed, else leave the field, else hide these keys, else close the review",
    keys: ["escape"],
    scope: "anywhere"
  }
];
var COMMANDS = LIST;
function scopesAt(where) {
  if (where.typingIn === "note")
    return ["note", "anywhere"];
  if (where.commenting)
    return where.typingIn === null ? ["comment", "diff", "anywhere"] : ["comment", "anywhere"];
  return where.typingIn === null ? ["diff", "anywhere"] : ["anywhere"];
}
function commandNamed(name) {
  return COMMANDS.find((command) => command.id === name)?.id ?? null;
}
function tipOf(command) {
  return withKey(titleOf(COMMANDS, command), keyOf(COMMANDS, command));
}

// src/review/model/diff.ts
var USUAL_BASES = ["origin/HEAD", "origin/main", "origin/master", "main", "master"];
function baseRefs(pullBase) {
  const named = pullBase ? [`origin/${pullBase}`, pullBase] : [];
  return [...new Set([...named, ...USUAL_BASES])];
}
function reviewRange(layer, branch) {
  const tip = layer && layer.head !== branch ? layer.head : null;
  return { bases: baseRefs(layer?.base ?? null), tip };
}
function rangeLabel(layer, branch, base) {
  if (base === undefined)
    return null;
  return `${reviewRange(layer, branch).tip ?? branch} → ${base}`;
}
var NO_FILE = "/dev/null";
var FILE = "diff --git ";
var QUOTED = /^"(.*)"$/;
var HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
function samePath(pair) {
  const path = pair.slice("a/".length, (pair.length - " ".length) / 2);
  return pair === `a/${path} b/${path}` ? path : null;
}
function sidePath(line) {
  const path = line.slice(4).replace(/\t$/, "").replace(QUOTED, "$1");
  return path === NO_FILE ? null : path.slice(2);
}
function openFile(line) {
  const pair = line.slice(FILE.length);
  return { path: samePath(pair) ?? pair, from: null, change: "modified", binary: false, hunks: [] };
}
function readHeader(file, line) {
  if (line.startsWith("new file mode"))
    file.change = "added";
  else if (line.startsWith("deleted file mode"))
    file.change = "deleted";
  else if (line.startsWith("rename from "))
    file.from = line.slice("rename from ".length);
  else if (line.startsWith("rename to ")) {
    file.path = line.slice("rename to ".length);
    file.change = "renamed";
  } else if (line.startsWith("Binary files ") || line === "GIT binary patch")
    file.binary = true;
  else if (line.startsWith("--- ") || line.startsWith("+++ "))
    file.path = sidePath(line) ?? file.path;
}
function openHunk(file, sizes) {
  const at = {
    old: Number(sizes[1]),
    oldLeft: Number(sizes[2] ?? 1),
    now: Number(sizes[3]),
    nowLeft: Number(sizes[4] ?? 1)
  };
  file.hunks.push({ now: { start: at.now, size: at.nowLeft }, lines: [] });
  return at;
}
function readLine(lines, line, at) {
  const text = line.slice(1);
  if (line.startsWith("+")) {
    lines.push({ sign: "+", old: null, now: at.now++, text });
    at.nowLeft--;
  } else if (line.startsWith("-")) {
    lines.push({ sign: "-", old: at.old++, now: null, text });
    at.oldLeft--;
  } else if (!line.startsWith("\\")) {
    lines.push({ sign: " ", old: at.old++, now: at.now++, text });
    at.oldLeft--;
    at.nowLeft--;
  }
}
function count2(lines, sign) {
  return lines.filter((line) => line.sign === sign).length;
}
function closeFile(file) {
  const lines = file.hunks.flatMap((hunk) => hunk.lines);
  return {
    ...file,
    from: file.change === "renamed" ? file.from : null,
    added: count2(lines, "+"),
    removed: count2(lines, "-")
  };
}
function readOutsideHunk(file, line) {
  const sizes = line.startsWith("@@") ? HUNK.exec(line) : null;
  if (sizes)
    return openHunk(file, sizes);
  readHeader(file, line);
  return null;
}
function parseDiff(text) {
  const files = [];
  let at = { old: 0, now: 0, oldLeft: 0, nowLeft: 0 };
  for (const line of text.split(`
`)) {
    const file = files[files.length - 1];
    const hunk = file?.hunks[file.hunks.length - 1];
    if (hunk && (at.oldLeft > 0 || at.nowLeft > 0))
      readLine(hunk.lines, line, at);
    else if (line.startsWith(FILE))
      files.push(openFile(line));
    else if (file)
      at = readOutsideHunk(file, line) ?? at;
  }
  return files.map(closeFile);
}
function parseBranchDiff(output) {
  const end = output.indexOf(`
`);
  if (end < 0)
    return { base: output, files: [] };
  return { base: output.slice(0, end), files: parseDiff(output.slice(end + 1)) };
}

// src/review/model/discussions.ts
var DISCUSSIONS_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewThreads(first: 100) {
        nodes {
          id isResolved isOutdated path line originalLine diffSide startLine originalStartLine startDiffSide
          comments(first: 50) { nodes { author { login } body url } }
        }
      }
    }
  }
}`;
var REPLY_MUTATION = `mutation($discussion: ID!, $body: String!) {
  addPullRequestReviewThreadReply(input: { pullRequestReviewThreadId: $discussion, body: $body }) {
    comment { url }
  }
}`;
function nodes(value) {
  const list = asRecord(value).nodes;
  return Array.isArray(list) ? list : [];
}
function parseRemark(value) {
  const raw = asRecord(value);
  const body = text(raw.body);
  const url = text(raw.url);
  return body && url ? { author: text(asRecord(raw.author).login) ?? "ghost", body, url } : null;
}
function sideOf(value) {
  return value === "LEFT" ? "old" : "new";
}
function parseDiscussion(value) {
  const raw = asRecord(value);
  const id = text(raw.id);
  const path = text(raw.path);
  const line = raw.line ?? raw.originalLine;
  const remarks = nodes(raw.comments).map(parseRemark).filter((remark) => remark !== null);
  if (raw.isResolved === true || !id || !path || typeof line !== "number" || remarks.length === 0)
    return null;
  const side = sideOf(raw.diffSide);
  const first = raw.startLine ?? raw.originalStartLine;
  const start = typeof first === "number" ? { side: raw.startDiffSide ? sideOf(raw.startDiffSide) : side, line: first } : null;
  return { id, path, side, line, start, outdated: raw.isOutdated === true, remarks };
}
function parseDiscussions(answer) {
  const pull = asRecord(asRecord(asRecord(answer).data).repository).pullRequest;
  return nodes(asRecord(pull).reviewThreads).map(parseDiscussion).filter((discussion) => discussion !== null);
}
function aboutOf(discussion) {
  const [first] = discussion.remarks;
  if (!first)
    return null;
  return { author: first.author, url: first.url, discussion: discussion.id, post: "none" };
}
function discussionsAt(discussions, anchor) {
  const key = anchorKey(anchor);
  return discussions.filter((discussion) => anchorKey(discussion) === key);
}

// src/kit/host.ts
import { exec, hc, readTextFile, run } from "herdr";

// src/kit/exit.ts
function outputOf(ran, name) {
  if (!ran.ok)
    return fail(ran.error || `${name} could not start`);
  const { code, stdout, stderr } = ran.value;
  return code === 0 ? ok(stdout) : fail(stderr.trim() || `${name} ended with code ${code}`);
}
function coreWords(error) {
  const written = parseJson(error);
  const message = written.ok ? text(asRecord(asRecord(written.value).error).message) : null;
  return message ?? error;
}

// src/kit/host.ts
async function runProgram(program, args, options = {}) {
  const { name = program, ...where } = options;
  return outputOf(await attempt(() => exec(program, args, where)), name);
}
async function core(args) {
  const printed = outputOf(await attempt(() => hc(args)), `hc ${args[0]}`);
  return printed.ok ? printed : fail(coreWords(printed.error));
}

// src/review/host/deliver.ts
var SEND_TIMEOUT = 120000;
function deliver(to, message) {
  if (!to.command)
    return core(["send", to.terminal, message]);
  const [program = "", ...args] = to.command;
  return runProgram(program, [...args, message], {
    timeout: SEND_TIMEOUT,
    name: program.slice(program.lastIndexOf("/") + 1)
  });
}

// src/kit/github.ts
var PULL_URL = /^https:\/\/([^/\s]+)\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)$/;
function isPullUrl(word) {
  return PULL_URL.test(word);
}
function placeOf2(url) {
  const [, host, owner, name, number] = PULL_URL.exec(url) ?? [];
  return host && owner && name && number ? { host, owner, name, number: Number(number) } : null;
}
function remotePath(url) {
  const bare = url.trim().replace(/^[a-z+]+:\/\//i, "").replace(/^[^@/]*@/, "").replace(/\.git\/?$/, "").replace(/\/$/, "");
  return bare.replace(":", "/").toLowerCase();
}
function holdsRepository(remotes, place) {
  const wanted = `${place.host}/${place.owner}/${place.name}`.toLowerCase();
  return remotes.split(`
`).map((line) => line.split(/\s+/)[1] ?? "").some((url) => remotePath(url) === wanted);
}

// src/review/host/reader.ts
var DIFF_TIMEOUT = 60000;
var FOLDER = "-";
var DIFF = `cd "$(git rev-parse --show-toplevel)" || exit 1
tip=$1
shift
[ "$tip" = ${FOLDER} ] && tip=
if [ -n "$tip" ] && ! git rev-parse --verify --quiet "$tip^{commit}" >/dev/null; then tip="origin/$tip"; fi
for base in "$@"; do
  fork=$(git merge-base "$base" "\${tip:-HEAD}" 2>/dev/null) || continue
  printf '%s\\n' "$base"
  git --no-optional-locks -c core.quotePath=false diff --no-color --no-ext-diff --no-textconv -M "$fork" \${tip:+"$tip"} -- || exit 1
  [ -n "$tip" ] || git ls-files --others --exclude-standard -z |
    xargs -0 -r -n 1 git -c core.quotePath=false diff --no-color --no-index -- /dev/null
  exit 0
done
echo "this repository has no base branch to compare with" >&2
exit 1`;
var GITHUB_TIMEOUT = 30000;
var REMOTES_TIMEOUT = 1e4;
function inFolder(place, program, args, timeout) {
  return runProgram(program, args, { cwd: place.folder, on: place.machine, timeout });
}
function askGitHub(place, host, query, fields) {
  const args = ["api", "graphql", "--hostname", host, "-f", `query=${query}`, ...fields];
  return inFolder(place, "gh", args, GITHUB_TIMEOUT);
}
async function readWithGit(place, branch, layer) {
  const range = reviewRange(layer, branch);
  const args = ["-c", DIFF, "sh", range.tip ?? FOLDER, ...range.bases];
  const printed = await inFolder(place, "sh", args, DIFF_TIMEOUT);
  return printed.ok ? ok(parseBranchDiff(printed.value)) : printed;
}
async function readFromGitHub(place, layer) {
  const printed = await inFolder(place, "gh", ["pr", "diff", layer.url, "--color=never"], DIFF_TIMEOUT);
  return printed.ok ? ok({ base: layer.base, files: parseDiff(printed.value) }) : printed;
}
async function holds(place, pull) {
  const remotes = await inFolder(place, "git", ["remote", "-v"], REMOTES_TIMEOUT);
  return remotes.ok ? ok(holdsRepository(remotes.value, pull)) : remotes;
}
async function readBranchDiff(place, branch, layer) {
  const pull = layer && placeOf2(layer.url);
  if (!layer || !pull)
    return readWithGit(place, branch, layer);
  const own = await holds(place, pull);
  if (!own.ok)
    return own;
  return own.value ? readWithGit(place, branch, layer) : readFromGitHub(place, layer);
}
async function readDiscussions(place, layer) {
  const pull = layer && placeOf2(layer.url);
  if (!pull)
    return ok([]);
  const fields = [`owner=${pull.owner}`, `name=${pull.name}`, `number=${pull.number}`];
  const answer = await askGitHub(place, pull.host, DISCUSSIONS_QUERY, fields.flatMap((field) => ["-F", field]));
  if (!answer.ok)
    return answer;
  const read = parseJson(answer.value);
  return read.ok ? ok(parseDiscussions(read.value)) : read;
}
async function postReply(place, layer, about, body) {
  const pull = placeOf2(layer.url);
  if (!pull)
    return fail(`${layer.url} is not the URL of a pull request`);
  const fields = [`discussion=${about.discussion}`, `body=${body}`].flatMap((field) => ["-f", field]);
  const posted = await askGitHub(place, pull.host, REPLY_MUTATION, fields);
  return posted.ok ? posted : fail(`GitHub did not take the reply to @${about.author}: ${posted.error}`);
}

// src/review/model/session.ts
var NOTHING_READ = { diff: null, discussions: [] };
var UNREAD = { kind: "unread" };
function roundOf(state) {
  return state.kind === "unread" ? 0 : state.round;
}
function startRead(state, last) {
  return { kind: "reading", round: roundOf(state) + 1, last, diff: null, discussions: null };
}
function valueOr(answer, before) {
  return answer?.ok ? answer.value : before;
}
function failureOf(reading) {
  if (reading.diff?.ok === false)
    return reading.diff.error;
  return reading.discussions?.ok === false ? reading.discussions.error : null;
}
function contentsOf(state) {
  if (state.kind === "unread")
    return NOTHING_READ;
  if (state.kind === "failed")
    return state.last;
  if (state.kind === "read")
    return { diff: state.diff, discussions: state.discussions };
  return {
    diff: valueOr(state.diff, state.last.diff),
    discussions: valueOr(state.discussions, state.last.discussions)
  };
}
function ended(reading) {
  const { round, diff, discussions } = reading;
  if (!diff || !discussions)
    return reading;
  const failed = (why) => ({ kind: "failed", round, why, last: contentsOf(reading) });
  if (!diff.ok)
    return failed(diff.error);
  if (!discussions.ok)
    return failed(discussions.error);
  return { kind: "read", round, diff: diff.value, discussions: discussions.value };
}
function withDiff(state, round, diff) {
  if (state.kind !== "reading" || state.round !== round)
    return state;
  return ended({ ...state, diff });
}
function withDiscussions(state, round, discussions) {
  if (state.kind !== "reading" || state.round !== round)
    return state;
  return ended({ ...state, discussions });
}
function showsAnotherDiff(before, after) {
  return contentsOf(before).diff !== contentsOf(after).diff;
}
function failedRead(state, round, why) {
  if (state.kind === "unread" || state.round !== round)
    return state;
  return { kind: "failed", round, why, last: contentsOf(state) };
}
function isReading(state) {
  return state.kind === "reading";
}
function readFailure(state) {
  if (state.kind === "failed")
    return state.why;
  return state.kind === "reading" ? failureOf(state) : null;
}
function layerKey(layer) {
  return layer?.url ?? "";
}
function lastRead(kept, layer) {
  return kept.get(layerKey(layer)) ?? NOTHING_READ;
}
function emptyText2(state) {
  const { diff } = contentsOf(state);
  const why = readFailure(state);
  if (why !== null && !diff)
    return why;
  if (!diff)
    return isReading(state) ? "Reading the branch…" : "No branch to review.";
  return `Nothing changed against ${diff.base}.`;
}
var NOT_SENT = { kind: "idle" };
var SENDING = { kind: "sending" };
function sendFailed(why) {
  return { kind: "failed", why };
}
function footError(read, broken, send) {
  if (send.kind === "failed")
    return send.why;
  const why = contentsOf(read).diff ? readFailure(read) : null;
  return why ?? broken;
}
function sendLabel(draft, send) {
  if (send.kind === "sending")
    return "Sending…";
  const comments = draft.comments.length;
  const replies = duePosts(draft).length;
  if (comments === 0)
    return "Send review";
  return replies > 0 ? `Send review · ${comments} · ${replies} to GitHub` : `Send review · ${comments}`;
}
function sendDisabled(draft, note, send) {
  return send.kind === "sending" || isEmpty(withNote(draft, note));
}
var DELETE = { id: "review-delete", label: "Delete", primary: false, action: { kind: "delete" } };
var ADDRESS = {
  id: "review-address",
  label: "Ask to address it",
  primary: false,
  action: { kind: "address" }
};
var CANCEL = { id: "review-cancel", label: "Cancel", primary: false, action: { kind: "cancel" } };
function keep(label, post, primary) {
  return { id: `review-keep-${post}`, label, primary, action: { kind: "keep", post } };
}
function composerButtons(target) {
  const first = target.written ? [DELETE] : [];
  if (target.about && target.about.post !== "done") {
    const ask = target.written ? [] : [ADDRESS];
    return [...ask, ...first, CANCEL, keep("To the thread only", "none", false), keep("Reply on GitHub", "due", true)];
  }
  return [...first, CANCEL, keep(target.written ? "Save" : "Comment", "none", true)];
}
function answerOf(stored, live) {
  return stored?.about ?? live;
}
function movedAnswer(stored, live) {
  const kept = stored?.about;
  if (kept?.post === "done")
    return kept;
  return kept && kept.discussion === live?.discussion ? kept : live;
}
function postingOf(stored, chosen) {
  const before = stored?.about?.post ?? "none";
  return before === "done" ? before : chosen ?? before;
}
function keptComment(target, body, stored, chosen) {
  const about = answerOf(stored, target.about);
  return { code: target.code, body, about: about && { ...about, post: postingOf(stored, chosen) } };
}
async function postReplies(courier, layer) {
  for (const comment of duePosts(courier.read())) {
    if (!comment.about || !layer)
      continue;
    const posted = await courier.post(layer, comment.about, comment.body);
    if (!posted.ok)
      return posted;
    courier.save(withPosted(courier.read(), comment));
  }
  return DONE;
}
async function sendReview(courier, layer, paths) {
  const posted = await postReplies(courier, layer);
  if (!posted.ok) {
    return fail(`${posted.error}. Nothing went to the thread: send again, or keep that answer for the thread only.`);
  }
  const told = await courier.send(reviewMessage(courier.read(), paths, layer));
  if (told.ok)
    courier.save(NO_DRAFT);
  return told;
}

// src/review/model/tree.ts
function folder(path, name) {
  return { path, name, folders: new Map, files: [] };
}
function place(root, entry) {
  const parts = entry.file.path.split("/");
  const name = parts.pop() ?? entry.file.path;
  let at = root;
  for (const part of parts) {
    const path = at.path ? `${at.path}/${part}` : part;
    const below = at.folders.get(part) ?? folder(path, part);
    at.folders.set(part, below);
    at = below;
  }
  at.files.push({ name, entry });
}
function joined(node) {
  const [only] = node.folders.values();
  if (!only || node.folders.size > 1 || node.files.length > 0)
    return node;
  return joined({ ...only, name: `${node.name}/${only.name}` });
}
function rowsOf2(node, depth, folded) {
  const folders = [...node.folders.values()].map(joined).sort((a, b) => a.name.localeCompare(b.name));
  const below = folders.flatMap((child) => {
    const open = !folded.has(child.path);
    const head = { kind: "folder", path: child.path, name: child.name, depth, open };
    return open ? [head, ...rowsOf2(child, depth + 1, folded)] : [head];
  });
  const files = node.files.map(({ name, entry }) => ({ kind: "file", name, depth, entry }));
  return [...below, ...files];
}
function fileTree(files, folded) {
  const root = folder("", "");
  for (const entry of files)
    place(root, entry);
  return rowsOf2(root, 0, folded);
}
function filterFiles(files, typed) {
  const word = typed.trim().toLowerCase();
  return files.filter((entry) => entry.file.path.toLowerCase().includes(word));
}
function filterMiss(files, typed) {
  if (files.length === 0 || filterFiles(files, typed).length > 0)
    return null;
  return `No file has "${typed.trim()}" in its path.`;
}
function inTreeOrder(files) {
  return fileTree(files, new Set).flatMap((row) => row.kind === "file" ? [row.entry] : []);
}

// src/kit/handed.ts
function emptyDesk() {
  return { waiting: [], running: new Map, offers: new Set };
}
function stays(desk) {
  return desk.offers.size > 0;
}
function hand(desk, handed) {
  const [wake] = desk.offers;
  if (!wake)
    return false;
  desk.waiting.push(handed);
  const woken = wake();
  const place = desk.waiting.indexOf(handed);
  if (woken.ok || place < 0)
    return true;
  desk.waiting.splice(place, 1);
  handed.tell(woken);
  return true;
}

// src/kit/hand-over.ts
function desk() {
  return globalThis.batonHandOver1 ??= emptyDesk();
}
function someoneStays() {
  return stays(desk());
}
var unseen = () => false;
function handOver(failure, step, shown = unseen) {
  return new Promise((resolve) => {
    const tell = (outcome) => {
      if (!shown())
        reportFailure(failure, outcome);
      resolve(outcome);
    };
    if (!hand(desk(), { run: step, tell, at: Date.now() }))
      settle(step).then(tell);
  });
}

// src/review/model/sends.ts
function followSend(sends, key, shows) {
  const send = sends.get(key);
  send?.followers.push(shows);
  return send?.sent;
}
function beginSend(sends, key, shows, kept, begin) {
  const first = followSend(sends, key, shows);
  if (first)
    return first;
  const followers = [shows];
  const sent = begin(() => followers.some((follower) => follower()));
  if (!kept)
    return sent;
  sends.set(key, { sent, followers });
  sent.then(() => sends.delete(key));
  return sent;
}

// src/review/host/sends.ts
var underWay = new Map;
function sendUnderWay(key, shows) {
  return followSend(underWay, key, shows);
}
function startSend(key, failure, send, shows) {
  return beginSend(underWay, key, shows, someoneStays(), (shown) => handOver(failure, send, shown));
}

// src/review/host/store.ts
import { setShared, shared } from "herdr";
var DRAFTS = `${REVIEW}.drafts`;
var EARLIER = "projects.reviews";
function readDrafts() {
  const stored = shared(DRAFTS);
  return parseDrafts(stored === undefined || stored === null ? shared(EARLIER) : stored);
}
function readDraft(key) {
  return readDrafts()[key] ?? NO_DRAFT;
}
function saveDraft(key, draft) {
  setShared(DRAFTS, withDraft(readDrafts(), key, draft));
  const earlier = shared(EARLIER);
  if (earlier !== undefined && earlier !== null)
    setShared(EARLIER, null);
}

// src/review/model/target.ts
function isPickable(row) {
  return row?.kind === "line" || row?.kind === "card";
}
function codeAt(rows, anchor) {
  const row = rows.find((candidate) => candidate.key === lineKey(anchor));
  return row?.kind === "line" ? row.line.text : "";
}
function targetAt(rows, anchor, written, about) {
  if (written)
    return { anchor: written, pivot: anchor, code: written.code, written: true, about };
  const { path, side, line } = anchor;
  return {
    anchor: { path, side, line, start: null },
    pivot: anchor,
    code: codeAt(rows, anchor),
    written: false,
    about
  };
}
function linesWord(span) {
  if (span.start)
    return `Lines ${linesOf(span)}`;
  return span.side === "old" ? `Line ${span.line}, which the branch removes` : `Line ${span.line}`;
}
function whereOf(target) {
  const { path } = target.anchor;
  const lines = `${path.slice(path.lastIndexOf("/") + 1)} · ${linesWord(target.anchor)}`;
  return target.about ? `${lines} · in answer to @${target.about.author} on GitHub` : lines;
}

// src/review/view/composer.ts
import { div as div2 } from "gpui-kit";
import { h_flex as h_flex2, Textarea, v_flex } from "gpui-base";

// src/ui/ui.ts
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme } from "herdr";
var COLOR_NAMES = [
  "background",
  "chrome",
  "popover",
  "raised",
  "selected",
  "hover",
  "border",
  "input",
  "foreground",
  "muted",
  "dim",
  "accent",
  "solid",
  "solid_foreground",
  "blocked",
  "working",
  "done",
  "ansi1",
  "ansi2",
  "ansi3",
  "ansi4",
  "ansi5",
  "ansi6"
];
function isColor(value) {
  return typeof value === "string" && value.startsWith("#");
}
function readTheme() {
  const all = theme();
  const colors = COLOR_NAMES.map((name) => {
    const color = all[name];
    if (!isColor(color))
      throw new Error(`the theme has no color "${name}"`);
    return [name, color];
  });
  return Object.fromEntries(colors);
}
function chromeIcon(name) {
  return `mods/workspace-chrome/${name}.svg`;
}
var TEXT = { title: 13, label: 12, detail: 11, badge: 10.5 };
function spinner(colors, size) {
  return svg(chromeIcon("spinner")).size(size).flex_none().text_color(colors.working).spin(900);
}
function countPill(colors, amount, fill) {
  const face = div().px(5).h(16).flex().flex_none().items_center().rounded(8).text_size(TEXT.badge).font_semibold();
  const toned = fill ? face.bg(fill).text_color(colors.background) : face.border_1().border_color(colors.input).text_color(colors.muted);
  return toned.child(String(amount));
}
function tabFace(colors, id, active) {
  return h_flex().id(id).h(26).px(10).gap(6).items_center().rounded(7).cursor_pointer().when(active, (el) => el.bg(colors.selected)).text_color(active ? colors.foreground : colors.muted).hover((style) => style.bg(colors.hover));
}
function fieldFace(colors, field, invalid = false) {
  return field.rounded(8).border_1().border_color(invalid ? colors.blocked : colors.input).bg(colors.background).text_size(12.8).text_color(colors.foreground);
}
var REVIEW_ICON = chromeIcon("git-compare");
var ICON_BUTTON = {
  regular: { box: 24, icon: 14, corner: 6 },
  small: { box: 22, icon: 13, corner: 5 }
};
function asButton(face, tip, onClick) {
  return face.tooltip(tip).on_mouse_down("left", (_event, cx) => cx.stop_propagation()).on_click((_event, cx) => {
    cx.stop_propagation();
    onClick(cx);
  });
}
function iconButton(colors, button) {
  const size = ICON_BUTTON[button.small ? "small" : "regular"];
  const face = div().id(button.id).size(size.box).flex_none().flex().items_center().justify_center().rounded(size.corner).when(button.active === true, (el) => el.bg(colors.selected)).text_color(button.active ? colors.foreground : colors.muted).hover((style) => style.bg(colors.hover).text_color(colors.foreground)).child(svg(button.icon).size(size.icon));
  return asButton(face, button.tip, button.onClick);
}
function labelButton(colors, button) {
  const face = h_flex().id(button.id).h(ICON_BUTTON.regular.box).px(8).gap(5).flex_none().items_center().rounded(ICON_BUTTON.regular.corner).font_medium().text_size(button.raised ? TEXT.label : TEXT.detail).text_color(button.raised ? colors.foreground : colors.muted).when(button.raised === true, (el) => el.bg(colors.raised)).hover((style) => style.bg(colors.hover).text_color(colors.foreground));
  const iconed = optional(face, button.icon, (el, icon) => el.child(svg(icon).size(ICON_BUTTON.small.icon).flex_none()));
  return asButton(iconed.child(button.label), button.tip, button.onClick);
}
function pickedFill(colors) {
  return `${colors.accent}26`;
}
function textButton(colors, button) {
  const filled = button.primary === true && !button.disabled;
  const words = button.disabled ? colors.dim : colors.foreground;
  const face = h_flex().id(button.id).h(32).px(14).items_center().rounded(8).border_1().border_color(filled ? colors.solid : colors.input).bg(filled ? colors.solid : colors.raised).text_color(filled ? colors.solid_foreground : words).text_size(TEXT.label).font_medium().child(button.label);
  if (button.disabled)
    return face;
  return face.cursor_pointer().hover((style) => style.opacity(0.88)).on_click((_event, cx) => button.onClick(cx));
}
function buttonRow(colors, buttons) {
  return h_flex().gap(8).justify_end().children(buttons.map((button) => textButton(colors, button)));
}
function optional(el, value, add) {
  return value === null || value === undefined ? el : add(el, value);
}

// src/review/view/metrics.ts
var EDGE = 10;
var NUMBER_DIGITS = 4;
var MARK = 3;
var COMMENT_GAP = 4;
var COMMENT_PAD = { x: 10, y: 6 };
var DIFF_END = 16;
var FILE_GAP = 10;
var FILE_HEAD = 32;
function numbers(type) {
  return Math.ceil((NUMBER_DIGITS + 1) * type.char);
}
function codeGap(type) {
  return Math.ceil(2 * type.char);
}
function gutter(type) {
  return MARK + numbers(type) + codeGap(type);
}
function commentColumns(width, type) {
  const room = width - gutter(type) - 2 * COMMENT_PAD.x - DIFF_END;
  return Math.max(24, Math.floor(room / type.char));
}
function cardWidth(columns, type) {
  return Math.ceil(columns * type.char) + 2 * COMMENT_PAD.x;
}
function diffWidth(widest, type) {
  return Math.ceil(widest * type.char) + gutter(type) + DIFF_END;
}
function rowHeight(row, type) {
  if (row.kind === "file")
    return FILE_GAP + FILE_HEAD;
  return row.kind === "card" ? row.lines.length * type.row + 2 * (COMMENT_GAP + COMMENT_PAD.y) : type.row;
}

// src/review/view/composer.ts
function composer(colors, props) {
  return v_flex().id("review-composer").flex_none().p(EDGE).gap(8).border_t(1).border_color(colors.border).bg(colors.chrome).child(h_flex2().gap(8).items_center().text_size(11.5).child(div2().flex_none().text_color(colors.muted).child(props.where)).child(div2().flex_1().min_w(0).truncate().font_family(props.type.family).text_color(colors.dim).child(props.code.trim()))).child(fieldFace(colors, Textarea.new(props.field).h(96).p(8))).child(buttonRow(colors, props.buttons));
}

// src/review/view/diff.ts
import { div as div4 } from "gpui-kit";
import { h_flex as h_flex3, Scrollbar, v_flex as v_flex2, v_virtual_list } from "gpui-base";

// src/review/model/syntax.ts
function words(list) {
  return new Set(list.split(" "));
}
var CONSTANTS = words("true false null undefined nil None True False NaN Infinity");
var BRACES = {
  lineComment: "//",
  blockStarts: ["/*", "*"],
  quotes: "\"'`",
  keywords: words("as async await break case catch class const continue default defer delete do dyn else enum export extends " + "finally fn for from func function go if impl implements import in instanceof interface let loop match mod mut " + "new of package private protected pub public readonly return static struct super switch this throw trait try " + "type typeof use var void where while yield"),
  constants: CONSTANTS
};
var HASHES = {
  lineComment: "#",
  blockStarts: [],
  quotes: `"'`,
  keywords: words("and as assert async await break case class continue def del do done elif else end esac except export fi " + "finally for from function global if import in inherit is lambda let local module not or pass raise rec " + "require return then try while with yield"),
  constants: CONSTANTS
};
var DATA = { lineComment: "", blockStarts: [], quotes: '"', keywords: new Set, constants: CONSTANTS };
var FAMILIES = [
  [BRACES, "ts tsx mts cts js jsx mjs cjs rs go swift java kt c h cc cpp hpp cs css scss"],
  [HASHES, "py sh bash zsh fish rb nix yaml yml toml"],
  [DATA, "json jsonc"]
];
var BY_EXTENSION = new Map(FAMILIES.flatMap(([grammar, extensions]) => extensions.split(" ").map((extension) => [extension, grammar])));
function grammarOf(path) {
  return BY_EXTENSION.get(path.slice(path.lastIndexOf(".") + 1).toLowerCase()) ?? null;
}
var LONGEST = 400;
var isSpace = (char) => char === " " || char === "\t";
var isDigit = (char) => char >= "0" && char <= "9";
var isUpper = (char) => char >= "A" && char <= "Z";
var startsWord = (char) => char >= "a" && char <= "z" || isUpper(char) || char === "_" || char === "$";
var inWord = (char) => startsWord(char) || isDigit(char);
function runEnd(line, from, keeps) {
  let end = from;
  while (end < line.length && keeps(line.charAt(end)))
    end++;
  return end;
}
function stringEnd(line, from) {
  const quote = line.charAt(from);
  let at = from + 1;
  while (at < line.length && line.charAt(at) !== quote)
    at += line.charAt(at) === "\\" ? 2 : 1;
  return Math.min(at + 1, line.length);
}
function startsComment(line, at, grammar) {
  if (grammar.lineComment === "" || !line.startsWith(grammar.lineComment, at))
    return false;
  return grammar.lineComment !== "#" || at === 0 || isSpace(line.charAt(at - 1));
}
function wordKind(word, next, grammar) {
  if (grammar.keywords.has(word))
    return "keyword";
  if (grammar.constants.has(word))
    return "constant";
  if (next === "(")
    return "function";
  return isUpper(word.charAt(0)) ? "type" : "plain";
}
function pieceAt(line, at, grammar) {
  const char = line.charAt(at);
  if (startsComment(line, at, grammar))
    return { kind: "comment", end: line.length };
  if (grammar.quotes.includes(char))
    return { kind: "string", end: stringEnd(line, at) };
  if (isDigit(char))
    return { kind: "number", end: runEnd(line, at, (next) => inWord(next) || next === ".") };
  if (!startsWord(char))
    return { kind: "plain", end: at + 1 };
  const end = runEnd(line, at, inWord);
  return { kind: wordKind(line.slice(at, end), line.charAt(end), grammar), end };
}
function tokens(line, grammar) {
  if (!grammar || line.length > LONGEST)
    return [{ kind: "plain", text: line }];
  const start = line.trimStart();
  if (grammar.blockStarts.some((open) => start.startsWith(open)))
    return [{ kind: "comment", text: line }];
  const pieces = [];
  let at = 0;
  while (at < line.length) {
    const from = at;
    at = runEnd(line, at, isSpace);
    if (at === line.length)
      break;
    const { kind, end } = pieceAt(line, at, grammar);
    const text = line.slice(from, end);
    const last = pieces[pieces.length - 1];
    if (last?.kind === kind)
      last.text += text;
    else
      pieces.push({ kind, text });
    at = end;
  }
  const rest = line.slice(pieces.reduce((length, piece) => length + piece.text.length, 0));
  const last = pieces[pieces.length - 1];
  if (last)
    last.text += rest;
  return last ? pieces : [{ kind: "plain", text: line }];
}
var JOINING = "-=<>!|&+*/:.#~_?%^\\";
function apart(text) {
  const pieces = [];
  let from = 0;
  for (let at = 1;at < text.length; at++) {
    if (!JOINING.includes(text.charAt(at)) || !JOINING.includes(text.charAt(at - 1)))
      continue;
    pieces.push(text.slice(from, at));
    from = at;
  }
  return [...pieces, text.slice(from)];
}

// src/review/view/counts.ts
import { div as div3 } from "gpui-kit";
function counts(colors, added, removed) {
  const count = (amount, sign, color) => div3().flex_none().text_size(11).text_color(color).child(`${sign}${amount}`);
  return [
    ...added > 0 ? [count(added, "+", colors.ansi2)] : [],
    ...removed > 0 ? [count(removed, "−", colors.ansi1)] : []
  ];
}

// src/review/view/type.ts
import { settings } from "herdr";
var FALLBACK_FONT = "JetBrains Mono";
var FALLBACK_SIZE = 13;
var FALLBACK_WEIGHT = 500;
var FONT_LINE = 1.32;
function numberOr(value, fallback) {
  return typeof value === "number" && value > 0 ? value : fallback;
}
function readType() {
  const all = settings();
  const size = numberOr(all.font_size, FALLBACK_SIZE);
  return {
    family: text(all.font_family) ?? FALLBACK_FONT,
    size,
    weight: numberOr(all.font_weight, FALLBACK_WEIGHT),
    ligatures: all.font_ligatures === true,
    row: Math.round(2 * size * FONT_LINE * numberOr(all.terminal_line_height, 1)) / 2,
    char: size * 0.64
  };
}
function readZoom() {
  return numberOr(settings().zoom, 1);
}

// src/review/view/diff.ts
function tint(colors, line) {
  if (line.sign === "+")
    return `${colors.ansi2}1c`;
  return line.sign === "-" ? `${colors.ansi1}1c` : null;
}
function lineNumber(colors, type, number) {
  return div4().w(numbers(type)).flex_none().text_right().text_color(colors.dim).child(number === null ? "" : String(number));
}
function lineRow(colors, type, row, active) {
  const { line } = row;
  const face = h_flex3().w_full().h(type.row).flex_none().gap(codeGap(type)).cursor_pointer().hover((style) => style.bg(colors.hover)).child(h_flex3().h_full().flex_none().child(optional(div4().w(MARK).h_full().flex_none(), edgeOf(colors, row, active), (el, color) => el.bg(color))).child(lineNumber(colors, type, line.now ?? line.old))).child(codeText(colors, type, row));
  if (active)
    return face.bg(pickedFill(colors));
  return optional(face, tint(colors, line), (el, color) => el.bg(color));
}
var SYNTAX = {
  plain: null,
  keyword: "ansi5",
  string: "ansi2",
  comment: "dim",
  number: "ansi1",
  function: "ansi4",
  type: "ansi3",
  constant: "ansi6"
};
var piecesOf = new WeakMap;
function pieces(row) {
  const known = piecesOf.get(row);
  if (known)
    return known;
  const cut = tokens(row.text, grammarOf(row.anchor.path));
  piecesOf.set(row, cut);
  return cut;
}
function codeText(colors, type, row) {
  const parts = pieces(row).flatMap((piece) => {
    const color = SYNTAX[piece.kind];
    return (type.ligatures ? [piece.text] : apart(piece.text)).map((part) => {
      const span = div4().flex_none().whitespace_nowrap().child(part || " ");
      return color ? span.text_color(colors[color]) : span;
    });
  });
  return h_flex3().flex_1().min_w(0).children(parts);
}
function edgeOf(colors, row, active) {
  if (row.commented || active)
    return colors.accent;
  if (row.discussed)
    return colors.muted;
  if (row.line.sign === "+")
    return colors.ansi2;
  return row.line.sign === "-" ? colors.ansi1 : null;
}
function foldRow(colors, type, text) {
  return h_flex3().w_full().h(type.row).flex_none().pl(gutter(type)).items_center().bg(colors.raised).text_size(type.size - 1).text_color(colors.dim).child(text);
}
function edge(colors, card) {
  if (card.stale)
    return colors.blocked;
  return card.from === "github" ? colors.muted : colors.accent;
}
function cardRow(colors, type, row, columns) {
  return div4().w_full().h(rowHeight(row, type)).flex_none().pl(gutter(type)).py(COMMENT_GAP).cursor_pointer().child(v_flex2().w(cardWidth(columns, type)).h_full().px(COMMENT_PAD.x).py(COMMENT_PAD.y).rounded(6).bg(colors.raised).border_l(2).border_color(edge(colors, row)).text_color(colors.foreground).children(row.lines.map((line) => div4().h(type.row).flex_none().whitespace_nowrap().when(line.head, (el) => el.text_color(colors.muted)).child(line.text || " "))));
}
function plainRow(colors, type, text) {
  return div4().w_full().h(type.row).flex_none().px(12).truncate().text_color(colors.dim).child(text);
}
function cardHead(colors, type, file) {
  const cut = file.path.lastIndexOf("/");
  const bar = h_flex3().w_full().h(FILE_HEAD).px(12).gap(8).items_center().bg(colors.raised).border_t(1).border_b(1).border_color(colors.border).text_size(type.size - 1).text_color(colors.foreground).child(div4().flex_none().child(file.path.slice(cut + 1))).child(div4().min_w(0).truncate().text_color(colors.muted).child(file.path.slice(0, cut + 1)));
  const head = optional(bar, file.from, (el, from) => el.child(div4().min_w(0).truncate().text_color(colors.dim).child(`from ${from}`))).children(counts(colors, file.added, file.removed));
  return div4().w_full().h(FILE_GAP + FILE_HEAD).flex_none().pt(FILE_GAP).child(head);
}
function stickyHead(colors, type, file) {
  return div4().absolute().top(0).left(0).right(0).bg(colors.popover).child(cardHead(colors, type, file));
}
function emptyDiff(colors, text) {
  return div4().id("review-empty").size_full().flex().items_center().justify_center().p(24).text_size(12.8).text_color(colors.muted).child(text);
}
function diffPane(colors, props) {
  const { rows, type } = props;
  const draw = (row) => {
    if (row.kind === "line")
      return lineRow(colors, type, row, props.active.has(row.key));
    if (row.kind === "card")
      return cardRow(colors, type, row, props.columns);
    if (row.kind === "file")
      return cardHead(colors, type, row.entry.file);
    return row.kind === "hunk" ? foldRow(colors, type, row.text) : plainRow(colors, type, row.text);
  };
  const list = v_virtual_list("review-diff", rows.length, props.heights, (index) => rows[index]?.key ?? String(index), (range) => rows.slice(range.start, range.end).map(draw)).track_scroll(props.scroll).on_item_click(props.onPick).size_full();
  return div4().id("review-diff-box").flex_1().min_h(0).relative().font_family(type.family).text_size(type.size).font_weight(type.weight).on_size_change((size, cx) => props.onWidth(size.width / readZoom(), cx)).on_mouse_down("left", (event) => props.onPress(event.modifiers.shift)).on_scroll_wheel((_event, cx) => props.onScroll(cx)).child(div4().id("review-diff-x").size_full().overflow_x_scrollbar().child(div4().w_full().min_w(diffWidth(props.widest, type)).h_full().child(list))).child(Scrollbar.vertical("review-diff").viewport_from_layout().absolute().inset_0()).children(props.shown ? [stickyHead(colors, type, props.shown)] : []);
}

// src/review/view/foot.ts
import { div as div5 } from "gpui-kit";
import { h_flex as h_flex4, Input } from "gpui-base";
function reviewFoot(colors, props) {
  const bar = h_flex4().flex_none().p(EDGE).gap(10).items_center().border_t(1).border_color(colors.border).child(fieldFace(colors, Input.new(props.note).flex_1().min_w(0).h(32).px(10)));
  return optional(bar, props.error, (el, error) => el.child(div5().max_w(520).text_size(11.5).text_color(colors.blocked).child(error))).child(textButton(colors, props.send));
}

// src/review/view/head.ts
import { div as div6, svg as svg2 } from "gpui-kit";
import { h_flex as h_flex5 } from "gpui-base";
function pullTab(colors, pull, shown, onPick) {
  return tabFace(colors, `review-pull-${pull.number}`, shown).max_w(340).min_w(0).text_size(11.5).on_click((_event, cx) => onPick(cx)).child(div6().flex_none().font_medium().child(`#${pull.number}`)).child(div6().min_w(0).truncate().child(pull.title)).child(div6().flex_none().text_color(colors.dim).child(pull.state));
}
function pullStrip(colors, props) {
  if (props.choices.length < 2)
    return [];
  const tabs = props.choices.map((pull) => pullTab(colors, pull, pull.url === props.shown?.url, (cx) => props.onPick(pull, cx)));
  return [
    h_flex5().h(34).flex_none().px(10).gap(4).items_center().border_b(1).border_color(colors.border).children(tabs)
  ];
}
function reviewHead(colors, props) {
  const added = props.files.reduce((sum, file) => sum + file.added, 0);
  const removed = props.files.reduce((sum, file) => sum + file.removed, 0);
  const bar = h_flex5().h(44).flex_none().px(14).gap(8).items_center().border_b(1).border_color(colors.border).text_size(13).child(svg2(chromeIcon("git-compare")).size(14).flex_none().text_color(colors.muted)).child(div6().flex_none().font_semibold().child("Review")).child(div6().min_w(0).truncate().text_color(colors.muted).child(props.title));
  return optional(bar, props.range, (el, range) => el.child(div6().flex_none().px(6).py(1).rounded(4).border_1().border_color(colors.border).text_size(11).text_color(colors.muted).child(range))).children(counts(colors, added, removed)).child(div6().flex_1()).child(props.loading ? spinner(colors, 13) : iconButton(colors, {
    id: "review-refresh",
    icon: `mods/${REVIEW}/refresh.svg`,
    tip: tipOf("refresh"),
    onClick: props.onRefresh
  })).child(labelButton(colors, {
    id: "review-keys",
    label: "Keys",
    tip: tipOf("keys"),
    onClick: props.onKeys
  })).child(iconButton(colors, {
    id: "review-close",
    icon: chromeIcon("x"),
    tip: tipOf("close"),
    onClick: props.onClose
  }));
}

// src/review/view/tree.ts
import { div as div7, svg as svg3 } from "gpui-kit";
import { h_flex as h_flex6, Input as Input2, v_flex as v_flex3 } from "gpui-base";
var TREE_ROW = 24;
function inset(depth) {
  return 8 + depth * 14;
}
function folderRow(colors, row, onFold) {
  return h_flex6().id(`review-folder-${row.path}`).h(TREE_ROW).flex_none().pl(inset(row.depth)).pr(8).gap(6).items_center().rounded(6).cursor_pointer().text_color(colors.muted).hover((style) => style.bg(colors.hover)).on_click((_event, cx) => onFold(cx)).child(svg3(chromeIcon("folder")).size(12).flex_none()).child(div7().min_w(0).truncate().child(row.name)).child(svg3(chromeIcon(row.open ? "chevron-down" : "chevron-right")).size(10).flex_none().text_color(colors.dim));
}
function nameColor(colors, entry) {
  if (entry.gone)
    return colors.blocked;
  if (entry.file.change === "added")
    return colors.ansi2;
  return entry.file.change === "deleted" ? colors.ansi1 : colors.foreground;
}
function fileRow(colors, row, open, onOpen) {
  const { entry } = row;
  const { file } = entry;
  return h_flex6().id(`review-file-${file.path}`).h(TREE_ROW).flex_none().pl(inset(row.depth) + 18).pr(8).gap(8).items_center().rounded(6).cursor_pointer().when(open, (el) => el.bg(colors.selected)).hover((style) => style.bg(colors.hover)).on_click((_event, cx) => onOpen(cx)).child(div7().flex_1().min_w(0).truncate().text_color(nameColor(colors, entry)).child(row.name)).when(entry.discussions.length > 0, (el) => el.child(countPill(colors, entry.discussions.length, null))).when(entry.comments.length > 0, (el) => el.child(countPill(colors, entry.comments.length, colors.accent))).children(counts(colors, file.added, file.removed));
}
function fileList(colors, props) {
  const draw = (row) => row.kind === "folder" ? folderRow(colors, row, (cx) => props.onFold(row.path, cx)) : fileRow(colors, row, row.entry.file.path === props.open, (cx) => props.onOpen(row.entry.file.path, cx));
  const filter = h_flex6().flex_none().px(EDGE).pt(EDGE).child(fieldFace(colors, Input2.new(props.filter).flex_1().min_w(0).h(28).px(8)));
  const tree = v_flex3().id("review-files").flex_1().min_h(0).px(EDGE).py(6).overflow_y_scrollbar().children(props.rows.map(draw));
  const list = optional(tree, props.empty, (el, empty) => el.child(div7().px(8).py(6).text_color(colors.muted).child(empty)));
  return v_flex3().w(300).h_full().flex_none().border_r(1).border_color(colors.border).text_size(12).child(filter).child(list);
}

// src/ui/dialog.ts
import { div as div8 } from "gpui-kit";
import { Input as Input3, v_flex as v_flex4 } from "gpui-base";
var REFOCUS_AFTER = 600;
function focusSoon(target, cx, wanted = () => true) {
  target.focus();
  cx.timer.after(REFOCUS_AFTER, () => {
    if (wanted())
      target.focus();
  });
}

// src/ui/key-list.ts
import { div as div9 } from "gpui-kit";
import { h_flex as h_flex7, v_flex as v_flex5 } from "gpui-base";
var KEYS_WIDTH = 104;
var AWAY = 0.45;
function keyCap(colors, keys) {
  return div9().px(6).h(20).flex().flex_none().items_center().rounded(5).border_1().border_color(colors.input).text_color(colors.muted).child(formatKey(keys));
}
function caps(colors, row) {
  if (row.keys.length === 0)
    return [div9().text_color(colors.dim).child("no key")];
  const all = row.keys.map((keys) => keyCap(colors, keys));
  const [first, ...rest] = all;
  if (!row.through || first === undefined)
    return all;
  return [first, div9().text_color(colors.dim).child("…"), ...rest];
}
function line(colors, row) {
  return h_flex7().gap(10).items_start().child(h_flex7().w(KEYS_WIDTH).flex_none().gap(4).items_center().children(caps(colors, row))).child(div9().flex_1().min_w(0).pt(2).text_color(colors.foreground).child(row.title));
}
function group(colors, keys) {
  const head = div9().pb(2).text_size(TEXT.detail).font_medium().text_color(keys.live ? colors.accent : colors.dim).child(keys.live ? keys.title : `${keys.title} · not now`);
  const rows = v_flex5().gap(6).child(head).children(keys.rows.map((row) => line(colors, row)));
  return keys.live ? rows : rows.opacity(AWAY);
}
function keySheet(colors, id, groups) {
  return v_flex5().id(id).size_full().min_h(0).p(14).gap(14).text_size(TEXT.label).overflow_y_scrollbar().children(groups.filter((keys) => keys.rows.length > 0).map((keys) => group(colors, keys)));
}

// src/kit/memo.ts
function remember(compute, keyOf = (...args) => args) {
  let last = null;
  return (...args) => {
    const key = keyOf(...args);
    if (last && sameParts(last.key, key))
      return last.value;
    last = { key, value: compute(...args) };
    return last.value;
  };
}
function sameParts(a, b) {
  return a.length === b.length && a.every((part, index) => Object.is(part, b[index]));
}

// src/review/dialog.ts
var NO_FILES = [];
var SHOW_EVERY = 150;
var FIRST_WIDTH = 900;
var SHEET_WIDTH = 330;
var ADDRESS2 = "Address this comment.";

class ReviewDialog {
  overlay;
  request;
  field = TextareaState.new({
    placeholder: "Write a comment. Shift-click another line to comment on all the lines between.",
    rows: 4
  });
  note = InputState.new({ placeholder: "A word on the whole branch (optional)" });
  filter = InputState.new({ placeholder: "Filter files…" });
  scroll = VirtualListScrollHandle.new();
  handle;
  subject;
  reading = UNREAD;
  kept = new Map;
  sending = NOT_SENT;
  closed = false;
  broken = null;
  open = null;
  folded = new Set;
  target = null;
  cursor = new DiffCursor(this.scroll);
  keysShown = false;
  typingIn = null;
  fieldUsed = false;
  shift = false;
  width = FIRST_WIDTH;
  built = new Map;
  version = 0;
  edition = 0;
  building = false;
  drawn = null;
  checked = [];
  ordered = remember((files, comments, discussions) => inTreeOrder(reviewFiles(files, comments, discussions)), (files, comments, discussions) => [files, JSON.stringify(comments), discussions]);
  treeRows = remember((files, typed, folded) => fileTree(filterFiles(files, typed), folded));
  commands = {
    "next-line": (cx) => this.onList(cx, (list) => this.cursor.move(list, 1)),
    "prev-line": (cx) => this.onList(cx, (list) => this.cursor.move(list, -1)),
    "more-below": (cx) => this.onList(cx, (list) => this.cursor.stretch(list, 1)),
    "more-above": (cx) => this.onList(cx, (list) => this.cursor.stretch(list, -1)),
    "next-file": (cx) => this.stepFile(1, cx),
    "prev-file": (cx) => this.stepFile(-1, cx),
    comment: (cx) => this.commentOnPicked(cx),
    keep: (cx) => this.keepOpen(cx),
    reply: (cx) => this.pressButton(cx, ({ action }) => action.kind === "keep" && action.post === "due"),
    delete: (cx) => this.pressButton(cx, ({ action }) => action.kind === "delete"),
    back: (cx) => this.back(cx),
    "next-pull": (cx) => this.stepPull(1, cx),
    "prev-pull": (cx) => this.stepPull(-1, cx),
    filter: () => this.type("filter", this.filter),
    note: () => this.type("note", this.note),
    refresh: (cx) => this.readAgain(cx),
    send: (cx) => this.done(() => this.send(cx)),
    keys: (cx) => this.done(() => this.toggleKeys(cx)),
    close: () => this.done(() => closeOverlay(this.overlay))
  };
  constructor(overlay, request, cx) {
    this.overlay = overlay;
    this.request = request;
    this.subject = request.layers.find((layer) => layer.number === request.opens) ?? null;
    this.handle = cx.focus_handle();
    this.note.set_value(readDraft(this.key()).note);
    this.note.on("change", (_event, change) => change.notify());
    this.filter.on("change", (_event, change) => change.notify());
    this.field.on("submit", (event, submit) => {
      if (event.secondary)
        this.keepComment(submit);
    });
    this.note.on("submit", (event, submit) => {
      if (event.secondary)
        this.send(submit);
    });
    this.watch("comment", this.field);
    this.watch("note", this.note, () => this.keepNote());
    this.watch("filter", this.filter);
    focusSoon(this.handle, cx, () => !this.fieldUsed);
    cx.spawn((task) => this.listen(task));
    this.load(cx, NOTHING_READ);
    this.joinSend(cx);
  }
  render(cx) {
    const colors = readTheme();
    const type = readType();
    const draft = readDraft(this.key());
    const contents = contentsOf(this.reading);
    const files = this.ordered(contents.diff?.files ?? NO_FILES, draft.comments, contents.discussions);
    const drawn = this.draw(files, type, cx);
    const open = files.some((entry) => entry.file.path === this.open) ? this.open : fileAt(drawn.starts, 0);
    const shown = files.find((entry) => entry.file.path === open)?.file ?? null;
    return v_flex6().id("review").size_full().bg(colors.popover).text_color(colors.foreground).track_focus(this.handle).on_key_down((event, key) => this.onKey(event, key)).child(this.head(colors, contents)).children(this.strip(colors)).child(h_flex8().flex_1().min_h(0).items_start().child(this.tree(colors, files, drawn, open)).child(this.diffSide(colors, type, drawn, shown)).children(this.keysShown ? [this.sheet(colors)] : [])).child(this.foot(colors, draft));
  }
  close() {
    this.keepTyped();
    this.keepNote();
    this.closed = true;
  }
  head(colors, contents) {
    return reviewHead(colors, {
      title: this.request.title,
      range: rangeLabel(this.subject, this.request.branch, contents.diff?.base),
      files: contents.diff?.files ?? NO_FILES,
      loading: isReading(this.reading),
      onRefresh: (cx) => this.load(cx, contentsOf(this.reading)),
      onKeys: (cx) => this.toggleKeys(cx),
      onClose: () => closeOverlay(this.overlay)
    });
  }
  strip(colors) {
    return pullStrip(colors, {
      choices: this.request.layers,
      shown: this.subject,
      onPick: (pull, cx) => this.turn(pull, cx)
    });
  }
  tree(colors, files, drawn, open) {
    return fileList(colors, {
      rows: this.treeRows(files, this.filter.value(), this.folded),
      filter: this.filter,
      onFold: (path, cx) => this.fold(path, cx),
      open,
      empty: filterMiss(files, this.filter.value()),
      onOpen: (path, cx) => this.show(drawn, path, cx)
    });
  }
  foot(colors, draft) {
    return reviewFoot(colors, {
      note: this.note,
      error: footError(this.reading, this.broken, this.sending),
      send: this.sendButton(draft)
    });
  }
  draw(files, type, cx) {
    const columns = commentColumns(this.width, type);
    this.build(files, columns, cx);
    return this.drawnOf(files, columns, type);
  }
  key() {
    return draftKey(this.request.sendTo.terminal, this.subject);
  }
  turn(layer, cx) {
    if (layer.url === this.subject?.url)
      return;
    this.keepTyped();
    this.keepNote();
    this.subject = layer;
    this.open = null;
    this.target = null;
    this.cursor.clear();
    if (this.sending.kind === "failed")
      this.sending = NOT_SENT;
    this.joinSend(cx);
    this.version++;
    this.scroll.scroll_to_item(0);
    this.field.set_value("");
    this.note.set_value(readDraft(this.key()).note);
    this.toDialog();
    this.load(cx, lastRead(this.kept, layer));
  }
  diffSide(colors, type, drawn, shown) {
    const side = v_flex6().flex_1().min_w(0).h_full();
    if (drawn.rows.length === 0)
      return side.child(emptyDiff(colors, emptyText2(this.reading)));
    const { target } = this;
    const picked = target ? spanRows(this.rowsIn(target.anchor.path), target.anchor).map((row) => row.key) : this.cursor.picked(drawn.rows);
    const pane = side.child(diffPane(colors, {
      rows: drawn.rows,
      heights: drawn.heights,
      widest: drawn.widest,
      type,
      columns: drawn.columns,
      scroll: this.scroll,
      onScroll: (cx) => this.follow(drawn, cx),
      shown,
      active: new Set(picked),
      onPress: (shift) => {
        this.shift = shift;
      },
      onPick: (key, cx) => this.pick(drawn.rows, key, cx),
      onWidth: (width, cx) => this.resize(width, cx)
    }));
    if (!target)
      return pane;
    return pane.child(composer(colors, {
      where: whereOf(target),
      code: target.code.split(`
`)[0] ?? "",
      type,
      field: this.field,
      buttons: this.composerButtons(target)
    }));
  }
  composerButtons(target) {
    return composerButtons(target).map(({ id, label, primary, action }) => ({
      id,
      label,
      primary,
      onClick: (cx) => this.act(action, target, cx)
    }));
  }
  act(action, target, cx) {
    if (action.kind === "delete")
      this.removeComment(target.anchor, cx);
    else if (action.kind === "address")
      this.address(cx);
    else if (action.kind === "keep")
      this.keepComment(cx, action.post);
    else
      this.closeComposer(cx);
  }
  sendButton(draft) {
    return {
      id: "review-send",
      label: sendLabel(draft, this.sending),
      primary: true,
      disabled: sendDisabled(draft, this.note.value(), this.sending),
      onClick: (cx) => this.send(cx)
    };
  }
  rowsIn(path) {
    return this.built.get(path)?.rows ?? [];
  }
  build(files, columns, cx) {
    const { edition } = this;
    const key = [files, columns, edition];
    if (this.building || sameParts(key, this.checked))
      return;
    this.checked = key;
    const { built } = this;
    const stale = staleFiles(files, built, columns, edition);
    if (stale.length === 0)
      return;
    this.building = true;
    cx.spawn(async (task) => {
      let shown = Date.now();
      try {
        for (const entry of stale) {
          if (edition !== this.edition)
            break;
          const made = attemptSync(() => buildFile(entry, columns, edition));
          if (!made.ok)
            this.broken = `${entry.file.path}: ${made.error}`;
          const failed = { signature: builtFrom(entry, columns, edition), rows: [], widest: 0 };
          built.set(entry.file.path, made.ok ? made.value : failed);
          this.version++;
          if (Date.now() - shown >= SHOW_EVERY) {
            shown = Date.now();
            task.notify();
          }
          await task.sleep(1);
        }
      } finally {
        this.building = false;
        task.notify();
      }
    });
  }
  drawnOf(files, columns, type) {
    const signature = `${this.version} ${files.length} ${type.size} ${columns}`;
    if (this.drawn?.signature === signature)
      return this.drawn;
    this.drawn = { signature, columns, ...listOf(files, this.built, (row) => rowHeight(row, type)) };
    return this.drawn;
  }
  follow(drawn, cx) {
    const path = fileAt(drawn.starts, this.scroll.offset().y + (drawn.heights[0] ?? 0));
    if (path === this.open)
      return;
    this.open = path;
    cx.notify();
  }
  keepRead(state) {
    if (showsAnotherDiff(this.reading, state))
      this.edition++;
    this.reading = state;
    this.kept.set(layerKey(this.subject), contentsOf(state));
  }
  load(cx, last) {
    const { subject } = this;
    const { place, branch } = this.request;
    const reading = startRead(this.reading, last);
    const { round } = reading;
    this.broken = null;
    this.keepRead(reading);
    cx.spawn(async (task) => {
      const arrive = (next) => {
        const moved = attemptSync(() => next(this.reading));
        this.keepRead(moved.ok ? moved.value : failedRead(this.reading, round, moved.error));
        task.notify();
      };
      await Promise.all([
        settle(() => readBranchDiff(place, branch, subject)).then((diff) => arrive((state) => withDiff(state, round, diff))),
        settle(() => readDiscussions(place, subject)).then((found) => arrive((state) => withDiscussions(state, round, found)))
      ]);
    });
  }
  show(drawn, path, cx) {
    const key = fileKey(path);
    const head = drawn.rows.findIndex((row) => row.key === key);
    if (head < 0)
      return;
    this.open = path;
    const scrolled = this.scroll.offset().y;
    const screen = this.scroll.viewport_size().height;
    this.scroll.scroll_to_item(rowToReveal(drawn.tops, drawn.heights, head, scrolled, screen), "top");
    cx.notify();
  }
  resize(width, cx) {
    if (Math.abs(width - this.width) < 1)
      return;
    this.width = width;
    cx.notify();
  }
  pick(rows, key, cx) {
    const row = rows.find((candidate) => candidate.key === key);
    if (!isPickable(row))
      return;
    if (row.kind === "line")
      this.cursor.set(row.key);
    if (this.shift && row.kind === "line" && this.extend(this.rowsIn(row.anchor.path), row.anchor, cx))
      return;
    this.compose(row, cx);
  }
  compose(row, cx) {
    this.keepTyped();
    const own = this.rowsIn(row.anchor.path);
    const written = commentAt(readDraft(this.key()), row.anchor);
    this.target = targetAt(own, row.anchor, written, answerOf(written, this.aboutAt(row.anchor)));
    this.field.set_value(written?.body ?? "");
    this.type("comment", this.field);
    cx.notify();
  }
  extend(rows, anchor, cx) {
    const { target } = this;
    if (!target || target.pivot.path !== anchor.path)
      return false;
    const span = spanBetween(rows, target.pivot, anchor);
    const stored = target.written ? commentAt(readDraft(this.key()), target.anchor) : undefined;
    const live = this.aboutAt(span);
    const moved = target.written && anchorKey(span) !== anchorKey(target.anchor);
    const about = moved ? movedAnswer(stored, live) : answerOf(stored, live);
    this.target = { ...target, anchor: span, code: quoteOf(spanRows(rows, span)), about };
    if (moved)
      this.moveComment(target.anchor, this.target);
    this.type("comment", this.field);
    cx.notify();
    return true;
  }
  aboutAt(anchor) {
    const [discussion] = discussionsAt(contentsOf(this.reading).discussions, anchor);
    return discussion ? aboutOf(discussion) : null;
  }
  moveComment(from, to) {
    const draft = readDraft(this.key());
    const written = commentAt(draft, from);
    if (!written)
      return;
    saveDraft(this.key(), withComment(withoutComment(draft, from), to.anchor, { ...written, code: to.code, about: to.about }));
  }
  fold(path, cx) {
    const folded = new Set(this.folded);
    if (!folded.delete(path))
      folded.add(path);
    this.folded = folded;
    cx.notify();
  }
  keepTyped(chosen) {
    const { target } = this;
    const body = this.field.value();
    if (!target || body.trim() === "")
      return;
    const draft = readDraft(this.key());
    const kept = keptComment(target, body, commentAt(draft, target.anchor), chosen);
    saveDraft(this.key(), withComment(draft, target.anchor, kept));
  }
  keepNote() {
    const draft = readDraft(this.key());
    if (draft.note === this.note.value())
      return;
    saveDraft(this.key(), withNote(draft, this.note.value()));
  }
  keepComment(cx, post) {
    this.keepTyped(post);
    this.closeComposer(cx);
  }
  address(cx) {
    this.field.set_value(ADDRESS2);
    this.keepComment(cx, "none");
  }
  removeComment(anchor, cx) {
    saveDraft(this.key(), withoutComment(readDraft(this.key()), anchor));
    this.closeComposer(cx);
  }
  closeComposer(cx) {
    this.target = null;
    this.field.set_value("");
    this.toDialog();
    cx.notify();
  }
  async listen(cx) {
    for (;; ) {
      const command = commandNamed(await nextCommand());
      cx.notify();
      if (command)
        this.run(command, cx);
    }
  }
  where() {
    return { commenting: this.target !== null, typingIn: this.handle.is_focused() ? null : this.typingIn };
  }
  watch(name, field, onBlur) {
    field.on("focus", (_event, cx) => {
      this.fieldUsed = true;
      this.typingIn = name;
      cx.notify();
    });
    field.on("blur", (_event, cx) => {
      if (this.typingIn === name)
        this.typingIn = null;
      onBlur?.();
      cx.notify();
    });
  }
  sheet(colors) {
    return v_flex6().w(SHEET_WIDTH).h_full().flex_none().border_l(1).border_color(colors.border).bg(colors.chrome).child(keySheet(colors, "review-keys-sheet", keyGroups(COMMANDS, SCOPES, scopesAt(this.where()))));
  }
  onKey(event, cx) {
    const press = { keystroke: event.keystroke, typed: event.key_char ?? null };
    const command = commandOn(COMMANDS, press, !this.handle.is_focused(), scopesAt(this.where()));
    if (command && this.run(command.id, cx))
      cx.stop_propagation();
  }
  run(command, cx) {
    const ran = attemptSync(() => this.commands[command](cx));
    reportFailure(`Could not run ${actionOf(REVIEW, command)}`, ran);
    return ran.ok && ran.value;
  }
  done(step) {
    step();
    return true;
  }
  readAgain(cx) {
    if (isReading(this.reading))
      return false;
    this.load(cx, contentsOf(this.reading));
    return true;
  }
  onList(cx, act) {
    const { drawn } = this;
    if (!drawn || this.target)
      return false;
    act(drawn);
    cx.notify();
    return true;
  }
  stepFile(step, cx) {
    return this.onList(cx, (list) => {
      const open = this.open ?? fileAt(list.starts, 0);
      const at = list.starts.findIndex((start) => start.path === open);
      const next = neighbor(list.starts, at < 0 ? null : at, step);
      if (!next)
        return;
      this.show(list, next.path, cx);
      this.cursor.toFile(list, next.path);
    });
  }
  stepPull(step, cx) {
    const { layers } = this.request;
    if (layers.length < 2)
      return false;
    const at = layers.findIndex((layer) => layer.url === this.subject?.url);
    const next = neighbor(layers, at < 0 ? null : at, step);
    if (next)
      this.turn(next, cx);
    return true;
  }
  commentOnPicked(cx) {
    if (this.target)
      return this.type("comment", this.field);
    const ends = this.cursor.ends(this.drawn?.rows ?? []);
    if (!ends)
      return false;
    this.compose(ends.pivot, cx);
    if (ends.head.key !== ends.pivot.key)
      this.extend(this.rowsIn(ends.head.anchor.path), ends.head.anchor, cx);
    return true;
  }
  keepOpen(cx) {
    if (!this.target)
      return false;
    this.keepComment(cx);
    return true;
  }
  pressButton(cx, wanted) {
    const { target } = this;
    const button = target ? composerButtons(target).find(wanted) : undefined;
    if (!target || !button)
      return false;
    this.act(button.action, target, cx);
    return true;
  }
  type(name, field) {
    this.typingIn = name;
    field.focus();
    return true;
  }
  toDialog() {
    this.typingIn = null;
    this.handle.focus();
  }
  back(cx) {
    if (this.target)
      this.keepComment(cx);
    else if (!this.handle.is_focused())
      this.toDialog();
    else if (this.keysShown)
      this.keysShown = false;
    else
      closeOverlay(this.overlay);
    cx.notify();
    return true;
  }
  toggleKeys(cx) {
    this.keysShown = !this.keysShown;
    cx.notify();
  }
  courier(key) {
    const { place, sendTo } = this.request;
    return {
      read: () => readDraft(key),
      save: (draft) => saveDraft(key, draft),
      post: (layer, about, body) => postReply(place, layer, about, body),
      send: (message) => deliver(sendTo, message)
    };
  }
  clearTyped(key) {
    if (key !== this.key())
      return;
    this.target = null;
    this.field.set_value("");
    this.note.set_value("");
  }
  send(cx) {
    if (this.sending.kind === "sending")
      return;
    this.keepTyped();
    this.keepNote();
    const key = this.key();
    const { subject } = this;
    if (isEmpty(readDraft(key)))
      return;
    const paths = (contentsOf(this.reading).diff?.files ?? NO_FILES).map((file) => file.path);
    const failure = `Could not send the review of ${this.request.title}`;
    const send = () => sendReview(this.courier(key), subject, paths);
    const sent = startSend(key, failure, send, () => this.showsSendOf(key));
    this.followSend(key, sent, cx);
  }
  joinSend(cx) {
    if (this.sending.kind === "sending")
      return;
    const key = this.key();
    const sent = sendUnderWay(key, () => this.showsSendOf(key));
    if (sent)
      this.followSend(key, sent, cx);
  }
  showsSendOf(key) {
    return !this.closed && key === this.key();
  }
  followSend(key, sent, cx) {
    this.sending = SENDING;
    cx.spawn(async (task) => {
      const delivered = await sent;
      task.notify();
      if (delivered.ok) {
        this.clearTyped(key);
        closeOverlay(this.overlay);
        return;
      }
      const shown = key === this.key();
      this.sending = shown ? sendFailed(delivered.error) : NOT_SENT;
      if (!shown)
        this.joinSend(task);
    });
    cx.notify();
  }
}

// src/review/request.ts
function parseLayer(value) {
  if (!isRecord(value) || typeof value.number !== "number")
    return null;
  const url = text(value.url);
  const title = text(value.title);
  const state = text(value.state);
  const base = text(value.base);
  const head = text(value.head);
  if (!url || !isPullUrl(url) || !title || !state || !base || !head)
    return null;
  return { number: value.number, url, title, state, base, head };
}
function parseStrings(value) {
  if (!Array.isArray(value) || value.length === 0)
    return null;
  const strings = value.filter((word) => typeof word === "string" && word !== "");
  return strings.length === value.length ? strings : null;
}
function parseRecipient(value) {
  const raw = asRecord(value);
  const terminal = text(raw.terminal);
  return terminal ? { terminal, command: parseStrings(raw.command) } : null;
}
function parsePlace(value) {
  const raw = asRecord(value);
  const folder = text(raw.folder);
  return folder?.startsWith("/") ? { folder, machine: text(raw.machine) } : null;
}
function parseRequest(value) {
  const raw = asRecord(value);
  const title = text(raw.title);
  const place = parsePlace(raw.place);
  const branch = text(raw.branch);
  const sendTo = parseRecipient(raw.sendTo);
  if (!title || !place || !branch || !sendTo)
    return null;
  const layers = Array.isArray(raw.layers) ? raw.layers.map(parseLayer).filter((layer) => layer !== null) : [];
  const opens = typeof raw.opens === "number" ? raw.opens : null;
  return { title, place, branch, layers, opens, sendTo };
}

// src/mods/review.ts
function dialogOf(cx) {
  if (checking())
    return null;
  const given = asRecord(props());
  const overlay = text(given.overlay);
  if (overlay === null)
    throw new Error("the review mod opens as an overlay only");
  const request = parseRequest(given.request);
  if (request === null)
    throw new Error("the review mod needs what to review: a request in its props");
  return new ReviewDialog(overlay, request, cx);
}

class Review extends View {
  dialog = null;
  init(_props, cx) {
    this.dialog = dialogOf(cx);
  }
  render(cx) {
    return this.dialog?.render(cx) ?? div10();
  }
  close() {
    this.dialog?.close();
  }
}
export {
  Review as default
};
