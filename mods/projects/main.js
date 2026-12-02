// src/mods/projects.ts
import { View, div as div11 } from "gpui-kit";
import { props } from "herdr";

// src/projects/host/background.ts
import { checking, setBadge, window } from "herdr";

// src/projects/host/agent.ts
import { appHome } from "herdr";

// src/kit/host.ts
import { exec, hc, readTextFile, run } from "herdr";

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
function settleSync(step) {
  return flat(attemptSync(step));
}
async function all(steps) {
  const values = [];
  for (const result of await Promise.all(steps)) {
    if (!result.ok)
      return result;
    values.push(result.value);
  }
  return ok(values);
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
function readText(path) {
  return attempt(() => readTextFile(path));
}
function runCommand(name, args) {
  return attemptSync(() => run(name, args));
}

// src/projects/model/agent-kit.ts
var KIT_VERSION = 2;
var LABELS = [
  "project",
  "role",
  "task",
  "title",
  "kit",
  "session",
  "folder",
  "state",
  "report",
  "report-turn",
  "handled",
  "resolved",
  "pulls"
];
function kitMark(label) {
  const version = label === null ? 0 : Number(label);
  if (version === KIT_VERSION)
    return null;
  return version > KIT_VERSION ? "newer kit" : "old kit";
}
function sessionKit(session) {
  return session.role === null ? null : kitMark(session.kit);
}
function staleMachines(sessions) {
  const old = sessions.filter((session) => !session.ended && sessionKit(session) === "old kit");
  return [...new Set(old.map((session) => session.machine))];
}
var STARTED = /^started \S+ as terminal (\S+)$/m;
function startedAddress(printed) {
  return STARTED.exec(printed)?.[1] ?? null;
}

// src/projects/mod.ts
var MOD = "projects";

// src/projects/host/agent.ts
var START_TIMEOUT = 180000;
var SEND_TIMEOUT = 120000;
function kitScript(name) {
  return `${appHome()}/mods/${MOD}/agent/${name}`;
}
function sendToSession(terminal, message) {
  return runProgram(kitScript("tell.sh"), [terminal, message], { timeout: SEND_TIMEOUT, name: "tell.sh" });
}
function startProject(name, machine, cwd) {
  const args = ["orchestrator", name, "--cwd", cwd, ...machine ? ["--on", machine] : []];
  return runProgram(kitScript("start.sh"), args, { timeout: START_TIMEOUT, name: "start.sh" });
}
function resolveThread(terminal) {
  return runProgram(kitScript("resolve.sh"), [terminal], { timeout: SEND_TIMEOUT, name: "resolve.sh" });
}
async function resumeThread(terminal) {
  const options = { timeout: START_TIMEOUT, name: "start.sh" };
  const started = await runProgram(kitScript("start.sh"), ["resume", terminal], options);
  if (!started.ok)
    return started;
  const address = startedAddress(started.value);
  return address === null ? fail(`start.sh did not name the thread's terminal: ${started.value}`) : ok(address);
}
function putKit(machine) {
  return runProgram(kitScript("put.sh"), machine ? [machine] : [], { timeout: START_TIMEOUT, name: "put.sh" });
}
function moveMemory(on, from, to) {
  const args = [from, to, ...on ? [on] : []];
  return runProgram(kitScript("move-memory.sh"), args, { timeout: START_TIMEOUT, name: "the move of the memory" });
}

// src/projects/host/commands.ts
import { nextCommand } from "herdr";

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
var GLOBAL = "global";
function boundKey(bindings, action, section) {
  const own = bindings.filter((binding) => binding.section === section);
  const direct = own.find((binding) => binding.action === action);
  if (direct)
    return direct.keys;
  const reaches = (binding) => !own.some((other) => sameKey(other.keys, binding.keys));
  const general = bindings.find((binding) => binding.section === GLOBAL && binding.action === action && reaches(binding));
  return general?.keys ?? null;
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
function reportFailureOf(title, work) {
  settle(work).then((outcome) => reportFailure(title, outcome));
}

// src/projects/model/commands.ts
var KEY_SECTION = "layout:projects";
var SCOPES = [
  { id: "layout", title: "In the layout" },
  { id: "thread", title: "On the open thread" },
  { id: "list", title: "In the thread list, once it has the keyboard" }
];
function scopesAt(where) {
  const open = where.threadOpen ? ["layout", "thread"] : ["layout"];
  return where.inList ? [...open, "list"] : open;
}
function scopesShown(where) {
  if (!where.inList)
    return SCOPES;
  return [...SCOPES.filter((scope) => scope.id === "list"), ...SCOPES.filter((scope) => scope.id !== "list")];
}
var VIM = {
  unlisted: true,
  family: "Keyboard to the pane on that side, on Vim's keys: Neovim and fzf get their own key instead"
};
var NAMED = [
  { id: "new", title: "New project", words: "start orchestrator", keys: ["cmd-shift-n"], scope: "layout" },
  {
    id: "next-waiting",
    title: "Next session that waits for you",
    words: "needs you blocked thread",
    keys: ["cmd-j"],
    scope: "layout"
  },
  { id: "next", title: "Next project", keys: ["cmd-alt-]"], scope: "layout" },
  { id: "prev", title: "Previous project", keys: ["cmd-alt-["], scope: "layout" },
  { id: "next-thread", title: "Next thread", words: "open", keys: ["cmd-]"], scope: "layout" },
  { id: "prev-thread", title: "Previous thread", words: "open", keys: ["cmd-["], scope: "layout" },
  {
    id: "threads",
    title: "Thread list, with the keyboard in it",
    words: "back all threads rows",
    keys: ["cmd-l"],
    scope: "layout"
  },
  {
    id: "left",
    title: "Keyboard to the pane on the left. From the right panel: to the orchestrator",
    words: "focus middle orchestrator",
    keys: ["cmd-alt-left"],
    scope: "layout"
  },
  {
    id: "right",
    title: "Keyboard to the pane on the right. From the last pane of the middle: to the right panel",
    words: "focus panel thread list",
    keys: ["cmd-alt-right"],
    scope: "layout"
  },
  { id: "vim-left", title: "Pane on the left, on Vim's key", keys: ["cmd-alt-h"], scope: "layout", ...VIM },
  { id: "vim-down", title: "Pane below, on Vim's key", keys: ["cmd-alt-j"], scope: "layout", ...VIM },
  { id: "vim-up", title: "Pane above, on Vim's key", keys: ["cmd-alt-k"], scope: "layout", ...VIM },
  { id: "vim-right", title: "Pane on the right, on Vim's key", keys: ["cmd-alt-l"], scope: "layout", ...VIM },
  { id: "rename-project", title: "Rename the project", keys: ["shift-f2"], scope: "layout" },
  {
    id: "files",
    title: "Files, under the thread in the right panel, else in the panel's tab",
    words: "drawer panel explorer",
    keys: ["cmd-shift-e"],
    scope: "layout"
  },
  {
    id: "changes",
    title: "Changes, under the thread in the right panel, else in the panel's tab",
    words: "drawer panel git",
    keys: ["cmd-shift-g"],
    scope: "layout"
  },
  { id: "panel", title: "Show or hide the right panel", words: "threads toggle", keys: ["cmd-alt-b"], scope: "layout" },
  { id: "keys", title: "Show these keys, or hide them", words: "shortcuts help", keys: ["cmd-/"], scope: "layout" },
  {
    id: "review",
    title: "Review the open thread",
    words: "diff comment code branch",
    keys: ["cmd-r"],
    scope: "thread"
  },
  {
    id: "pull-request",
    title: "Open the pull request of the open thread in the browser",
    words: "github pr",
    keys: ["cmd-o"],
    scope: "thread"
  },
  {
    id: "resolve",
    title: "Resolve the open thread, or resume it when its session ended",
    words: "done put away archive end session continue",
    keys: ["cmd-e"],
    scope: "thread"
  },
  { id: "rename-thread", title: "Rename the open thread", keys: ["f2"], scope: "thread" }
];
var PLACES = 9;
var SELECT_PREFIX = "select-";
var SELECT_NAME = /^select-([1-9])$/;
var SELECT = Array.from({ length: PLACES }, (_, index) => ({
  id: `${SELECT_PREFIX}${index + 1}`,
  title: `Show project ${index + 1}`,
  keys: [`cmd-${index + 1}`],
  scope: "layout",
  unlisted: true,
  family: "Show the project at that place of the list"
}));
var LIST = [
  { id: "list-down", title: "Next row", keys: ["j", "down"], scope: "list", unlisted: true },
  { id: "list-up", title: "Previous row", keys: ["k", "up"], scope: "list", unlisted: true },
  {
    id: "list-open",
    title: "Open the thread, or resume it when its session ended. On a folded group: open it",
    keys: ["enter", "l", "right"],
    scope: "list",
    unlisted: true
  },
  {
    id: "list-resolve",
    title: "Resolve the thread, or resume it when its session ended",
    keys: ["e"],
    scope: "list",
    unlisted: true
  },
  { id: "list-review", title: "Review the thread", keys: ["r"], scope: "list", unlisted: true },
  {
    id: "list-pull-request",
    title: "Open the pull request of the thread in the browser",
    keys: ["o"],
    scope: "list",
    unlisted: true
  },
  {
    id: "list-leave",
    title: "Keyboard back to the orchestrator",
    keys: ["escape", "h", "left"],
    scope: "list",
    unlisted: true
  }
];
var NAMED_COMMANDS = NAMED;
var LIST_COMMANDS = LIST;
var BOUND_COMMANDS = [...NAMED, ...SELECT];
var COMMANDS = [...BOUND_COMMANDS, ...LIST];
function listCommand(name) {
  return LIST_COMMANDS.find((command) => command.id === name)?.id ?? null;
}
var TAKE_LIST = "list-take";
var EARLIER = new Map([
  ["orchestrator", "left"],
  ["thread", "right"]
]);
function namedCommand(name) {
  const id = EARLIER.get(name) ?? name;
  return NAMED_COMMANDS.find((command) => command.id === id)?.id ?? null;
}
function namesOf(id) {
  return [id, ...[...EARLIER].filter(([, now]) => now === id).map(([was]) => was)];
}
var HAND_OVER = "hand-over";
function selectedPlace(name) {
  const digit = SELECT_NAME.exec(name)?.[1];
  return digit === undefined ? null : Number(digit) - 1;
}

// src/kit/handed.ts
function emptyDesk() {
  return { waiting: [], running: new Map, offers: new Set };
}
var TAKEN_WITHIN = 5000;
function stays(desk) {
  return desk.offers.size > 0;
}
function offer(desk, wake, gone) {
  desk.offers.add(wake);
  return () => {
    desk.offers.delete(wake);
    const own = [...desk.running].filter(([, taker]) => taker === wake).map(([handed]) => handed);
    for (const handed of own)
      desk.running.delete(handed);
    const left = stays(desk) ? own : [...desk.waiting.splice(0), ...own];
    for (const handed of left)
      handed.tell(fail(gone));
  };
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
function take(desk, wake, now, notTaken) {
  for (const handed of desk.waiting.splice(0)) {
    if (now - handed.at > TAKEN_WITHIN) {
      handed.tell(fail(notTaken));
      continue;
    }
    desk.running.set(handed, wake);
    settle(handed.run).then((outcome) => {
      if (desk.running.delete(handed))
        handed.tell(outcome);
    });
  }
}

// src/kit/hand-over.ts
function desk() {
  return globalThis.batonHandOver1 ??= emptyDesk();
}
function stay(wake, gone) {
  return offer(desk(), wake, gone);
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
function runHanded(wake, notTaken) {
  take(desk(), wake, Date.now(), notTaken);
}

// src/projects/host/hand-over.ts
var NOT_TAKEN = "The project list did not take the step in time. Show the project list, then try again.";
var GONE = "The project list closed before the step ended. Check what the step did, then try again.";
var wake = () => runCommand(actionOf(MOD, HAND_OVER), {});
function takeHandedWork() {
  runHanded(wake, NOT_TAKEN);
}
function stayForHandedWork(cx) {
  cx.timer.every(TAKEN_WITHIN / 2, takeHandedWork);
  return stay(wake, GONE);
}

// src/projects/host/list-keyboard.ts
var hasKeyboard = null;
var comesFrom = null;
function offerListKeyboard(has) {
  hasKeyboard = has;
  return () => {
    if (hasKeyboard === has)
      hasKeyboard = null;
  };
}
function listHasKeyboard() {
  return hasKeyboard?.() ?? false;
}
function takeListKeyboard(from) {
  if (hasKeyboard === null)
    return false;
  comesFrom = from;
  reportFailure("Could not move the keyboard to the thread list", runCommand(actionOf(MOD, TAKE_LIST), {}));
  return true;
}
function takenFrom() {
  const from = comesFrom;
  comesFrom = null;
  return from;
}

// src/projects/host/panel.ts
import { appHome as appHome2, layout, shared as shared2 } from "herdr";

// src/projects/model/layout-tree.ts
var PANEL = "panel";
var PANEL_STACK = "panel-body";
var THREAD_LIST = "threads";
var THREAD = "thread";
var THREAD_TERMINAL = "thread-terminal";
var THREAD_DRAWER = "thread-drawer";
var THREAD_HEAD_HEIGHT = 56;
function shownThread(panel) {
  return panel.hidden || panel.active !== THREAD ? null : panel.thread;
}
function findNode(node, id) {
  if (!node || node.id === id)
    return node;
  for (const child of node.children ?? []) {
    const found = findNode(child, id);
    if (found)
      return found;
  }
  return;
}
function threadView(terminal) {
  return {
    id: THREAD,
    type: "column",
    resizable: false,
    children: [
      {
        id: "thread-head",
        type: "block",
        size: { px: THREAD_HEAD_HEIGHT },
        content: { mod: MOD, props: { part: "thread-head" } }
      },
      { id: THREAD_TERMINAL, type: "block", size: { weight: 3 }, content: { terminal } },
      {
        id: THREAD_DRAWER,
        type: "stack",
        size: { weight: 2 },
        hidden: true,
        active: "thread-files",
        children: [
          { id: "thread-files", type: "block", content: { mod: "files" } },
          { id: "thread-changes", type: "block", content: { mod: "changes" } }
        ]
      }
    ]
  };
}
function withThread(node, terminal) {
  if (!node.children)
    return node;
  const children = node.children.filter((child) => child.id !== THREAD).map((child) => withThread(child, terminal));
  if (node.id !== PANEL_STACK || terminal === null)
    return { ...node, children };
  return { ...node, children: [...children, threadView(terminal)] };
}

// src/projects/host/store.ts
import { setShared, shared } from "herdr";

// src/kit/github.ts
var PULL_URL = /^https:\/\/([^/\s]+)\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)$/;
function isPullUrl(word) {
  return PULL_URL.test(word);
}

// src/projects/model/pulls.ts
var STAGE_WORDS = {
  draft: "draft",
  review: "in review",
  changes: "changes requested",
  landing: "landing",
  merged: "merged",
  closed: "closed"
};
var PULL_FIELDS = "number,url,state,isDraft,reviewDecision,autoMergeRequest,baseRefName,headRefName,title";
var MAX_DECLARED = 8;
function isStage(word) {
  return typeof word === "string" && word in STAGE_WORDS;
}
function stageOf(raw) {
  if (raw.state === "MERGED")
    return "merged";
  if (raw.state === "CLOSED")
    return "closed";
  if (raw.isDraft === true)
    return "draft";
  if (raw.reviewDecision === "CHANGES_REQUESTED")
    return "changes";
  if (raw.reviewDecision === "APPROVED")
    return "landing";
  if (raw.reviewDecision === "REVIEW_REQUIRED")
    return "review";
  return isRecord(raw.autoMergeRequest) ? "landing" : "review";
}
function parsePull(value) {
  if (!isRecord(value) || typeof value.number !== "number" || typeof value.url !== "string")
    return null;
  const title = text(value.title);
  const base = text(value.base) ?? text(value.baseRefName);
  const head = text(value.head) ?? text(value.headRefName);
  if (!title || !base || !head)
    return null;
  return {
    number: value.number,
    url: value.url,
    title,
    stage: isStage(value.stage) ? value.stage : stageOf(value),
    base,
    head
  };
}
function parsePulls(value) {
  return parseRecord(value, (pull) => parsePull(pull) ?? undefined);
}
function parseDeclared(label) {
  if (typeof label !== "string")
    return [];
  const urls = label.split(/\s+/).filter(isPullUrl);
  return [...new Set(urls)].slice(0, MAX_DECLARED);
}
function refsOf(terminal, declared) {
  if (declared.length === 0)
    return [{ kind: "branch", terminal }];
  return declared.map((url) => ({ kind: "declared", url }));
}
function refKey(ref) {
  return ref.kind === "declared" ? ref.url : ref.terminal;
}
function depth(pull, pulls) {
  let steps = 0;
  let below = pulls.find((other) => other.head === pull.base);
  while (below && steps < pulls.length) {
    steps++;
    const { base } = below;
    below = pulls.find((other) => other.head === base);
  }
  return steps;
}
function orderStack(pulls) {
  const depths = new Map(pulls.map((pull) => [pull, depth(pull, pulls)]));
  return [...pulls].sort((a, b) => (depths.get(a) ?? 0) - (depths.get(b) ?? 0) || a.number - b.number);
}
function stackOf(refs, known) {
  const found = refs.map((ref) => known[refKey(ref)]).filter((pull) => pull !== undefined);
  return orderStack([...new Map(found.map((pull) => [pull.url, pull])).values()]);
}
var LEAD_ORDER = ["review", "changes", "draft", "landing", "merged", "closed"];
function leadPull(stack) {
  for (const stage of LEAD_ORDER) {
    const pull = stack.find((candidate) => candidate.stage === stage);
    if (pull)
      return pull;
  }
  return null;
}
function openPulls(stack) {
  return stack.filter((pull) => pull.stage !== "merged" && pull.stage !== "closed");
}
function stageLabel(stage) {
  return STAGE_WORDS[stage];
}
function stackLabel(stack) {
  const runs = [];
  for (const pull of stack) {
    const last = runs[runs.length - 1];
    if (last?.stage === pull.stage)
      last.numbers.push(`#${pull.number}`);
    else
      runs.push({ numbers: [`#${pull.number}`], stage: pull.stage });
  }
  return runs.length ? runs.map((run) => `${run.numbers.join(" ")} ${STAGE_WORDS[run.stage]}`).join(", ") : null;
}

// src/projects/model/status.ts
var GROUPS = [
  { id: "review", label: "Ready for review" },
  { id: "waiting", label: "Waiting on you" },
  { id: "finished", label: "Finished" },
  { id: "working", label: "Working" },
  { id: "landing", label: "Landing" },
  { id: "idle", label: "Idle" },
  { id: "resolved", label: "Resolved" }
];
var URGENCY = { blocked: 3, done: 2, working: 1, idle: 0 };
function isStatus(word) {
  return typeof word === "string" && word in URGENCY;
}
function parseStatus(word) {
  if (word === "error")
    return "blocked";
  return isStatus(word) ? word : null;
}
function parseReported(word) {
  return word === "done" || word === "review" || word === "needs-you" ? word : null;
}
function withReport(status, reported) {
  return reported === "needs-you" && status !== "working" ? "blocked" : status;
}
function mostUrgent(statuses) {
  let top = null;
  for (const status of statuses) {
    if (status && (!top || URGENCY[status] > URGENCY[top]))
      top = status;
  }
  return top;
}
function attention(status) {
  return status === "idle" ? null : status;
}
function isBusy(status) {
  return status === "working" || status === "blocked";
}
function groupOf(status, resolved, pull = null) {
  if (resolved)
    return "resolved";
  if (status === "blocked")
    return "waiting";
  if (status === "working")
    return "working";
  if (pull === "review")
    return "review";
  if (pull === "landing")
    return "landing";
  return status === "done" ? "finished" : "idle";
}
function isWaiting(session) {
  return groupOf(session.status, session.resolved) === "waiting";
}
var YOURS = ["review", "waiting"];
function isYourMove(group) {
  return YOURS.includes(group);
}
function groupLabel(group) {
  return GROUPS.find((candidate) => candidate.id === group)?.label ?? group;
}

// src/projects/model/terminal.ts
var THREAD_ROLE = "thread";
var STARTING = 60000;
function currentReport(labels, turn) {
  return String(labels["report-turn"]) === String(turn) ? parseReported(labels.state) : null;
}
function machineOf(address) {
  const slash = address.indexOf("/");
  return slash < 0 ? null : address.slice(0, slash);
}
function lostAgent(raw, agent, now) {
  if (agent || parseStatus(raw.status) !== null)
    return false;
  return typeof raw.created_ms === "number" && now - raw.created_ms > STARTING;
}
function parseTerminal(raw, now) {
  const address = text(raw.address);
  const labels = asRecord(raw.labels);
  const role = text(labels.role);
  const live = raw.state === "live";
  if (!address || !live && role !== THREAD_ROLE)
    return null;
  const agent = asRecord(raw.program).agent === true;
  return {
    address,
    machine: machineOf(address),
    name: text(raw.name),
    title: text(raw.title) ?? "",
    status: parseStatus(raw.status),
    activity: text(asRecord(raw.report).msg),
    since: typeof raw.status_ms === "number" ? raw.status_ms : null,
    agent,
    project: text(labels.project),
    role,
    heading: text(labels.title),
    reported: currentReport(labels, raw.turn),
    resolved: labels.resolved === "true",
    declared: parseDeclared(labels.pulls),
    kit: text(labels.kit),
    live,
    ended: role !== null && (!live || lostAgent(raw, agent, now))
  };
}

// src/projects/model/ended.ts
var THREADS = `role=${THREAD_ROLE}`;
var RESOLVED = "resolved=true";
var KEPT = ["address", "name", "state", "labels", "turn", "status_ms", "created_ms"];
function isFinished(raw) {
  return text(raw.address) !== null && raw.state === "finished";
}
function addressOf(raw) {
  return String(raw.address);
}
function listedTerminals(listed) {
  const { terminals } = asRecord(listed);
  return Array.isArray(terminals) ? terminals.filter(isRecord).filter((raw) => text(raw.address) !== null) : [];
}
function listedAddresses(listed) {
  return listedTerminals(listed).map(addressOf);
}
function endedAddresses(threads, resolved) {
  const putAway = new Set(listedAddresses(resolved));
  return listedTerminals(threads).filter(isFinished).filter((terminal) => putAway.has(addressOf(terminal)) || terminal.reason !== "killed").map(addressOf);
}
function endedRecord(got) {
  const raw = asRecord(got);
  if (!isFinished(raw))
    return null;
  return Object.fromEntries(KEPT.filter((field) => (field in raw)).map((field) => [field, raw[field]]));
}
function recordAfter(got, known) {
  return got.ok ? endedRecord(got.value) : known ?? null;
}
function parseEnded(value) {
  return Array.isArray(value) ? value.filter(isRecord).filter(isFinished) : [];
}
function planEnded(listed, known, again) {
  const there = new Set(listed);
  const settled = (record) => asRecord(record.labels).resolved === "true";
  const keep = again ? [] : known.filter((record) => there.has(addressOf(record)) && settled(record));
  const kept = new Set(keep.map(addressOf));
  return { keep, ask: listed.filter((address) => !kept.has(address)) };
}
function nameKey(raw) {
  const name = text(raw.name);
  return name === null ? null : `${machineOf(addressOf(raw)) ?? ""}:${name}`;
}
function withEnded(live, ended) {
  const addresses = new Set(live.map((terminal) => terminal.address));
  const names = new Set(live.map(nameKey).filter((name) => name !== null));
  const named = (record) => names.has(nameKey(record) ?? "");
  const behind = (record) => addresses.has(record.address) || named(record);
  return [...live, ...ended.filter((record) => !behind(record))];
}
function orderEnded(records) {
  return [...records].sort((a, b) => addressOf(a).localeCompare(addressOf(b)));
}
function liveKey(addresses) {
  return [...addresses].sort().join(" ");
}

// src/projects/model/projects.ts
var ORCHESTRATOR = "orchestrator";
var LOCAL = "local";
var NAME = /^[a-z0-9][a-z0-9-]{0,15}$/;
var NAME_RULE = "Use lowercase letters, digits and hyphens, 16 characters at most.";
function isLead(member) {
  return member.role === ORCHESTRATOR;
}
function leadOf(project) {
  return project.members.find(isLead);
}
function threadsOf(project) {
  return project.members.filter((member) => !isLead(member));
}
function waitingOn(project) {
  return threadsOf(project).filter(isWaiting).length;
}
function nameProblem(name, others) {
  if (!NAME.test(name))
    return NAME_RULE;
  return others.includes(name) ? `A project named ${name} exists already.` : null;
}
function projectsOf(terminals) {
  const byName = new Map;
  for (const terminal of terminals) {
    if (!terminal.project)
      continue;
    byName.set(terminal.project, [...byName.get(terminal.project) ?? [], terminal]);
  }
  return [...byName.entries()].filter(([, members]) => members.some((member) => member.live)).sort(([a], [b]) => a.localeCompare(b)).map(([name, members]) => ({
    name,
    members: [...members.filter(isLead), ...members.filter((member) => !isLead(member))],
    machines: [...new Set(members.map((member) => member.machine))]
  }));
}
function shownProject(projects, focused) {
  if (focused === null)
    return null;
  return projects.find((project) => project.members.some((member) => member.address === focused)) ?? null;
}
function parseOrder(value) {
  return Array.isArray(value) ? value.filter((name) => typeof name === "string") : [];
}
function orderProjects(projects, order) {
  const place = new Map(order.map((name, index) => [name, index]));
  const rank = (project) => place.get(project.name) ?? order.length;
  return [...projects].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
function moveProject(names, moved, target) {
  const rest = names.filter((name) => name !== moved);
  const at = rest.indexOf(target);
  if (at < 0 || !names.includes(moved))
    return [...names];
  const after = names.indexOf(moved) < names.indexOf(target);
  return [...rest.slice(0, at + (after ? 1 : 0)), moved, ...rest.slice(at + (after ? 1 : 0))];
}
function renameInOrder(order, from, to) {
  return order.map((name) => name === from ? to : name);
}

// src/projects/model/views.ts
function parseViews(value) {
  return parseRecord(value, (thread) => typeof thread === "string" || thread === null ? thread : undefined);
}
function withView(views, project, thread) {
  return { ...views, [project]: thread };
}
function rememberedThread(views, project, threads) {
  const thread = views[project] ?? null;
  return thread !== null && threads.includes(thread) ? thread : null;
}
function awaitsResumed(view, resumed) {
  if (view.active === THREAD_LIST)
    return view.project === resumed.project;
  if (view.active !== THREAD)
    return false;
  return view.thread === resumed.key || !view.known;
}
function keyboardLeft(focused, ended) {
  return focused === null || focused === ended;
}
function withRename(views, from, to) {
  if (!(from in views))
    return views;
  const { [from]: open = null, ...rest } = views;
  return withView(rest, to, open);
}

// src/projects/host/store.ts
var ORDER = `${MOD}.order`;
var VIEWS = `${MOD}.views`;
var PULLS = `${MOD}.pulls`;
var APPLIED = `${MOD}.layout`;
var ENDED = `${MOD}.ended`;
var STEPPING = `${MOD}.stepping`;
function readOrder() {
  return parseOrder(shared(ORDER));
}
function saveOrder(order) {
  setShared(ORDER, order);
}
function readViews() {
  return parseViews(shared(VIEWS));
}
function saveView(project, thread) {
  const views = readViews();
  if ((views[project] ?? null) !== thread)
    setShared(VIEWS, withView(views, project, thread));
}
function readPulls() {
  return parsePulls(shared(PULLS));
}
function savePulls(pulls, known) {
  if (JSON.stringify(pulls) !== JSON.stringify(known))
    setShared(PULLS, pulls);
}
function readEnded() {
  return parseEnded(shared(ENDED));
}
function saveEnded(ended, known) {
  if (JSON.stringify(ended) !== JSON.stringify(known))
    setShared(ENDED, ended);
}
function publishStepping(terminals) {
  setShared(STEPPING, terminals);
}
function isApplied(base) {
  return shared(APPLIED) === base;
}
function saveApplied(base) {
  setShared(APPLIED, base);
}
function renameStored(from, to) {
  saveOrder(renameInOrder(readOrder(), from, to));
  setShared(VIEWS, withRename(readViews(), from, to));
}

// src/projects/host/panel.ts
var BASE = `mods/${MOD}/layout.json`;
var SETTLE = 60;
function asNode(value) {
  return isRecord(value) ? value : undefined;
}
function shownLayout() {
  return shared2("layout") === MOD ? asNode(layout()) : undefined;
}
function isHidden(node) {
  return node === undefined || node.hidden === true;
}
function shownDrawer(drawer) {
  return isHidden(drawer) ? null : drawer?.active ?? null;
}
function readPanel() {
  const root = shownLayout();
  return {
    hidden: isHidden(findNode(root, PANEL)),
    active: findNode(root, PANEL_STACK)?.active ?? null,
    thread: findNode(root, THREAD_TERMINAL)?.content?.terminal ?? null,
    drawer: shownDrawer(findNode(root, THREAD_DRAWER))
  };
}
function selectPanel(panel) {
  return runCommand("layout.select", { stack: PANEL_STACK, child: panel });
}
function togglePanel() {
  return runCommand("layout.toggle", { id: PANEL });
}
function showPanel() {
  return runCommand("layout.show", { id: PANEL });
}
function toggleDrawer(drawer) {
  if (readPanel().drawer === drawer)
    return runCommand("layout.hide", { id: THREAD_DRAWER });
  const selected = runCommand("layout.select", { stack: THREAD_DRAWER, child: drawer });
  return selected.ok ? runCommand("layout.show", { id: THREAD_DRAWER }) : selected;
}
function focusTerminal(terminal) {
  return runCommand("pane.focus", { terminal });
}
function setLayout(tree, thread) {
  return runCommand("layout.set", { layout: withThread(tree, thread) });
}
function showThreadInPanel(terminal, focus) {
  const shown = shownLayout();
  if (!shown)
    return DONE;
  const set = setLayout(shown, terminal);
  if (!set.ok)
    return set;
  const selected = selectPanel(THREAD);
  if (!selected.ok || !focus)
    return selected;
  const visible = showPanel();
  return visible.ok ? focusTerminal(terminal) : visible;
}
function parseBase(base) {
  const read = parseJson(base);
  if (!read.ok)
    return read;
  const tree = asNode(read.value);
  return tree ? ok(tree) : fail(`${BASE} does not hold a layout`);
}
async function syncLayout() {
  const base = await readText(`${appHome2()}/${BASE}`);
  if (!base.ok)
    return base;
  if (base.value === null)
    return fail(`${BASE} is missing`);
  if (isApplied(base.value) || !shownLayout())
    return DONE;
  const tree = parseBase(base.value);
  if (!tree.ok)
    return tree;
  const set = setLayout(tree.value, readPanel().thread);
  if (set.ok)
    saveApplied(base.value);
  return set;
}

// src/projects/host/snapshot.ts
import { agents, focused, machines, panes, spaces, terminals } from "herdr";

// src/projects/model/scene.ts
function buildScene(snapshot, order) {
  const projects = orderProjects(projectsOf(snapshot.terminals), order);
  return { snapshot, projects, shown: shownProject(projects, snapshot.focused) };
}
function usualFolder(snapshot, machine) {
  const space = snapshot.spaces.find((candidate) => candidate.machine === machine);
  if (!space)
    return null;
  const tabs = new Set(space.tabs.map((tab) => tab.id));
  const live = snapshot.panes.find((pane) => tabs.has(pane.tab) && pane.cwd)?.cwd;
  return live ?? (space.folder || null);
}

// src/projects/host/snapshot.ts
function isPresent(value) {
  return value !== null;
}
function shownStatus(terminal, listed) {
  const status = withReport(listed.get(terminal.address) ?? terminal.status, terminal.reported);
  return status === terminal.status ? terminal : { ...terminal, status };
}
function readSnapshot() {
  const listed = agents();
  const statuses = new Map(listed.map((agent) => [agent.address, agent.status]));
  const now = Date.now();
  return {
    spaces: spaces(),
    panes: panes(),
    agents: listed,
    terminals: withEnded(terminals(), readEnded()).map((terminal) => parseTerminal(terminal, now)).filter(isPresent).map((terminal) => shownStatus(terminal, statuses)),
    pulls: readPulls(),
    focused: focused()?.terminal ?? null
  };
}
function readMachines() {
  return machines().filter((machine) => machine.layout !== "loading").map((machine) => ({ name: machine.name, offline: machine.layout === "unavailable" }));
}
function readOffline() {
  return new Set(readMachines().filter((machine) => machine.offline).map((machine) => machine.name));
}
function readScene() {
  return buildScene(readSnapshot(), readOrder());
}

// src/kit/step.ts
function neighbor(items, from, step) {
  const count = items.length;
  const start = from ?? (step === 1 ? -1 : 0);
  return items[(start + step + count) % count];
}

// src/projects/model/thread-order.ts
function longestFirst(a, b) {
  return (a.since ?? Number.POSITIVE_INFINITY) - (b.since ?? Number.POSITIVE_INFINITY);
}
var QUEUES = ["review", "waiting", "finished"];
function groupThreads(threads) {
  return GROUPS.map((group) => {
    const members = threads.filter((thread) => thread.group === group.id);
    return { ...group, threads: QUEUES.includes(group.id) ? members.sort(longestFirst) : members };
  }).filter((group) => group.threads.length > 0);
}
function agentOrder(agents, shown) {
  const place = new Map(shown.map((thread, index) => [thread.key, index]));
  const rank = (agent) => place.get(agent.address) ?? Number.POSITIVE_INFINITY;
  return [...agents].sort((a, b) => rank(a) - rank(b)).map((agent) => agent.address);
}
function steppedThread(threads, open, step) {
  const order = groupThreads(threads).flatMap((group) => group.threads).filter((thread) => !thread.resolved && thread.opens !== null);
  const at = order.findIndex((thread) => thread.key === open);
  return neighbor(order, at < 0 ? null : at, step);
}

// src/kit/text.ts
function stripGlyph(text) {
  return text.replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").trim();
}
function joinParts(parts) {
  return parts.filter((part) => part !== null).join(" · ") || null;
}
function count(amount, noun) {
  return `${amount} ${noun}${amount === 1 ? "" : "s"}`;
}

// src/projects/model/naming.ts
function givenName(seat) {
  if (seat.pane.name)
    return seat.pane.name;
  const tab = seat.home?.tab;
  return tab?.named && tab.name !== seat.pane.program.name ? tab.name : null;
}
function ownName(terminal) {
  return terminal.heading ?? terminal.name ?? (stripGlyph(terminal.title) || terminal.address);
}
function sessionTitle(terminal, seat) {
  return (seat && givenName(seat)) ?? ownName(terminal);
}

// src/projects/model/seats.ts
function leadPanes(panes) {
  const leads = new Map;
  for (const pane of panes) {
    if (!pane.terminal)
      continue;
    const current = leads.get(pane.tab);
    if (!current || !current.program.agent && pane.program.agent)
      leads.set(pane.tab, pane);
  }
  return leads;
}
function seats(snapshot) {
  const leads = leadPanes(snapshot.panes);
  const homes = new Map(snapshot.spaces.flatMap((space) => space.tabs.map((tab) => [tab.id, { tab, space }])));
  const seated = new Map;
  for (const pane of snapshot.panes) {
    if (!pane.terminal)
      continue;
    const home = leads.get(pane.tab) === pane ? homes.get(pane.tab) : undefined;
    seated.set(pane.terminal, { pane, home: home ?? null });
  }
  return seated;
}
function ownTab(seat) {
  const home = seat?.home;
  return home ? { id: home.tab.id, space: home.space.id } : null;
}
function changedAt(terminal, seat) {
  return seat?.home?.tab.changed_at ?? terminal.since;
}
function place(pane) {
  return pane.terminal && pane.cwd ? `${machineOf(pane.terminal) ?? ""}:${pane.cwd}` : null;
}
function sharedFolders(snapshot) {
  const sessions = new Set(snapshot.terminals.filter((terminal) => terminal.project).map((terminal) => terminal.address));
  const seen = new Set;
  const shared = new Set;
  for (const pane of snapshot.panes) {
    const key = sessions.has(pane.terminal ?? "") ? place(pane) : null;
    if (key === null)
      continue;
    (seen.has(key) ? shared : seen).add(key);
  }
  return shared;
}
function checkout(seat, shared) {
  const { cwd, branch } = seat?.pane ?? {};
  if (!seat || !cwd || !branch || shared.has(place(seat.pane) ?? ""))
    return null;
  return { folder: cwd, branch };
}
var placesOf = new WeakMap;
function places(snapshot) {
  const known = placesOf.get(snapshot);
  if (known)
    return known;
  const found = { seated: seats(snapshot), shared: sharedFolders(snapshot) };
  placesOf.set(snapshot, found);
  return found;
}

// src/projects/model/threads.ts
function note(terminal) {
  if (!terminal.activity || !isBusy(terminal.status))
    return null;
  return stripGlyph(terminal.activity) || null;
}
function runsAgent(terminal) {
  return !terminal.ended && (terminal.agent || terminal.status !== null);
}
function showsIn(terminal, alone) {
  if (!terminal.live)
    return null;
  return alone ? "pane" : "panel";
}
function kitOf(terminal) {
  return terminal.ended ? null : sessionKit(terminal);
}
function projectThreads(snapshot, project) {
  const { seated, shared } = places(snapshot);
  const spread = project.machines.length > 1;
  const lead = leadOf(project);
  const beside = lead !== undefined && seated.has(lead.address);
  return threadsOf(project).map((member) => {
    const seat = seated.get(member.address);
    const refs = refsOf(member.address, member.declared);
    const pulls = stackOf(refs, snapshot.pulls);
    return {
      key: member.address,
      project: project.name,
      title: sessionTitle(member, seat),
      status: member.status,
      agent: runsAgent(member),
      active: member.address === snapshot.focused,
      resolved: member.resolved,
      ended: member.ended,
      pane: seat?.pane.pane ?? null,
      tab: ownTab(seat),
      note: note(member),
      aside: spread ? member.machine ?? LOCAL : null,
      kit: kitOf(member),
      since: changedAt(member, seat),
      checkout: checkout(seat, shared),
      refs,
      pulls,
      opens: showsIn(member, seat !== undefined && !beside),
      group: groupOf(member.status, member.resolved, leadPull(pulls)?.stage)
    };
  });
}
function stepsOf(thread) {
  if (thread.ended)
    return thread.resolved ? ["resume"] : ["resume", "resolve"];
  return thread.resolved ? ["resolve", "reopen"] : ["resolve"];
}
function ownerOf(projects, address) {
  return projects.find((project) => project.members.some((member) => member.address === address));
}
function threadAt(snapshot, projects, address) {
  const owner = ownerOf(projects, address);
  return owner && projectThreads(snapshot, owner).find((thread) => thread.key === address);
}
function openThreadOf(snapshot, projects, shown) {
  return threadAt(snapshot, projects, snapshot.focused) ?? threadAt(snapshot, projects, shown);
}
function projectHome(snapshot, project) {
  const { seated } = places(snapshot);
  return project.members.find((member) => seated.has(member.address))?.address ?? null;
}

// src/projects/model/waits.ts
function waits(snapshot, projects) {
  return projects.flatMap((project) => {
    const waiting = project.members.filter((member) => member.live && isWaiting(member));
    if (waiting.length === 0)
      return [];
    const threads = new Map(projectThreads(snapshot, project).map((thread) => [thread.key, thread]));
    return waiting.map((member) => {
      const thread = threads.get(member.address);
      return { terminal: member.address, project: project.name, since: thread ? thread.since : member.since };
    });
  }).sort(longestFirst);
}
function nextWait(all, focused) {
  const at = all.findIndex((wait) => wait.terminal === focused);
  return all[(at + 1) % all.length];
}

// src/projects/host/navigation.ts
function remember(project, thread) {
  if (project !== undefined)
    saveView(project, thread);
}
function reportView(outcome) {
  reportFailure("Could not change what the window shows", outcome);
}
function showInPanel(terminal, focus) {
  reportFailure("Could not open the thread", settleSync(() => showThreadInPanel(terminal, focus)));
}
function openThread(thread) {
  if (thread.opens === null)
    return;
  if (thread.opens === "pane") {
    reportView(focusTerminal(thread.key));
    return;
  }
  remember(thread.project, thread.key);
  showInPanel(thread.key, true);
}
function panelView() {
  const { snapshot, projects, shown } = readScene();
  const { active, thread } = readPanel();
  const known = threadAt(snapshot, projects, thread) !== undefined;
  return { active, thread, known, project: shown?.name ?? null };
}
function showResumed(thread, terminal, typing) {
  if (!awaitsResumed(panelView(), thread))
    return DONE;
  remember(thread.project, terminal);
  const focus = listHasKeyboard() || typing && keyboardLeft(readScene().snapshot.focused, thread.key);
  return settleSync(() => showThreadInPanel(terminal, focus));
}
function showThreadList() {
  remember(readScene().shown?.name, null);
  reportView(selectPanel("threads"));
}
function openProject(scene, project) {
  const home = projectHome(scene.snapshot, project);
  const inPanel = projectThreads(scene.snapshot, project).filter((thread) => thread.opens === "panel");
  const thread = rememberedThread(readViews(), project.name, inPanel.map((candidate) => candidate.key));
  if (home === null) {
    const session = thread ?? project.members.find((member) => member.live)?.address;
    if (session)
      showInPanel(session, true);
    return;
  }
  if (thread)
    showInPanel(thread, false);
  else
    reportView(selectPanel("threads"));
  reportView(focusTerminal(home));
}
function dropProject(scene, moved, target) {
  saveOrder(moveProject(scene.projects.map((project) => project.name), moved, target));
}
function stepProject(step) {
  const scene = readScene();
  const shown = scene.shown ? scene.projects.indexOf(scene.shown) : null;
  const next = neighbor(scene.projects, shown, step);
  if (next)
    openProject(scene, next);
}
function readOpenThread() {
  const { snapshot, projects } = readScene();
  return openThreadOf(snapshot, projects, shownThread(readPanel()));
}
function readPanelThread() {
  const { snapshot, projects } = readScene();
  return threadAt(snapshot, projects, shownThread(readPanel()));
}
function stepThread(step) {
  const { snapshot, shown } = readScene();
  if (!shown)
    return;
  const next = steppedThread(projectThreads(snapshot, shown), readOpenThread()?.key ?? null, step);
  if (next)
    openThread(next);
}
function focusOrchestrator() {
  const { snapshot, shown } = readScene();
  const home = shown ? projectHome(snapshot, shown) : null;
  if (home)
    reportView(focusTerminal(home));
  return home !== null;
}
function awayFromThread(step) {
  const thread = shownThread(readPanel());
  const typing = thread !== null && readScene().snapshot.focused === thread;
  step();
  if (typing)
    focusOrchestrator();
}
function leaveThread() {
  awayFromThread(showThreadList);
}
function awayFromList(step) {
  const inList = listHasKeyboard();
  step();
  if (inList)
    focusOrchestrator();
}
function goToList(cx) {
  const from = shownThread(readPanel());
  awayFromThread(() => {
    showThreadList();
    reportView(showPanel());
  });
  cx.timer.after(SETTLE, () => takeListKeyboard(from));
}
function toggleRightPanel() {
  awayFromList(() => awayFromThread(() => reportView(togglePanel())));
}
function focusPanelThread() {
  const thread = readPanelThread();
  if (thread)
    openThread(thread);
}
var FILES = { drawer: "thread-files", tab: "files" };
var CHANGES = { drawer: "thread-changes", tab: "changes" };
function showTab(tab) {
  const selected = selectPanel(tab);
  return selected.ok ? showPanel() : selected;
}
function toggleSide(side) {
  const panel = readPanel();
  if (shownThread(panel) !== null)
    reportView(toggleDrawer(side.drawer));
  else if (!panel.hidden && panel.active === side.tab)
    showThreadList();
  else
    showPanelTab(side.tab);
}
function showPanelTab(tab) {
  awayFromList(() => reportView(showTab(tab)));
}
function openNextWait() {
  const scene = readScene();
  const wait = nextWait(waits(scene.snapshot, scene.projects), scene.snapshot.focused);
  const project = scene.projects.find((candidate) => candidate.name === wait?.project);
  if (!wait || !project)
    return;
  const thread = threadAt(scene.snapshot, [project], wait.terminal);
  if (!thread) {
    openProject(scene, project);
    return;
  }
  const home = projectHome(scene.snapshot, project);
  if (home && thread.opens === "panel")
    reportView(focusTerminal(home));
  openThread(thread);
}
function selectProject(index) {
  const scene = readScene();
  const project = scene.projects[index];
  if (project)
    openProject(scene, project);
}

// src/projects/host/overlays.ts
import { closeOverlay, openOverlay as openOverlay2 } from "herdr";

// src/review/open.ts
import { openOverlay } from "herdr";

// src/review/mod.ts
var REVIEW = "review";

// src/review/open.ts
function openReview(request) {
  openOverlay({ mod: REVIEW, kind: "dialog", modal: true, width: 0.92, height: 0.9, props: { request } });
}

// src/projects/model/review-of.ts
function layerOf(pull) {
  const { number, url, title, base, head } = pull;
  return { number, url, title, state: stageLabel(pull.stage), base, head };
}
function reviewOf(thread, tell) {
  if (!thread.checkout)
    return null;
  const open = openPulls(thread.pulls);
  return {
    title: thread.title,
    place: { folder: thread.checkout.folder, machine: machineOf(thread.key) },
    branch: thread.checkout.branch,
    layers: open.map(layerOf),
    opens: leadPull(open)?.number ?? null,
    sendTo: { terminal: thread.key, command: [tell, thread.key] }
  };
}

// src/projects/host/overlays.ts
function askName(title, value, command, args) {
  openOverlay2({ mod: "prompt", kind: "dialog", width: 420, props: { title, value, command: { name: command, args } } });
}
function canRename(thread) {
  return thread.pane !== null;
}
function renameThread(thread) {
  if (thread.tab)
    askName("Rename thread", thread.title, "tab.rename", { id: thread.tab.id });
  else if (thread.pane)
    askName("Rename thread", thread.title, "pane.rename", { pane: thread.pane });
}
function openPullRequest(thread, cx) {
  const pull = leadPull(thread.pulls);
  if (pull)
    cx.open_url(pull.url);
}
function openThreadMenu(tab) {
  openOverlay2({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: tab } });
}
function openNewProjectDialog() {
  openOverlay2({ mod: MOD, kind: "dialog", width: 440, props: { part: "new-project" } });
}
function openRenameProjectDialog(project) {
  openOverlay2({ mod: MOD, kind: "dialog", width: 420, props: { part: "rename-project", project } });
}
function openProjectMenu(project) {
  openOverlay2({ mod: MOD, kind: "popup", width: 250, height: 103, props: { part: "project-menu", project } });
}
var keySheet = null;
var KEY_SHEET = { key: "baton-keys", width: 360, height: 0.8, at: { x: 8, y: 44 } };
function toggleKeySheet() {
  if (keySheet !== null) {
    closeOverlay(keySheet);
    keySheet = null;
    return;
  }
  keySheet = openOverlay2({ mod: MOD, kind: "window", ...KEY_SHEET, props: { part: "keys" } });
}
function keySheetOpened(overlay) {
  keySheet = overlay;
}
function keySheetClosed(overlay) {
  if (keySheet === overlay)
    keySheet = null;
}
function openReview2(thread) {
  const request = reviewOf(thread, kitScript("tell.sh"));
  if (request)
    openReview(request);
}

// src/projects/host/pane-moves.ts
import { focused as focused2, panes as panes2 } from "herdr";

// src/projects/model/pane-moves.ts
var VIM_KEYS = {
  left: "ctrl+h",
  down: "ctrl+j",
  up: "ctrl+k",
  right: "ctrl+l"
};
var OWN_PANES = ["nvim", "vim", "fzf"];
function hasOwnPanes(program) {
  return program !== null && OWN_PANES.includes(program);
}
function panelShows(panel) {
  if (shownThread(panel) !== null)
    return "thread";
  return !panel.hidden && panel.active === THREAD_LIST ? "list" : "other";
}
function moveFrom(direction, place) {
  if (place === "middle")
    return "pane";
  return direction === "left" ? "orchestrator" : "none";
}
function moveOn(direction, before, after, panel) {
  if (direction !== "right" || before !== after || panel === "other")
    return "none";
  return panel;
}

// src/projects/host/pane-moves.ts
function focusedPane() {
  return focused2()?.pane ?? null;
}
function focusedTerminal() {
  return focused2()?.terminal ?? null;
}
function focusedProgram() {
  const terminal = focusedTerminal();
  return panes2().find((pane) => pane.terminal === terminal)?.program.key ?? null;
}
function placeOf(panel) {
  const thread = shownThread(panel);
  const inThread = thread !== null && focusedTerminal() === thread;
  return inThread || listHasKeyboard() ? "panel" : "middle";
}
function go(move) {
  if (move === "orchestrator")
    focusOrchestrator();
  else if (move === "thread")
    focusPanelThread();
  else if (move === "list")
    takeListKeyboard(null);
}
function movePane(direction, cx) {
  const panel = readPanel();
  const start = moveFrom(direction, placeOf(panel));
  if (start !== "pane") {
    go(start);
    return;
  }
  const before = focusedPane();
  const moved = runCommand("pane.go", { direction });
  reportView(moved);
  if (!moved.ok)
    return;
  cx.timer.after(SETTLE, () => {
    reportFailure("Could not move the keyboard", attemptSync(() => go(moveOn(direction, before, focusedPane(), panelShows(panel)))));
  });
}
function press(terminal, key) {
  reportFailureOf("Could not pass the key to the terminal", () => core(["keys", terminal, key]));
}
function movePaneAsTmux(direction, cx) {
  const terminal = focusedTerminal();
  if (terminal !== null && !listHasKeyboard() && hasOwnPanes(focusedProgram()))
    press(terminal, VIM_KEYS[direction]);
  else
    movePane(direction, cx);
}

// src/projects/host/ended-reader.ts
async function listTerminals(labels) {
  const listed = await core(["ls", "--all", "--json", ...labels.flatMap((label) => ["--label", label])]);
  return listed.ok ? parseJson(listed.value) : listed;
}
async function readOne(address, known) {
  const got = await core(["get", address, "--json"]);
  return recordAfter(got.ok ? parseJson(got.value) : got, known);
}
async function readEndedThreads(again = false) {
  const threads = await listTerminals([THREADS]);
  if (!threads.ok)
    return threads;
  const resolved = await listTerminals([THREADS, RESOLVED]);
  if (!resolved.ok)
    return resolved;
  const known = readEnded();
  const records = new Map(known.map((record) => [String(record.address), record]));
  const plan = planEnded(endedAddresses(threads.value, resolved.value), known, again);
  const asked = await Promise.all(plan.ask.map((address) => readOne(address, records.get(address))));
  saveEnded(orderEnded([...plan.keep, ...asked.filter((record) => record !== null)]), known);
  return DONE;
}

// src/projects/model/footprint.ts
function liveMembers(project) {
  return project.members.filter((member) => member.live);
}
function closingWords(project) {
  const live = liveMembers(project).length;
  const ended = project.members.length - live;
  const ends = `End ${count(live, "session")}`;
  return ended > 0 ? `${ends}, remove ${count(ended, "thread")}` : ends;
}
function ownSpace(snapshot, project) {
  const members = new Set(liveMembers(project).map((member) => member.address));
  const spaceOfTab = new Map(snapshot.spaces.flatMap((space) => space.tabs.map((tab) => [tab.id, space])));
  const sessions = snapshot.panes.filter((pane) => pane.terminal !== null);
  const lead = leadOf(project)?.address;
  const home = spaceOfTab.get(sessions.find((pane) => pane.terminal === lead)?.tab ?? "");
  const foreign = sessions.some((pane) => spaceOfTab.get(pane.tab) === home && !members.has(pane.terminal ?? ""));
  return home && !foreign ? home.id : null;
}

// src/projects/host/lifecycle.ts
function label(address, labels) {
  return core(["label", address, ...labels]);
}
async function renameProject(project, name) {
  const terminals = await terminalsOf(project.name);
  if (!terminals.ok)
    return terminals;
  const moved = await all(project.machines.map((on) => moveMemory(on, project.name, name)));
  if (!moved.ok)
    return moved;
  const labelled = await all(terminals.value.map((address) => label(address, [`project=${name}`])));
  if (labelled.ok)
    renameStored(project.name, name);
  const read = await readEndedThreads(true);
  if (!labelled.ok)
    return labelled;
  const told = await tellRenamed(project, name);
  return told.ok ? read : told;
}
function tellRenamed(project, name) {
  const lead = leadOf(project);
  if (!lead || !(lead.agent || lead.status !== null))
    return DONE;
  return sendToSession(lead.address, `The person renamed this project to "${name}". Its memory folder has that name now.`);
}
async function terminalsOf(project) {
  const listed = await listTerminals([`project=${project}`]);
  return listed.ok ? ok(listedAddresses(listed.value)) : listed;
}
async function endAndRemove(address) {
  const ended = await core(["kill", address]);
  return ended.ok ? core(["rm", address]) : ended;
}
async function closeProject(project, space) {
  const terminals = await terminalsOf(project);
  if (!terminals.ok)
    return terminals;
  const closed = space ? runCommand("space.close", { id: space, confirmed: true }) : DONE;
  if (!closed.ok)
    return closed;
  const removed = await all(terminals.value.map(endAndRemove));
  const read = await readEndedThreads();
  return removed.ok ? read : removed;
}
function ungroupProject(project) {
  const cleared = LABELS.map((name) => `${name}=`);
  return all(liveMembers(project).map((member) => label(member.address, cleared)));
}

// src/projects/host/thread-steps.ts
var FAILURE = {
  resolve: "Could not resolve the thread",
  resume: "Could not resume the thread",
  reopen: "Could not open the thread again"
};
var stepping = new Set;
function mark(terminal, runs) {
  if (runs)
    stepping.add(terminal);
  else
    stepping.delete(terminal);
  publishStepping([...stepping]);
}
function isStepping(thread) {
  return stepping.has(thread.key);
}
async function resume(thread, typing) {
  const resumed = await resumeThread(thread.key);
  return resumed.ok ? showResumed(thread, resumed.value, typing) : resumed;
}
function run2(step, thread, typing) {
  if (step === "resolve")
    return resolveThread(thread.key);
  if (step === "resume")
    return resume(thread, typing);
  return label(thread.key, ["resolved="]);
}
async function takeStep(thread, step) {
  if (stepping.has(thread.key))
    return;
  const typing = readScene().snapshot.focused === thread.key;
  mark(thread.key, true);
  const outcome = await settle(() => run2(step, thread, typing));
  reportFailure(FAILURE[step], outcome);
  const read = step === "reopen" ? DONE : await settle(() => readEndedThreads());
  mark(thread.key, false);
  reportFailure("Could not read the threads that ended", read);
}
function stepOpen(thread, step) {
  takeStep(thread, step);
  if (step !== "resume" && shownThread(readPanel()) === thread.key)
    leaveThread();
}
function settleThread(thread) {
  if (stepping.size > 0)
    return;
  stepOpen(thread, stepsOf(thread)[0]);
}

// src/projects/host/commands.ts
function onOpenThread(act) {
  return (cx) => {
    const thread = readOpenThread();
    if (thread)
      act(thread, cx);
  };
}
function renameShownProject() {
  const { shown } = readScene();
  if (shown)
    openRenameProjectDialog(shown.name);
}
var RUN = {
  new: openNewProjectDialog,
  "next-waiting": openNextWait,
  next: () => stepProject(1),
  prev: () => stepProject(-1),
  "next-thread": () => stepThread(1),
  "prev-thread": () => stepThread(-1),
  threads: goToList,
  left: (cx) => movePane("left", cx),
  right: (cx) => movePane("right", cx),
  "vim-left": (cx) => movePaneAsTmux("left", cx),
  "vim-down": (cx) => movePaneAsTmux("down", cx),
  "vim-up": (cx) => movePaneAsTmux("up", cx),
  "vim-right": (cx) => movePaneAsTmux("right", cx),
  review: onOpenThread(openReview2),
  "pull-request": onOpenThread(openPullRequest),
  resolve: onOpenThread(settleThread),
  "rename-thread": onOpenThread(renameThread),
  "rename-project": renameShownProject,
  files: () => toggleSide(FILES),
  changes: () => toggleSide(CHANGES),
  panel: toggleRightPanel,
  keys: toggleKeySheet
};
function run3(name, cx) {
  const named = namedCommand(name);
  if (named) {
    RUN[named](cx);
    return;
  }
  if (name === HAND_OVER) {
    takeHandedWork();
    return;
  }
  const place = selectedPlace(name);
  if (place !== null)
    selectProject(place);
}
async function runCommands(cx) {
  for (;; ) {
    const name = await nextCommand();
    cx.notify();
    reportFailure(`Could not run ${actionOf(MOD, name)}`, attemptSync(() => run3(name, cx)));
  }
}

// src/projects/model/pull-asks.ts
var NO_PULL = /no pull requests found|Could not resolve to a PullRequest/;
function askOf(thread, ref) {
  const where = { key: refKey(ref), on: machineOf(thread.key), since: thread.since };
  if (ref.kind === "declared")
    return { ...where, args: [ref.url], cwd: null, branch: null };
  const { checkout } = thread;
  return checkout ? { ...where, args: [], cwd: checkout.folder, branch: checkout.branch } : null;
}
function pullAsks(threads) {
  const asks = threads.flatMap((thread) => thread.refs.map((ref) => askOf(thread, ref)));
  const byKey = new Map(asks.filter((ask) => ask !== null).map((ask) => [ask.key, ask]));
  return [...byKey.values()];
}
var UNKNOWN = { kind: "unknown" };
function pullAnswer(printed) {
  if (!printed.ok)
    return NO_PULL.test(printed.error) ? { kind: "none" } : UNKNOWN;
  const read = parseJson(printed.value);
  const pull = read.ok ? parsePull(read.value) : null;
  return pull ? { kind: "pull", pull } : UNKNOWN;
}
function afterAnswer(answer, known) {
  if (answer.kind === "pull")
    return answer.pull;
  return answer.kind === "none" ? null : known;
}
var ASK_AGAIN_AFTER = 5;
function isDue(ask, known, miss, round) {
  if (ask.branch === null && known?.stage === "merged")
    return false;
  if (miss === undefined || miss.branch !== ask.branch || miss.since !== ask.since)
    return true;
  return round - miss.round >= ASK_AGAIN_AFTER;
}

// src/projects/host/pull-reader.ts
var PULL_TIMEOUT = 20000;
async function readPull(ask) {
  const options = { ...ask.cwd !== null && { cwd: ask.cwd }, on: ask.on, timeout: PULL_TIMEOUT };
  const read = await settle(async () => {
    const printed = await runProgram("gh", ["pr", "view", ...ask.args, "--json", PULL_FIELDS], options);
    return ok(pullAnswer(printed));
  });
  return read.ok ? read.value : UNKNOWN;
}
function pullPoll() {
  const misses = new Map;
  let round = 0;
  const answer = async (ask, known) => {
    if (!isDue(ask, known, misses.get(ask.key), round))
      return known;
    const answered = await readPull(ask);
    if (answered.kind === "none")
      misses.set(ask.key, { round, branch: ask.branch, since: ask.since });
    if (answered.kind === "pull")
      misses.delete(ask.key);
    return afterAnswer(answered, known);
  };
  return async () => {
    round++;
    const { snapshot, projects } = readScene();
    const open = projects.flatMap((project) => projectThreads(snapshot, project)).filter((thread) => !thread.resolved);
    const asks = pullAsks(open);
    for (const key of misses.keys())
      if (!asks.some((ask) => ask.key === key))
        misses.delete(key);
    const read = await Promise.all(asks.map(async (ask) => [ask.key, await answer(ask, snapshot.pulls[ask.key] ?? null)]));
    const pulls = Object.fromEntries(read.filter((entry) => entry[1] !== null));
    savePulls(pulls, snapshot.pulls);
    return DONE;
  };
}

// src/projects/host/background.ts
var LOOK_EVERY = 5000;
var PULLS_EVERY = 120000;
function watchWaits(cx) {
  let badge;
  const look = () => {
    const { snapshot, projects } = readScene();
    const amount = waits(snapshot, projects).length;
    const count = amount > 0 ? String(amount) : null;
    if (count !== badge)
      setBadge(count);
    badge = count;
  };
  look();
  cx.timer.every(LOOK_EVERY, look);
}
function watchPulls(cx) {
  const poll = pullPoll();
  const look = () => {
    if (window()?.visible)
      reportFailureOf("Could not read the pull requests", poll);
  };
  look();
  cx.timer.every(PULLS_EVERY, look);
}
function watchKits(cx) {
  const asked = new Set;
  const look = () => {
    for (const machine of staleMachines(readScene().snapshot.terminals)) {
      if (asked.has(machine))
        continue;
      asked.add(machine);
      reportFailureOf(`Could not update the kit on ${machine ?? "this computer"}`, () => putKit(machine));
    }
  };
  look();
  cx.timer.every(LOOK_EVERY, look);
}
function watchEnded(cx) {
  let seen = null;
  let behind = true;
  const read = async () => {
    const done = await readEndedThreads(behind);
    if (done.ok)
      behind = false;
    return done;
  };
  const look = () => {
    const sessions = readScene().snapshot.terminals.filter((terminal) => terminal.live && terminal.project !== null);
    const key = liveKey(sessions.map((terminal) => terminal.address));
    if (key === seen)
      return;
    seen = key;
    reportFailureOf("Could not read the threads that ended", read);
  };
  look();
  cx.timer.every(LOOK_EVERY, look);
}
function startBackground(cx) {
  if (checking())
    return () => {};
  cx.spawn(runCommands);
  watchWaits(cx);
  watchPulls(cx);
  watchKits(cx);
  watchEnded(cx);
  return stayForHandedWork(cx);
}

// src/projects/parts/key-sheet.ts
import { div as div3 } from "gpui-kit";
import { h_flex as h_flex3, v_flex as v_flex2 } from "gpui-base";
import { closeOverlay as closeOverlay2, keys as keys2 } from "herdr";

// src/projects/host/hints.ts
import { keys } from "herdr";
function isOnOpenThread(command) {
  return NAMED_COMMANDS.some((candidate) => candidate.id === command && candidate.scope === "thread");
}
function keyNow(bound, command) {
  for (const name of namesOf(command)) {
    const key = boundKey(bound, actionOf(MOD, name), KEY_SECTION);
    if (key !== null)
      return key;
  }
  return null;
}
function readHint(ofOpenThread = true) {
  const bound = keys();
  return (tip, command) => {
    const words = tip ?? titleOf(NAMED_COMMANDS, command);
    if (!ofOpenThread && isOnOpenThread(command))
      return words;
    return withKey(words, keyNow(bound, command));
  };
}

// src/ui/key-list.ts
import { div as div2 } from "gpui-kit";
import { h_flex as h_flex2, v_flex } from "gpui-base";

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
var MARK = 14;
function markBox(mark) {
  const box = div().size(MARK).flex_none().flex().items_center().justify_center();
  return mark ? box.child(mark) : box;
}
function fitted(text, tone) {
  return div().flex_1().min_w(0).truncate().text_color(tone).child(text);
}
function detailLine() {
  return h_flex().h(16).min_w(0).gap(3).items_center().text_size(TEXT.detail);
}
function toneLine(colors, strong, rest) {
  const line = optional(detailLine(), strong, (el, text) => el.child(div().min_w(0).truncate().text_color(colors.foreground).child(text)));
  return optional(line, rest, (el, text) => el.child(fitted(strong === null ? text : `· ${text}`, colors.muted)));
}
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
function statusMark(colors, status) {
  if (status === null)
    return markBox();
  if (status === "working")
    return markBox(spinner(colors, 12));
  if (status === "blocked") {
    return markBox().rounded(4).bg(`${colors.blocked}26`).text_size(TEXT.badge).font_bold().text_color(colors.blocked).child("!");
  }
  const dot = div().size(7).rounded(4);
  return markBox(status === "idle" ? dot.border(1.5).border_color(colors.dim) : dot.bg(colors.done));
}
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
function pickedEdge(colors, on) {
  return on ? colors.accent : `${colors.accent}00`;
}
function heading(colors, props) {
  const label = props.count === undefined ? props.label : `${props.label} · ${props.count}`;
  const bar = h_flex().id(props.id).px(7).h(30).flex_none().gap(5).items_center().rounded(8).border_1().border_color(pickedEdge(colors, props.active === true)).when(props.active === true, (el) => el.bg(pickedFill(colors))).text_size(TEXT.detail).font_medium().text_color(colors.dim).child(label);
  const folding = optional(bar, props.fold, (el, fold) => el.cursor_pointer().hover((style) => style.text_color(colors.foreground)).on_click((_event, cx) => fold.onToggle(cx)).child(svg(chromeIcon(fold.open ? "chevron-down" : "chevron-right")).size(11).flex_none()));
  return optional(folding.child(div().flex_1()), props.action, (el, action) => el.child(iconButton(colors, action)));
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
function menuItem(colors, item) {
  return h_flex().id(item.id).h(31).px(8).gap(9).rounded(7).items_center().text_color(colors.foreground).cursor_pointer().hover((style) => style.bg(colors.hover)).on_click((_event, cx) => item.onClick(cx)).child(svg(item.icon).size(14).flex_none().text_color(colors.muted)).child(div().flex_1().child(item.label));
}
function optional(el, value, add) {
  return value === null || value === undefined ? el : add(el, value);
}

// src/ui/key-list.ts
var KEYS_WIDTH = 104;
var AWAY = 0.45;
function keyCap(colors, keys) {
  return div2().px(6).h(20).flex().flex_none().items_center().rounded(5).border_1().border_color(colors.input).text_color(colors.muted).child(formatKey(keys));
}
function caps(colors, row) {
  if (row.keys.length === 0)
    return [div2().text_color(colors.dim).child("no key")];
  const all = row.keys.map((keys) => keyCap(colors, keys));
  const [first, ...rest] = all;
  if (!row.through || first === undefined)
    return all;
  return [first, div2().text_color(colors.dim).child("…"), ...rest];
}
function line(colors, row) {
  return h_flex2().gap(10).items_start().child(h_flex2().w(KEYS_WIDTH).flex_none().gap(4).items_center().children(caps(colors, row))).child(div2().flex_1().min_w(0).pt(2).text_color(colors.foreground).child(row.title));
}
function group(colors, keys) {
  const head = div2().pb(2).text_size(TEXT.detail).font_medium().text_color(keys.live ? colors.accent : colors.dim).child(keys.live ? keys.title : `${keys.title} · not now`);
  const rows = v_flex().gap(6).child(head).children(keys.rows.map((row) => line(colors, row)));
  return keys.live ? rows : rows.opacity(AWAY);
}
function keySheet2(colors, id, groups) {
  return v_flex().id(id).size_full().min_h(0).p(14).gap(14).text_size(TEXT.label).overflow_y_scrollbar().children(groups.filter((keys) => keys.rows.length > 0).map((keys) => group(colors, keys)));
}

// src/projects/parts/key-sheet.ts
var ALL_KEYS = "app.help";
var LOOK_EVERY2 = 200;
function keysNow(bound) {
  return (command) => {
    if (listCommand(command.id) !== null)
      return command.keys;
    const key = keyNow(bound, command.id);
    return key === null ? [] : [key];
  };
}

class KeySheet {
  overlay;
  inList = false;
  constructor(overlay, cx) {
    this.overlay = overlay;
    keySheetOpened(overlay);
    cx.timer.every(LOOK_EVERY2, (tick) => {
      if (listHasKeyboard() !== this.inList)
        tick.notify();
    });
  }
  render() {
    const colors = readTheme();
    const bound = keys2();
    this.inList = listHasKeyboard();
    const where = { threadOpen: readOpenThread() !== undefined, inList: this.inList };
    const groups = keyGroups(COMMANDS, scopesShown(where), scopesAt(where), keysNow(bound));
    const head = h_flex3().h(38).flex_none().pl(14).pr(8).items_center().border_b(1).border_color(colors.border).child(div3().flex_1().font_semibold().text_size(TEXT.title).child("Keys")).child(iconButton(colors, {
      id: "key-sheet-close",
      icon: chromeIcon("x"),
      tip: readHint()("Hide these keys", "keys"),
      onClick: () => closeOverlay2(this.overlay)
    }));
    const foot = div3().flex_none().px(14).py(9).border_t(1).border_color(colors.border).text_size(TEXT.detail).text_color(colors.muted).child(withKey("Every key of Herdr is in its own list", boundKey(bound, ALL_KEYS, KEY_SECTION)));
    return v_flex2().id("key-sheet").size_full().bg(colors.popover).text_color(colors.foreground).child(head).child(div3().flex_1().min_h(0).on_mouse_down("left", (_event, cx) => cx.stop_propagation()).child(keySheet2(colors, "key-sheet-list", groups))).child(foot);
  }
  close() {
    keySheetClosed(this.overlay);
  }
}

// src/projects/parts/new-project.ts
import { h_flex as h_flex4, InputState } from "gpui-base";
import { closeOverlay as closeOverlay3 } from "herdr";

// src/ui/dialog.ts
import { div as div4 } from "gpui-kit";
import { Input, v_flex as v_flex3 } from "gpui-base";
var REFOCUS_AFTER = 600;
function focusSoon(target, cx, wanted = () => true) {
  target.focus();
  cx.timer.after(REFOCUS_AFTER, () => {
    if (wanted())
      target.focus();
  });
}
function label2(colors, text) {
  return div4().pt(4).text_size(11.5).text_color(colors.dim).child(text);
}
function textField(colors, state, invalid) {
  return fieldFace(colors, Input.new(state).h(36).px(10), invalid);
}
function line2(color, text) {
  return div4().text_size(11.5).text_color(color).child(text);
}
function dialog(colors, props) {
  const head = v_flex3().id(props.id).w_full().p(18).gap(8).bg(colors.popover).text_color(colors.foreground).child(div4().text_size(15).font_semibold().child(props.title));
  const fields = optional(head, props.hint, (el, hint) => el.child(line2(colors.dim, hint))).children([...props.fields]);
  return optional(fields, props.error, (el, error) => el.child(line2(colors.blocked, error))).child(buttonRow(colors, props.buttons).pt(8));
}

// src/projects/parts/new-project.ts
function choices() {
  const known = readMachines();
  return [...known.filter((choice) => choice.name !== null), ...known.filter((choice) => choice.name === null)];
}
function machineLabel(choice) {
  const name = choice.name ?? "This computer";
  return choice.offline ? `${name} (offline)` : name;
}

class NewProjectDialog {
  overlay;
  name = InputState.new({ placeholder: "billing" });
  folder = InputState.new({ placeholder: "/path/to/the/repository" });
  machine;
  problem = null;
  starting = false;
  constructor(overlay, cx) {
    this.overlay = overlay;
    this.machine = choices().find((choice) => !choice.offline)?.name ?? null;
    this.offerFolder();
    for (const input of [this.name, this.folder]) {
      input.on("change", (_event, change) => this.clearError(change));
      input.on("submit", (_event, submit) => this.create(submit));
    }
    focusSoon(this.name, cx);
  }
  render() {
    const colors = readTheme();
    return dialog(colors, {
      id: "new-project",
      title: "New project",
      hint: this.starting ? `Starting the orchestrator on ${this.machine ?? "this computer"}. This can take a minute.` : "Starts an orchestrator. It runs the project's threads on the same machine.",
      error: this.problem?.message ?? null,
      fields: [
        label2(colors, "Name"),
        textField(colors, this.name, this.problem?.field === "name"),
        label2(colors, "Machine"),
        this.machinePicker(colors),
        label2(colors, "Folder"),
        textField(colors, this.folder, this.problem?.field === "folder")
      ],
      buttons: [
        { id: "cancel", label: this.starting ? "Hide" : "Cancel", onClick: () => closeOverlay3(this.overlay) },
        {
          id: "create",
          label: this.starting ? "Starting…" : "Create",
          primary: true,
          disabled: this.starting,
          onClick: (cx) => this.create(cx)
        }
      ]
    });
  }
  machinePicker(colors) {
    return h_flex4().gap(6).flex_wrap().children(choices().map((choice) => textButton(colors, {
      id: `machine-${choice.name ?? LOCAL}`,
      label: machineLabel(choice),
      primary: choice.name === this.machine,
      disabled: choice.offline || this.starting,
      onClick: (cx) => this.pickMachine(choice.name, cx)
    })));
  }
  pickMachine(machine, cx) {
    this.machine = machine;
    this.offerFolder();
    this.clearError(cx);
  }
  offerFolder() {
    this.folder.set_value(usualFolder(readScene().snapshot, this.machine) ?? "");
  }
  clearError(cx) {
    this.problem = null;
    cx.notify();
  }
  create(cx) {
    if (this.starting)
      return;
    const name = this.name.value().trim();
    const folder = this.folder.value().trim();
    this.problem = this.check(name, folder);
    this.starting = this.problem === null;
    cx.notify();
    if (!this.starting)
      return;
    const { machine } = this;
    const start = handOver(`Could not start ${name}`, () => startProject(name, machine, folder));
    cx.spawn((task) => this.follow(start, task));
  }
  async follow(start, cx) {
    const started = await start;
    cx.notify();
    if (started.ok) {
      closeOverlay3(this.overlay);
      return;
    }
    this.starting = false;
    this.problem = { field: null, message: started.error };
  }
  check(name, folder) {
    const taken = readScene().projects.map((project) => project.name);
    const wrongName = nameProblem(name, taken);
    if (wrongName)
      return { field: "name", message: wrongName };
    if (!folder.startsWith("/"))
      return { field: "folder", message: "Give the folder as a full path on that machine." };
    return null;
  }
}

// src/projects/parts/panel-tabs.ts
import { h_flex as h_flex5 } from "gpui-base";
var TABS = [
  { id: "threads", label: "Threads" },
  { id: "files", label: "Files" },
  { id: "changes", label: "Changes" }
];
function isActive(tab, active) {
  return tab.id === active || tab.id === "threads" && active === THREAD;
}
function open(tab) {
  if (tab.id === "threads")
    showThreadList();
  else
    showPanelTab(tab.id);
}
function tabButton(colors, tab, active, count, onClick) {
  return tabFace(colors, `panel-tab-${tab.id}`, active).flex_none().text_size(TEXT.label).on_click(onClick).child(tab.label).when(count > 0, (el) => el.child(countPill(colors, count, colors.blocked)));
}
var panelTabs = {
  render() {
    const colors = readTheme();
    const { active } = readPanel();
    const { shown } = readScene();
    const waiting = shown ? waitingOn(shown) : 0;
    return h_flex5().size_full().px(8).gap(2).items_center().bg(colors.chrome).children(TABS.map((tab) => tabButton(colors, tab, isActive(tab, active), tab.id === "threads" ? waiting : 0, () => open(tab))));
  }
};

// src/projects/parts/project-head.ts
import { div as div5, svg as svg2 } from "gpui-kit";
import { h_flex as h_flex6 } from "gpui-base";

// src/projects/model/middle.ts
function middleSession(snapshot, projects) {
  const tab = snapshot.spaces.find((space) => space.active)?.tabs.find((candidate) => candidate.active);
  const address = (tab && leadPanes(snapshot.panes).get(tab.id)?.terminal) ?? null;
  const owner = ownerOf(projects, address);
  if (!owner)
    return null;
  const lead = leadOf(owner);
  if (lead?.address === address)
    return { project: owner.name, title: "Orchestrator", status: lead.status };
  const thread = projectThreads(snapshot, owner).find((candidate) => candidate.key === address);
  return thread ? { project: owner.name, title: thread.title, status: thread.status } : null;
}

// src/projects/parts/project-head.ts
function title(colors, session) {
  return [
    statusMark(colors, session.status),
    div5().flex_none().font_semibold().text_color(colors.foreground).child(session.project),
    svg2(chromeIcon("chevron-right")).size(11).flex_none().text_color(colors.dim),
    fitted(session.title, colors.muted).text_size(TEXT.label)
  ];
}
var projectHead = {
  render() {
    const colors = readTheme();
    const { snapshot, projects } = readScene();
    const session = middleSession(snapshot, projects);
    return h_flex6().size_full().pl(14).pr(8).gap(7).items_center().text_size(TEXT.title).children(session ? title(colors, session) : [fitted("No project", colors.dim)]).child(iconButton(colors, {
      id: "toggle-panel",
      icon: chromeIcon("panel-right"),
      tip: readHint()("Threads panel", "panel"),
      active: !readPanel().hidden,
      onClick: toggleRightPanel
    }));
  }
};

// src/projects/parts/project-list.ts
import { div as div7 } from "gpui-kit";
import { v_flex as v_flex5 } from "gpui-base";

// src/projects/model/entries.ts
function place2(project, offline) {
  const [machine] = project.machines;
  const where = project.machines.length > 1 ? count(project.machines.length, "machine") : machine ?? null;
  const lead = leadOf(project);
  const kit = lead ? sessionKit(lead) : null;
  return joinParts([where, offline ? "offline" : null, kit]);
}
var COUNTED = [
  { group: "review", words: "to review" },
  { group: "waiting", words: "waiting" },
  { group: "finished", words: "finished" },
  { group: "working", words: "working" }
];
function tally(open, yours) {
  return COUNTED.filter(({ group }) => isYourMove(group) === yours).map(({ group, words }) => ({ amount: open.filter((candidate) => candidate === group).length, words })).filter(({ amount }) => amount > 0).map(({ amount, words }) => `${amount} ${words}`);
}
function detail(project, open) {
  const lead = leadOf(project);
  const waits = lead && isWaiting(lead) ? "orchestrator waits" : null;
  const yours = joinParts([waits, ...tally(open, true)]);
  const rest = joinParts(tally(open, false));
  if (yours !== null || rest !== null)
    return { yours, rest };
  return { yours, rest: open.length > 0 ? count(open.length, "thread") : "No thread" };
}
function projectEntry(project, { selected, offline, groups }) {
  const open = groups.filter((group) => group !== "resolved");
  const line = detail(project, open);
  const live = project.members.filter((member) => !member.resolved);
  return {
    id: `project-${project.name}`,
    name: project.name,
    aside: place2(project, offline),
    detail: line,
    quiet: open.length === 0 && line.yours === null,
    status: attention(mostUrgent(live.map((member) => member.status))),
    selected
  };
}

// src/projects/view/rows.ts
import { div as div6, svg as svg3 } from "gpui-kit";
import { h_flex as h_flex7, v_flex as v_flex4 } from "gpui-base";

// src/kit/time.ts
var MINUTE = 60000;
function age(elapsed) {
  const minutes = Math.floor(elapsed / MINUTE);
  if (minutes < 1)
    return "now";
  if (minutes < 60)
    return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

// src/projects/model/thread-summary.ts
function threadAge(thread, now) {
  return thread.since === null ? null : age(now - thread.since);
}
function sessionMark(thread) {
  if (thread.ended)
    return thread.resolved ? null : "ended";
  return thread.resolved ? "still running" : null;
}
function threadDetail(thread) {
  return joinParts([thread.aside, thread.kit, sessionMark(thread), stackLabel(thread.pulls)]);
}
function threadSummary(thread, now) {
  return { state: groupLabel(thread.group), rest: joinParts([threadAge(thread, now), threadDetail(thread)]) };
}

// src/projects/view/rows.ts
var TITLE_LINE = ICON_BUTTON.small.box;
function withMenu(row, onMenu) {
  return row.on_mouse_down("right", (_event, cx) => {
    cx.stop_propagation();
    onMenu(cx);
  });
}
function entryRow(colors, entry, actions) {
  const name = fitted(entry.name, entry.quiet && !entry.selected ? colors.muted : colors.foreground);
  const row = h_flex7().id(entry.id).px(8).py(5).flex_none().gap(7).items_center().rounded(8).cursor_pointer().when(entry.selected, (el) => el.bg(colors.selected)).hover((style) => style.bg(colors.hover)).on_click((_event, cx) => actions.onOpen(cx)).on_mouse_down("left", (_event, cx) => actions.onPress(cx)).on_mouse_up("left", (_event, cx) => actions.onDrop(cx)).child(statusMark(colors, entry.status)).child(v_flex4().flex_1().min_w(0).child(optional(h_flex7().gap(6).items_center().child(entry.detail.yours === null ? name : name.font_medium()), entry.aside, (el, aside) => el.child(div6().flex_none().text_size(TEXT.detail).text_color(colors.dim).child(aside)))).child(toneLine(colors, entry.detail.yours, entry.detail.rest)));
  return withMenu(row, actions.onMenu);
}
var STEP_BUTTON = {
  resolve: { icon: chromeIcon("check"), tip: "Resolve, and end its session" },
  resume: { icon: `mods/${MOD}/resume.svg`, tip: "Resume its session" },
  reopen: { icon: chromeIcon("x"), tip: "Reopen" }
};
function threadMark(colors, thread) {
  if (thread.group === "review") {
    return markBox(svg3(REVIEW_ICON).size(12).text_color(colors.foreground)).id("review-mark").tooltip("Ready for your review");
  }
  if (thread.agent)
    return statusMark(colors, thread.status ?? "idle");
  return markBox(svg3(chromeIcon("terminal")).size(11).text_color(colors.dim));
}
function stepButtons(colors, thread, onStep) {
  const buttons = stepsOf(thread).map((step) => iconButton(colors, {
    id: `${step}-${thread.key}`,
    ...STEP_BUTTON[step],
    small: true,
    onClick: (cx) => onStep(step, cx)
  }));
  return h_flex7().flex_none().gap(2).children(buttons);
}
function threadEnd(colors, thread, view, onStep) {
  if (view.stepping)
    return markBox(spinner(colors, 12));
  if (view.hovered)
    return stepButtons(colors, thread, onStep);
  const age = threadAge(thread, view.now);
  return age === null ? null : div6().flex_none().text_size(TEXT.detail).text_color(colors.dim).child(age);
}
function threadLines(colors, thread) {
  const lines = [
    [threadDetail(thread), colors.muted],
    [thread.note, thread.status === "blocked" ? colors.foreground : colors.muted]
  ];
  return lines.flatMap(([text, tone]) => text === null ? [] : [detailLine().child(fitted(text, tone))]);
}
function threadRow(colors, thread, view, actions) {
  const title = fitted(thread.title, thread.resolved && !thread.active ? colors.muted : colors.foreground);
  const first = h_flex7().h(TITLE_LINE).gap(7).items_center().child(isYourMove(thread.group) ? title.font_medium() : title);
  const row = h_flex7().id(`thread-${thread.key}`).px(9).py(6).flex_none().gap(7).items_start().rounded(8).border_1().border_color(pickedEdge(colors, view.cursor)).cursor_pointer().when(thread.active, (el) => el.bg(colors.selected)).when(view.cursor, (el) => el.bg(pickedFill(colors))).hover((style) => style.bg(colors.hover)).on_hover((on, cx) => actions.onHover(on, cx)).on_click((_event, cx) => actions.onOpen(cx)).child(h_flex7().h(TITLE_LINE).flex_none().items_center().child(threadMark(colors, thread))).child(v_flex4().flex_1().min_w(0).child(optional(first, threadEnd(colors, thread, view, actions.onStep), (el, end) => el.child(end))).children(threadLines(colors, thread)));
  return optional(row, actions.onMenu, withMenu);
}

// src/projects/parts/project-list.ts
class ProjectList {
  onClose;
  pressed = null;
  constructor(onClose) {
    this.onClose = onClose;
  }
  render() {
    const colors = readTheme();
    const scene = readScene();
    const offline = readOffline();
    const rows = scene.projects.map((project) => this.row(colors, scene, project, project.machines.some((machine) => offline.has(machine))));
    return v_flex5().id("project-list").size_full().min_h(0).px(8).pb(8).gap(1).bg(colors.chrome).text_size(TEXT.title).overflow_y_scrollbar().on_mouse_up("left", () => this.release()).child(heading(colors, {
      id: "projects",
      label: "Projects",
      action: {
        id: "new-project",
        icon: chromeIcon("plus"),
        tip: readHint()(null, "new"),
        onClick: openNewProjectDialog
      }
    })).children(rows).when(rows.length === 0, (el) => el.child(div7().px(8).text_size(TEXT.label).text_color(colors.muted).child("No project yet. Start one with the + above.")));
  }
  row(colors, scene, project, offline) {
    const groups = projectThreads(scene.snapshot, project).map((thread) => thread.group);
    const entry = projectEntry(project, { selected: project === scene.shown, offline, groups });
    return entryRow(colors, entry, {
      onOpen: () => openProject(scene, project),
      onMenu: () => openProjectMenu(project.name),
      onPress: () => this.press(project.name),
      onDrop: (cx) => this.drop(scene, project.name, cx)
    });
  }
  close() {
    this.onClose();
  }
  press(name) {
    this.pressed = name;
  }
  release() {
    this.pressed = null;
  }
  drop(scene, target, cx) {
    const moved = this.pressed;
    this.release();
    if (moved === null || moved === target)
      return;
    dropProject(scene, moved, target);
    cx.notify();
  }
}

// src/projects/parts/project-menu.ts
import { v_flex as v_flex6 } from "gpui-base";
import { closeOverlay as closeOverlay4 } from "herdr";
function endings(project) {
  const { snapshot } = readScene();
  const space = ownSpace(snapshot, project);
  const all = count(liveMembers(project).length, "session");
  return [
    {
      id: "close-project",
      icon: chromeIcon("x"),
      label: "Close project",
      consequence: closingWords(project),
      run: () => closeProject(project.name, space)
    },
    {
      id: "ungroup-project",
      icon: chromeIcon("layers"),
      label: "Ungroup",
      consequence: `Keep ${all} running`,
      run: () => ungroupProject(project)
    }
  ];
}

class ProjectMenu {
  overlay;
  name;
  asked = null;
  constructor(overlay, name) {
    this.overlay = overlay;
    this.name = name;
  }
  render() {
    const colors = readTheme();
    const project = readScene().projects.find((candidate) => candidate.name === this.name);
    const all = project ? endings(project) : [];
    const asked = all.find((ending) => ending.id === this.asked);
    const items = asked ? this.confirmation(asked) : this.choices(all);
    return v_flex6().id("project-menu").w_full().p(5).bg(colors.popover).text_size(12.8).children(items.map((item) => menuItem(colors, item)));
  }
  choices(all) {
    const rename = {
      id: "rename-project",
      icon: chromeIcon("square-pen"),
      label: "Rename",
      onClick: () => this.rename()
    };
    return [rename, ...all.map((ending) => ({ ...ending, onClick: (cx) => this.ask(ending.id, cx) }))];
  }
  confirmation(ending) {
    return [
      {
        id: `confirm-${ending.id}`,
        icon: chromeIcon("check"),
        label: ending.consequence,
        onClick: () => this.end(ending)
      },
      { id: "cancel", icon: chromeIcon("chevron-left"), label: "Cancel", onClick: (cx) => this.ask(null, cx) }
    ];
  }
  rename() {
    closeOverlay4(this.overlay);
    openRenameProjectDialog(this.name);
  }
  ask(id, cx) {
    this.asked = id;
    cx.notify();
  }
  end(ending) {
    handOver(`Could not end ${this.name}`, ending.run);
    closeOverlay4(this.overlay);
  }
}

// src/projects/parts/rename-project.ts
import { InputState as InputState2 } from "gpui-base";
import { closeOverlay as closeOverlay5 } from "herdr";
class RenameProjectDialog {
  overlay;
  project;
  input;
  error = null;
  constructor(overlay, project, cx) {
    this.overlay = overlay;
    this.project = project;
    this.input = InputState2.new({ value: project });
    this.input.set_selected_range({ start: 0, end: project.length });
    this.input.on("change", (_event, change) => {
      this.error = null;
      change.notify();
    });
    this.input.on("submit", (_event, submit) => this.rename(submit));
    focusSoon(this.input, cx);
  }
  render() {
    const colors = readTheme();
    return dialog(colors, {
      id: "rename-project",
      title: "Rename project",
      error: this.error,
      fields: [textField(colors, this.input, this.error !== null)],
      buttons: [
        { id: "cancel", label: "Cancel", onClick: () => closeOverlay5(this.overlay) },
        { id: "save", label: "Save", primary: true, onClick: (cx) => this.rename(cx) }
      ]
    });
  }
  rename(cx) {
    const name = this.input.value().trim();
    const projects = readScene().projects;
    const project = projects.find((candidate) => candidate.name === this.project);
    const others = projects.map((candidate) => candidate.name).filter((other) => other !== this.project);
    this.error = nameProblem(name, others);
    if (this.error || !project) {
      cx.notify();
      return;
    }
    if (name !== this.project)
      handOver(`Could not rename ${this.project}`, () => renameProject(project, name));
    closeOverlay5(this.overlay);
  }
}

// src/projects/parts/thread-head.ts
import { div as div8 } from "gpui-kit";
import { h_flex as h_flex8, v_flex as v_flex7 } from "gpui-base";
var BUTTON = ICON_BUTTON.regular.box;
var GAP = 6;
var DRAWERS = [
  { id: "thread-files", tip: "Files of this thread", icon: "mods/files/file.svg", command: "files" },
  { id: "thread-changes", tip: "Changes of this thread", icon: "mods/changes/changes.svg", command: "changes" }
];
function drawerButtons(colors, shown, hint) {
  return DRAWERS.map((drawer) => iconButton(colors, {
    id: drawer.id,
    icon: drawer.icon,
    tip: hint(drawer.tip, drawer.command),
    active: shown === drawer.id,
    onClick: () => reportView(toggleDrawer(drawer.id))
  }));
}
function workButtons(colors, thread, hint) {
  const review = labelButton(colors, {
    id: "review",
    label: "Review",
    tip: hint("Review its branch", "review"),
    icon: REVIEW_ICON,
    raised: true,
    onClick: () => openReview2(thread)
  });
  const pull = leadPull(thread.pulls);
  const link = pull ? [
    labelButton(colors, {
      id: "pull-request",
      label: `#${pull.number}`,
      tip: hint(`Open pull request #${pull.number} in the browser`, "pull-request"),
      onClick: (cx) => cx.open_url(pull.url)
    })
  ] : [];
  return [...thread.checkout ? [review] : [], ...link];
}
function stepButton(colors, thread, step, tip) {
  const { icon } = STEP_BUTTON[step];
  const onClick = () => stepOpen(thread, step);
  if (step === "resume")
    return labelButton(colors, { id: step, label: "Resume", tip, icon, raised: true, onClick });
  if (step === "reopen")
    return iconButton(colors, { id: step, icon, tip, onClick });
  return iconButton(colors, { id: step, icon: chromeIcon("circle-check"), tip, active: thread.resolved, onClick });
}
function stepButtons2(colors, thread, hint) {
  if (isStepping(thread))
    return [markBox(spinner(colors, 12))];
  const steps = stepsOf(thread);
  return steps.map((step) => {
    const { tip } = STEP_BUTTON[step];
    return stepButton(colors, thread, step, step === steps[0] ? hint(tip, "resolve") : tip);
  });
}
function controls(colors, thread, drawer, hint) {
  const groups = [
    workButtons(colors, thread, hint),
    drawerButtons(colors, drawer, hint),
    stepButtons2(colors, thread, hint)
  ];
  return h_flex8().flex_none().gap(10).children(groups.filter((group) => group.length > 0).map((group) => h_flex8().gap(4).children(group)));
}
function title2(colors, thread, hint) {
  const name = div8().min_w(0).truncate().font_medium().text_color(colors.foreground).child(thread.title);
  if (!canRename(thread))
    return name;
  return name.id("thread-title").cursor_pointer().tooltip(hint("Rename thread", "rename-thread")).on_click(() => renameThread(thread));
}
function stateLine(colors, thread) {
  const { state, rest } = threadSummary(thread, Date.now());
  const line = toneLine(colors, state, rest).id("thread-state").flex_1().tooltip(joinParts([state, rest]) ?? state);
  return h_flex8().gap(GAP).child(div8().w(BUTTON).flex_none()).child(markBox()).child(line);
}
var threadHead = {
  render() {
    const colors = readTheme();
    const panel = readPanel();
    const { snapshot, projects } = readScene();
    const thread = threadAt(snapshot, projects, panel.thread);
    const hint = readHint(thread !== undefined && readOpenThread()?.key === thread.key);
    const name = h_flex8().flex_1().min_w(0).child(thread ? title2(colors, thread, hint) : fitted("This thread has ended.", colors.dim));
    const first = h_flex8().h(BUTTON).gap(GAP).items_center().child(iconButton(colors, {
      id: "back",
      icon: chromeIcon("chevron-left"),
      tip: hint("All threads", "threads"),
      onClick: leaveThread
    })).child(thread ? threadMark(colors, thread) : markBox()).child(name);
    const bar = v_flex7().size_full().px(8).py(7).gap(2).bg(colors.chrome).text_size(TEXT.title).child(optional(first, thread, (el, open) => el.child(controls(colors, open, panel.drawer, hint))));
    return optional(bar, thread, (el, open) => el.child(stateLine(colors, open)));
  }
};

// src/projects/parts/thread-panel.ts
import { div as div9 } from "gpui-kit";
import { ScrollHandle, v_flex as v_flex8 } from "gpui-base";
import { nextCommand as nextCommand2, setAgentOrder } from "herdr";

// src/projects/model/list-cursor.ts
function threadStopKey(thread) {
  return `thread:${thread.key}`;
}
function groupStopKey(id) {
  return `group:${id}`;
}
function threadStop(thread) {
  return { kind: "thread", key: threadStopKey(thread), thread };
}
function stopsOf(groups, folded) {
  return groups.flatMap((group) => folded.has(group.id) ? [{ kind: "group", key: groupStopKey(group.id), id: group.id }] : group.threads.map(threadStop));
}
function stopOfThread(stops, terminal) {
  return stops.find((stop) => stop.kind === "thread" && stop.thread.key === terminal)?.key ?? null;
}
function stopAt(stops, cursor, place = 0) {
  return stops.find((stop) => stop.key === cursor) ?? stops[place] ?? stops.at(-1) ?? null;
}
function steppedStop(stops, cursor, step) {
  const at = stops.findIndex((stop) => stop.key === cursor);
  if (at < 0)
    return stops[0] ?? null;
  return stops[at + step] ?? stops[at] ?? null;
}
function childOf(groups, folded, cursor) {
  let place = 0;
  for (const group of groups) {
    const stops = stopsOf([group], folded);
    const at = stops.findIndex((stop) => stop.key === cursor);
    if (at >= 0)
      return folded.has(group.id) ? place : place + 1 + at;
    place += folded.has(group.id) ? 1 : 1 + group.threads.length;
  }
  return null;
}
function stopInGroup(groups, id) {
  const [first] = groups.find((group) => group.id === id)?.threads ?? [];
  return first ? threadStopKey(first) : null;
}
function stopAfterFold(groups, id, cursor) {
  const threads = groups.find((group) => group.id === id)?.threads ?? [];
  return threads.some((thread) => threadStopKey(thread) === cursor) ? groupStopKey(id) : cursor;
}

// src/projects/parts/thread-panel.ts
var AGE_REFRESH = 60000;
function emptyText(shown) {
  if (!shown)
    return "Pick a project on the left.";
  const lead = leadOf(shown);
  if (lead && isWaiting(lead))
    return "No thread yet. The orchestrator waits on you, in the middle.";
  return "No thread yet. Ask the orchestrator for some work.";
}

class ThreadPanel {
  folded = new Set(["resolved"]);
  hovered = null;
  order = "";
  handle;
  withdraw;
  scroll = ScrollHandle.new();
  cursor = null;
  place = 0;
  groups = [];
  commands = {
    "list-down": (cx) => this.move(1, cx),
    "list-up": (cx) => this.move(-1, cx),
    "list-open": (cx) => this.open(cx),
    "list-resolve": (cx) => this.onThread((thread) => this.step(thread, stepsOf(thread)[0], cx)),
    "list-review": () => this.onThread(openReview2),
    "list-pull-request": (cx) => this.onThread((thread) => openPullRequest(thread, cx)),
    "list-leave": () => this.leave()
  };
  constructor(cx) {
    this.handle = cx.focus_handle();
    cx.timer.every(AGE_REFRESH, (tick) => tick.notify());
    reportFailureOf("Could not update the layout", syncLayout);
    this.withdraw = offerListKeyboard(() => this.handle.is_focused());
    cx.spawn((task) => this.listen(task));
  }
  render() {
    const colors = readTheme();
    const { snapshot, shown } = readScene();
    const now = Date.now();
    const groups = groupThreads(shown ? projectThreads(snapshot, shown) : []);
    const threads = groups.flatMap((group) => group.threads);
    this.groups = groups;
    this.publishOrder(agentOrder(snapshot.agents, threads));
    const on = this.handle.is_focused() ? this.settle() : null;
    const list = v_flex8().id("threads").size_full().min_h(0).px(8).pb(8).bg(colors.chrome).text_size(TEXT.title).overflow_y_scrollbar().track_scroll(this.scroll).on_mouse_down("left", (_event, cx) => cx.stop_propagation()).children(groups.flatMap((group) => this.group(colors, group, now, on))).when(threads.length === 0, (el) => el.child(div9().px(8).pt(12).text_size(TEXT.label).text_color(colors.muted).child(emptyText(shown))));
    return div9().id("thread-list").size_full().min_h(0).track_focus(this.handle).on_key_down((event, cx) => this.onKey(event, cx)).child(list);
  }
  close() {
    this.withdraw();
  }
  group(colors, group, now, on) {
    const open = !this.folded.has(group.id);
    const head = heading(colors, {
      id: group.id,
      label: group.label,
      count: group.threads.length,
      fold: { open, onToggle: (cx) => this.toggleFold(group.id, cx) },
      active: on === groupStopKey(group.id)
    });
    return open ? [head, ...group.threads.map((thread) => this.row(colors, thread, now, on))] : [head];
  }
  row(colors, thread, now, on) {
    const { tab } = thread;
    return threadRow(colors, thread, {
      hovered: this.hovered === thread.key,
      stepping: isStepping(thread),
      cursor: on === threadStopKey(thread),
      now
    }, {
      onOpen: (cx) => this.openThread(thread, cx),
      onHover: (hovered, cx) => this.hover(thread.key, hovered, cx),
      onStep: (step, cx) => this.step(thread, step, cx),
      ...tab && { onMenu: () => openThreadMenu(tab) }
    });
  }
  openThread(thread, cx) {
    if (thread.ended)
      this.step(thread, "resume", cx);
    else
      openThread(thread);
  }
  step(thread, step, cx) {
    takeStep(thread, step);
    this.hover(thread.key, false, cx);
  }
  publishOrder(order) {
    const word = order.join(" ");
    if (word === this.order)
      return;
    this.order = word;
    setAgentOrder([...order]);
  }
  hover(key, hovered, cx) {
    const next = hovered ? key : this.hovered === key ? null : this.hovered;
    if (next === this.hovered)
      return;
    this.hovered = next;
    cx.notify();
  }
  toggleFold(id, cx) {
    if (!this.folded.delete(id)) {
      this.cursor = stopAfterFold(this.groups, id, this.cursor);
      this.folded.add(id);
    }
    cx.notify();
  }
  stops() {
    return stopsOf(this.groups, this.folded);
  }
  at() {
    return stopAt(this.stops(), this.cursor, this.place);
  }
  settle() {
    const stops = this.stops();
    const stop = stopAt(stops, this.cursor, this.place);
    this.cursor = stop?.key ?? null;
    this.place = stop ? stops.indexOf(stop) : 0;
    return this.cursor;
  }
  take(from) {
    this.cursor = stopOfThread(this.stops(), from) ?? this.at()?.key ?? null;
    this.handle.focus();
    this.reveal();
  }
  reveal() {
    const child = this.cursor === null ? null : childOf(this.groups, this.folded, this.cursor);
    if (child !== null)
      this.scroll.scroll_to_item(child);
  }
  async listen(cx) {
    for (;; ) {
      const name = await nextCommand2();
      cx.notify();
      reportFailure(`Could not run ${actionOf(MOD, name)}`, attemptSync(() => this.hear(name, cx)));
    }
  }
  hear(name, cx) {
    const command = listCommand(name);
    if (name === TAKE_LIST)
      this.take(takenFrom());
    else if (command && this.handle.is_focused())
      this.commands[command](cx);
  }
  onKey(event, cx) {
    const press = { keystroke: event.keystroke, typed: event.key_char ?? null };
    const command = commandOn(LIST_COMMANDS, press, false, ["list"]);
    if (command && this.run(command.id, cx))
      cx.stop_propagation();
  }
  run(command, cx) {
    const ran = attemptSync(() => this.commands[command](cx));
    reportFailure(`Could not run ${actionOf(MOD, command)}`, ran);
    return ran.ok && ran.value;
  }
  move(step, cx) {
    const next = steppedStop(this.stops(), this.at()?.key ?? null, step);
    if (!next)
      return false;
    this.cursor = next.key;
    this.reveal();
    cx.notify();
    return true;
  }
  open(cx) {
    const stop = this.at();
    if (!stop)
      return false;
    if (stop.kind === "thread") {
      this.openThread(stop.thread, cx);
      return true;
    }
    this.folded.delete(stop.id);
    this.cursor = stopInGroup(this.groups, stop.id);
    this.reveal();
    cx.notify();
    return true;
  }
  onThread(act) {
    const stop = this.at();
    if (stop?.kind !== "thread")
      return false;
    act(stop.thread);
    return true;
  }
  leave() {
    return focusOrchestrator();
  }
}

// src/projects/parts/top-bar.ts
import { div as div10 } from "gpui-kit";
var topBar = {
  render() {
    return div10().size_full().bg(readTheme().chrome);
  }
};

// src/mods/projects.ts
function readGiven() {
  const given = asRecord(props());
  return {
    part: text(given.part) ?? MOD,
    overlay: text(given.overlay),
    project: text(given.project)
  };
}
function need(value, what) {
  if (value === null)
    throw new Error(`the projects mod needs ${what} for this part`);
  return value;
}
var PARTS = {
  top: () => topBar,
  [MOD]: (_given, cx) => new ProjectList(startBackground(cx)),
  "project-head": () => projectHead,
  tabs: () => panelTabs,
  threads: (_given, cx) => new ThreadPanel(cx),
  "thread-head": () => threadHead,
  "new-project": (given, cx) => new NewProjectDialog(need(given.overlay, "its overlay"), cx),
  "rename-project": (given, cx) => new RenameProjectDialog(need(given.overlay, "its overlay"), need(given.project, "a project"), cx),
  "project-menu": (given) => new ProjectMenu(need(given.overlay, "its overlay"), need(given.project, "a project")),
  keys: (given, cx) => new KeySheet(need(given.overlay, "its overlay"), cx)
};
function createPart(given, cx) {
  const factory = PARTS[given.part];
  if (!factory)
    throw new Error(`the projects mod has no part "${given.part}"`);
  return factory(given, cx);
}

class Projects extends View {
  part;
  init(_props, cx) {
    this.part = createPart(readGiven(), cx);
  }
  render(cx) {
    return this.part?.render(cx) ?? div11();
  }
  close() {
    this.part?.close?.();
  }
}
export {
  Projects as default
};
