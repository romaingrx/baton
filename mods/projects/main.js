// src/mods/projects.ts
import { View, div as div15 } from "gpui-kit";
import { props } from "herdr";

// src/projects/host/background.ts
import { checking, nextCommand, setBadge, window } from "herdr";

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

// src/kit/exit.ts
function outputOf(ran, name) {
  if (!ran.ok)
    return fail(ran.error || `${name} could not start`);
  const { code, stdout, stderr } = ran.value;
  return code === 0 ? ok(stdout) : fail(stderr.trim() || `${name} ended with code ${code}`);
}

// src/kit/host.ts
async function runProgram(program, args, options = {}) {
  const { name = program, ...where } = options;
  return outputOf(await attempt(() => exec(program, args, where)), name);
}
async function core(args) {
  return outputOf(await attempt(() => hc(args)), `hc ${args[0]}`);
}
function readText(path) {
  return attempt(() => readTextFile(path));
}
function runCommand(name, args) {
  return attemptSync(() => run(name, args));
}

// src/kit/mod.ts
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
function putKit(machine) {
  return runProgram(kitScript("put.sh"), machine ? [machine] : [], { timeout: START_TIMEOUT, name: "put.sh" });
}
function moveMemory(on, from, to) {
  const args = [from, to, ...on ? [on] : []];
  return runProgram(kitScript("move-memory.sh"), args, { timeout: START_TIMEOUT, name: "the move of the memory" });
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

// src/projects/host/overlays.ts
import { openOverlay } from "herdr";

// src/kit/github.ts
var PULL_URL = /^https:\/\/([^/\s]+)\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)$/;
function isPullUrl(word) {
  return PULL_URL.test(word);
}
function placeOf(url) {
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
function currentReport(labels, turn) {
  return String(labels["report-turn"]) === String(turn) ? parseReported(labels.state) : null;
}
function machineOf(address) {
  const slash = address.indexOf("/");
  return slash < 0 ? null : address.slice(0, slash);
}
function parseTerminal(raw) {
  const address = text(raw.address);
  if (!address || raw.state !== "live")
    return null;
  const labels = asRecord(raw.labels);
  return {
    address,
    machine: machineOf(address),
    name: text(raw.name),
    title: text(raw.title) ?? "",
    status: parseStatus(raw.status),
    activity: text(asRecord(raw.report).msg),
    since: typeof raw.status_ms === "number" ? raw.status_ms : null,
    agent: asRecord(raw.program).agent === true,
    project: text(labels.project),
    role: text(labels.role),
    heading: text(labels.title),
    reported: currentReport(labels, raw.turn),
    resolved: labels.resolved === "true",
    declared: parseDeclared(labels.pulls),
    kit: text(labels.kit)
  };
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
  openOverlay({ mod: "prompt", kind: "dialog", width: 420, props: { title, value, command: { name: command, args } } });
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
function openThreadMenu(tab) {
  openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: tab } });
}
function openNewProjectDialog() {
  openOverlay({ mod: MOD, kind: "dialog", width: 440, props: { part: "new-project" } });
}
function openRenameProjectDialog(project) {
  openOverlay({ mod: MOD, kind: "dialog", width: 420, props: { part: "rename-project", project } });
}
function openProjectMenu(project) {
  openOverlay({ mod: MOD, kind: "popup", width: 220, height: 103, props: { part: "project-menu", project } });
}
function openReview(thread) {
  const request = reviewOf(thread, kitScript("tell.sh"));
  if (!request)
    return;
  openOverlay({ mod: MOD, kind: "dialog", modal: true, width: 0.92, height: 0.9, props: { part: "review", request } });
}

// src/projects/model/agent-kit.ts
var KIT_VERSION = 1;
var LABELS = [
  "project",
  "role",
  "task",
  "title",
  "kit",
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
  const old = sessions.filter((session) => sessionKit(session) === "old kit");
  return [...new Set(old.map((session) => session.machine))];
}

// src/projects/host/panel.ts
import { appHome as appHome2, layout, shared as shared2 } from "herdr";

// src/projects/model/layout-tree.ts
var PANEL = "panel";
var PANEL_STACK = "panel-body";
var THREAD = "thread";
var THREAD_TERMINAL = "thread-terminal";
var THREAD_DRAWER = "thread-drawer";
var THREAD_HEAD_HEIGHT = 56;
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
  return [...byName.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, members]) => ({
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
  return focusTerminal(terminal);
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
  return {
    spaces: spaces(),
    panes: panes(),
    agents: listed,
    terminals: terminals().map(parseTerminal).filter(isPresent).map((terminal) => shownStatus(terminal, statuses)),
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
      agent: member.agent || member.status !== null,
      active: member.address === snapshot.focused,
      resolved: member.resolved,
      pane: seat?.pane.pane ?? null,
      tab: ownTab(seat),
      note: note(member),
      aside: spread ? member.machine ?? LOCAL : null,
      kit: sessionKit(member),
      since: changedAt(member, seat),
      checkout: checkout(seat, shared),
      refs,
      pulls,
      opens: seat && !beside ? "pane" : "panel",
      group: groupOf(member.status, member.resolved, leadPull(pulls)?.stage)
    };
  });
}
function ownerOf(projects, address) {
  return projects.find((project) => project.members.some((member) => member.address === address));
}
function threadAt(snapshot, projects, address) {
  const owner = ownerOf(projects, address);
  return owner && projectThreads(snapshot, owner).find((thread) => thread.key === address);
}
function projectHome(snapshot, project) {
  const { seated } = places(snapshot);
  return project.members.find((member) => seated.has(member.address))?.address ?? null;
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

// src/projects/model/waits.ts
function waits(snapshot, projects) {
  return projects.flatMap((project) => {
    const waiting = project.members.filter(isWaiting);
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
  if (thread.opens === "pane") {
    reportView(focusTerminal(thread.key));
    return;
  }
  remember(thread.project, thread.key);
  showInPanel(thread.key, true);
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
    const session = thread ?? project.members[0]?.address;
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
  const count = scene.projects.length;
  const shown = scene.shown ? scene.projects.indexOf(scene.shown) : null;
  const from = shown ?? (step === 1 ? -1 : 0);
  const next = scene.projects[(from + step + count) % count];
  if (next)
    openProject(scene, next);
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
var SELECT = Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`select-${index + 1}`, () => selectProject(index)]));
function reviewOpenThread() {
  const { snapshot, projects } = readScene();
  const thread = threadAt(snapshot, projects, readPanel().thread);
  if (thread)
    openReview(thread);
}
var COMMANDS = {
  ...SELECT,
  new: openNewProjectDialog,
  next: () => stepProject(1),
  prev: () => stepProject(-1),
  "next-waiting": openNextWait,
  threads: showThreadList,
  review: reviewOpenThread
};
async function runCommands(cx) {
  for (;; ) {
    const name = await nextCommand();
    cx.notify();
    reportFailure(`Could not run ${MOD}.${name}`, attemptSync(() => COMMANDS[name]?.()));
  }
}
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
function startBackground(cx) {
  if (checking())
    return;
  cx.spawn(runCommands);
  watchWaits(cx);
  watchPulls(cx);
  watchKits(cx);
}

// src/projects/parts/new-project.ts
import { h_flex as h_flex2, InputState } from "gpui-base";
import { closeOverlay } from "herdr";

// src/ui/dialog.ts
import { div as div2 } from "gpui-kit";
import { Input, v_flex } from "gpui-base";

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
function resolveTip(resolved) {
  return resolved ? "Reopen" : "Mark resolved";
}
function heading(colors, props) {
  const label = props.count === undefined ? props.label : `${props.label} · ${props.count}`;
  const bar = h_flex().id(props.id).px(8).h(30).flex_none().gap(5).items_center().text_size(TEXT.detail).font_medium().text_color(colors.dim).child(label);
  const folding = optional(bar, props.fold, (el, fold) => el.cursor_pointer().hover((style) => style.text_color(colors.foreground)).on_click((_event, cx) => fold.onToggle(cx)).child(svg(chromeIcon(fold.open ? "chevron-down" : "chevron-right")).size(11).flex_none()));
  return optional(folding.child(div().flex_1()), props.action, (el, action) => el.child(iconButton(colors, action)));
}
function textButton(colors, button) {
  const face = h_flex().id(button.id).h(32).px(14).items_center().rounded(8).border_1().border_color(button.primary ? colors.solid : colors.input).bg(button.primary ? colors.solid : colors.raised).text_color(button.primary ? colors.solid_foreground : colors.foreground).text_size(TEXT.label).font_medium().child(button.label);
  if (button.disabled)
    return face.opacity(0.45);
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

// src/ui/dialog.ts
var REFOCUS_AFTER = 600;
function focusSoon(input, cx) {
  input.focus();
  cx.timer.after(REFOCUS_AFTER, () => input.focus());
}
function label(colors, text) {
  return div2().pt(4).text_size(11.5).text_color(colors.dim).child(text);
}
function textField(colors, state, invalid) {
  return fieldFace(colors, Input.new(state).h(36).px(10), invalid);
}
function line(color, text) {
  return div2().text_size(11.5).text_color(color).child(text);
}
function dialog(colors, props) {
  const head = v_flex().id(props.id).w_full().p(18).gap(8).bg(colors.popover).text_color(colors.foreground).child(div2().text_size(15).font_semibold().child(props.title));
  const fields = optional(head, props.hint, (el, hint) => el.child(line(colors.dim, hint))).children([...props.fields]);
  return optional(fields, props.error, (el, error) => el.child(line(colors.blocked, error))).child(buttonRow(colors, props.buttons).pt(8));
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
        label(colors, "Name"),
        textField(colors, this.name, this.problem?.field === "name"),
        label(colors, "Machine"),
        this.machinePicker(colors),
        label(colors, "Folder"),
        textField(colors, this.folder, this.problem?.field === "folder")
      ],
      buttons: [
        { id: "cancel", label: this.starting ? "Hide" : "Cancel", onClick: () => closeOverlay(this.overlay) },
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
    return h_flex2().gap(6).flex_wrap().children(choices().map((choice) => textButton(colors, {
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
    const start = settle(() => startProject(name, this.machine, folder));
    reportFailureOf(`Could not start ${name}`, () => start);
    cx.spawn((task) => this.follow(start, task));
  }
  async follow(start, cx) {
    const started = await start;
    if (started.ok) {
      closeOverlay(this.overlay);
      return;
    }
    this.starting = false;
    this.problem = { field: null, message: started.error };
    cx.notify();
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
import { h_flex as h_flex3 } from "gpui-base";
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
    reportView(selectPanel(tab.id));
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
    return h_flex3().size_full().px(8).gap(2).items_center().bg(colors.chrome).children(TABS.map((tab) => tabButton(colors, tab, isActive(tab, active), tab.id === "threads" ? waiting : 0, () => open(tab))));
  }
};

// src/projects/parts/project-head.ts
import { div as div3, svg as svg2 } from "gpui-kit";
import { h_flex as h_flex4 } from "gpui-base";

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
    div3().flex_none().font_semibold().text_color(colors.foreground).child(session.project),
    svg2(chromeIcon("chevron-right")).size(11).flex_none().text_color(colors.dim),
    fitted(session.title, colors.muted).text_size(TEXT.label)
  ];
}
var projectHead = {
  render() {
    const colors = readTheme();
    const { snapshot, projects } = readScene();
    const session = middleSession(snapshot, projects);
    return h_flex4().size_full().pl(14).pr(8).gap(7).items_center().text_size(TEXT.title).children(session ? title(colors, session) : [fitted("No project", colors.dim)]).child(iconButton(colors, {
      id: "toggle-panel",
      icon: chromeIcon("panel-right"),
      tip: "Threads panel",
      active: !readPanel().hidden,
      onClick: () => reportView(togglePanel())
    }));
  }
};

// src/projects/parts/project-list.ts
import { div as div5 } from "gpui-kit";
import { v_flex as v_flex3 } from "gpui-base";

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
import { div as div4, svg as svg3 } from "gpui-kit";
import { h_flex as h_flex5, v_flex as v_flex2 } from "gpui-base";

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
function threadDetail(thread) {
  return joinParts([thread.aside, thread.kit, stackLabel(thread.pulls)]);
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
  const row = h_flex5().id(entry.id).px(8).py(5).flex_none().gap(7).items_center().rounded(8).cursor_pointer().when(entry.selected, (el) => el.bg(colors.selected)).hover((style) => style.bg(colors.hover)).on_click((_event, cx) => actions.onOpen(cx)).on_mouse_down("left", (_event, cx) => actions.onPress(cx)).on_mouse_up("left", (_event, cx) => actions.onDrop(cx)).child(statusMark(colors, entry.status)).child(v_flex2().flex_1().min_w(0).child(optional(h_flex5().gap(6).items_center().child(entry.detail.yours === null ? name : name.font_medium()), entry.aside, (el, aside) => el.child(div4().flex_none().text_size(TEXT.detail).text_color(colors.dim).child(aside)))).child(toneLine(colors, entry.detail.yours, entry.detail.rest)));
  return withMenu(row, actions.onMenu);
}
function threadMark(colors, thread) {
  if (thread.group === "review") {
    return markBox(svg3(REVIEW_ICON).size(12).text_color(colors.foreground)).id("review-mark").tooltip("Ready for your review");
  }
  if (thread.agent)
    return statusMark(colors, thread.status ?? "idle");
  return markBox(svg3(chromeIcon("terminal")).size(11).text_color(colors.dim));
}
function resolveButton(colors, thread, onResolve) {
  return iconButton(colors, {
    id: `resolve-${thread.key}`,
    icon: chromeIcon(thread.resolved ? "x" : "check"),
    tip: resolveTip(thread.resolved),
    small: true,
    onClick: onResolve
  });
}
function threadEnd(colors, thread, view, onResolve) {
  if (view.hovered)
    return resolveButton(colors, thread, onResolve);
  const age = threadAge(thread, view.now);
  return age === null ? null : div4().flex_none().text_size(TEXT.detail).text_color(colors.dim).child(age);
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
  const first = h_flex5().h(TITLE_LINE).gap(7).items_center().child(isYourMove(thread.group) ? title.font_medium() : title);
  const row = h_flex5().id(`thread-${thread.key}`).px(10).py(7).flex_none().gap(7).items_start().rounded(8).cursor_pointer().when(thread.active, (el) => el.bg(colors.selected)).hover((style) => style.bg(colors.hover)).on_hover((on, cx) => actions.onHover(on, cx)).on_click((_event, cx) => actions.onOpen(cx)).child(h_flex5().h(TITLE_LINE).flex_none().items_center().child(threadMark(colors, thread))).child(v_flex2().flex_1().min_w(0).child(optional(first, threadEnd(colors, thread, view, actions.onResolve), (el, end) => el.child(end))).children(threadLines(colors, thread)));
  return optional(row, actions.onMenu, withMenu);
}

// src/projects/parts/project-list.ts
class ProjectList {
  pressed = null;
  render() {
    const colors = readTheme();
    const scene = readScene();
    const offline = readOffline();
    const rows = scene.projects.map((project) => this.row(colors, scene, project, project.machines.some((machine) => offline.has(machine))));
    return v_flex3().id("project-list").size_full().min_h(0).px(8).pb(8).gap(1).bg(colors.chrome).text_size(TEXT.title).overflow_y_scrollbar().on_mouse_up("left", () => this.release()).child(heading(colors, {
      id: "projects",
      label: "Projects",
      action: { id: "new-project", icon: chromeIcon("plus"), tip: "New project", onClick: openNewProjectDialog }
    })).children(rows).when(rows.length === 0, (el) => el.child(div5().px(8).text_size(TEXT.label).text_color(colors.muted).child("No project yet. Start one with the + above.")));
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
import { v_flex as v_flex4 } from "gpui-base";
import { closeOverlay as closeOverlay2 } from "herdr";

// src/projects/host/lifecycle.ts
function label2(address, labels) {
  return core(["label", address, ...labels]);
}
function setResolved(thread, resolved) {
  reportFailureOf("Could not change the thread", () => label2(thread.key, [`resolved=${resolved ? "true" : ""}`]));
}
async function renameProject(project, name) {
  const moved = await all(project.machines.map((on) => moveMemory(on, project.name, name)));
  if (!moved.ok)
    return moved;
  const labelled = await all(project.members.map((member) => label2(member.address, [`project=${name}`])));
  if (!labelled.ok)
    return labelled;
  renameStored(project.name, name);
  const lead = leadOf(project);
  if (!lead || !(lead.agent || lead.status !== null))
    return DONE;
  return sendToSession(lead.address, `The person renamed this project to "${name}". Its memory folder has that name now.`);
}
async function closeProject(ownSpace, outside) {
  const closed = ownSpace ? runCommand("space.close", { id: ownSpace, confirmed: true }) : DONE;
  if (!closed.ok)
    return closed;
  return all(outside.map((address) => core(["kill", address])));
}
function ungroupProject(project) {
  const cleared = LABELS.map((name) => `${name}=`);
  return all(project.members.map((member) => label2(member.address, cleared)));
}

// src/projects/model/footprint.ts
function projectFootprint(snapshot, project) {
  const members = new Set(project.members.map((member) => member.address));
  const spaceOfTab = new Map(snapshot.spaces.flatMap((space) => space.tabs.map((tab) => [tab.id, space])));
  const sessions = snapshot.panes.filter((pane) => pane.terminal !== null);
  const spaceOf = (address) => spaceOfTab.get(sessions.find((pane) => pane.terminal === address)?.tab ?? "");
  const home = spaceOf(leadOf(project)?.address);
  const foreign = sessions.some((pane) => spaceOfTab.get(pane.tab) === home && !members.has(pane.terminal ?? ""));
  const space = home && !foreign ? home.id : null;
  const outside = [...members].filter((address) => space === null || spaceOf(address)?.id !== space);
  return { space, outside };
}

// src/projects/parts/project-menu.ts
function endings(project) {
  const { snapshot } = readScene();
  const { space, outside } = projectFootprint(snapshot, project);
  const all = count(project.members.length, "session");
  return [
    {
      id: "close-project",
      icon: chromeIcon("x"),
      label: "Close project",
      consequence: `End ${all}`,
      run: () => closeProject(space, outside)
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
    return v_flex4().id("project-menu").w_full().p(5).bg(colors.popover).text_size(12.8).children(items.map((item) => menuItem(colors, item)));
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
    closeOverlay2(this.overlay);
    openRenameProjectDialog(this.name);
  }
  ask(id, cx) {
    this.asked = id;
    cx.notify();
  }
  end(ending) {
    closeOverlay2(this.overlay);
    reportFailureOf(`Could not end ${this.name}`, ending.run);
  }
}

// src/projects/parts/rename-project.ts
import { InputState as InputState2 } from "gpui-base";
import { closeOverlay as closeOverlay3 } from "herdr";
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
        { id: "cancel", label: "Cancel", onClick: () => closeOverlay3(this.overlay) },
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
    closeOverlay3(this.overlay);
    if (name === this.project)
      return;
    reportFailureOf(`Could not rename ${this.project}`, () => renameProject(project, name));
  }
}

// src/review/dialog.ts
import { h_flex as h_flex11, InputState as InputState3, TextareaState, v_flex as v_flex8, VirtualListScrollHandle } from "gpui-base";
import { closeOverlay as closeOverlay4 } from "herdr";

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
  if (!author || !url || !discussion || typeof value.quote !== "string")
    return null;
  return { author, url, quote: value.quote, discussion, post: parsePosting(value.post) };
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
  return `In answer to @${about.author} on GitHub (${about.url})${posted}:
> ${about.quote}`;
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
var QUOTE = 160;
function aboutOf(discussion) {
  const [first] = discussion.remarks;
  if (!first)
    return null;
  const start = first.body.trim().split(`
`)[0] ?? "";
  const quote = start.length > QUOTE ? `${start.slice(0, QUOTE)}…` : start;
  return { author: first.author, url: first.url, quote, discussion: discussion.id, post: "none" };
}
function discussionsAt(discussions, anchor) {
  const key = anchorKey(anchor);
  return discussions.filter((discussion) => anchorKey(discussion) === key);
}

// src/review/host/deliver.ts
var SEND_TIMEOUT2 = 120000;
function deliver(to, message) {
  if (!to.command)
    return core(["send", to.terminal, message]);
  const [program = "", ...args] = to.command;
  return runProgram(program, [...args, message], {
    timeout: SEND_TIMEOUT2,
    name: program.slice(program.lastIndexOf("/") + 1)
  });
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
  const pull = layer && placeOf(layer.url);
  if (!layer || !pull)
    return readWithGit(place, branch, layer);
  const own = await holds(place, pull);
  if (!own.ok)
    return own;
  return own.value ? readWithGit(place, branch, layer) : readFromGitHub(place, layer);
}
async function readDiscussions(place, layer) {
  const pull = layer && placeOf(layer.url);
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
  const pull = placeOf(layer.url);
  if (!pull)
    return fail(`${layer.url} is not the URL of a pull request`);
  const fields = [`discussion=${about.discussion}`, `body=${body}`].flatMap((field) => ["-f", field]);
  const posted = await askGitHub(place, pull.host, REPLY_MUTATION, fields);
  return posted.ok ? posted : fail(`GitHub did not take the reply to @${about.author}: ${posted.error}`);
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
  return courier.send(reviewMessage(courier.read(), paths, layer));
}

// src/review/model/tree.ts
function folder(path, name) {
  return { path, name, folders: new Map, files: [] };
}
function place3(root, entry) {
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
function rowsOf(node, depth, folded) {
  const folders = [...node.folders.values()].map(joined).sort((a, b) => a.name.localeCompare(b.name));
  const below = folders.flatMap((child) => {
    const open = !folded.has(child.path);
    const head = { kind: "folder", path: child.path, name: child.name, depth, open };
    return open ? [head, ...rowsOf(child, depth + 1, folded)] : [head];
  });
  const files = node.files.map(({ name, entry }) => ({ kind: "file", name, depth, entry }));
  return [...below, ...files];
}
function fileTree(files, folded) {
  const root = folder("", "");
  for (const entry of files)
    place3(root, entry);
  return rowsOf(root, 0, folded);
}
function filterFiles(files, typed) {
  const word = typed.trim().toLowerCase();
  return files.filter((entry) => entry.file.path.toLowerCase().includes(word));
}
function inTreeOrder(files) {
  return fileTree(files, new Set).flatMap((row) => row.kind === "file" ? [row.entry] : []);
}

// src/review/host/store.ts
import { setShared as setShared2, shared as shared3 } from "herdr";
var REVIEWS = `${MOD}.reviews`;
function readDraft(key) {
  return parseDrafts(shared3(REVIEWS))[key] ?? NO_DRAFT;
}
function saveDraft(key, draft) {
  setShared2(REVIEWS, withDraft(parseDrafts(shared3(REVIEWS)), key, draft));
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
import { div as div6 } from "gpui-kit";
import { h_flex as h_flex6, Textarea, v_flex as v_flex5 } from "gpui-base";
function composer(colors, props) {
  return v_flex5().id("review-composer").flex_none().p(10).gap(8).border_t(1).border_color(colors.border).bg(colors.chrome).child(h_flex6().gap(8).items_center().text_size(11.5).child(div6().flex_none().text_color(colors.muted).child(props.where)).child(div6().flex_1().min_w(0).truncate().font_family(props.type.family).text_color(colors.dim).child(props.code.trim()))).child(fieldFace(colors, Textarea.new(props.field).h(96).p(8))).child(buttonRow(colors, props.buttons));
}

// src/review/view/diff.ts
import { div as div8 } from "gpui-kit";
import { h_flex as h_flex7, Scrollbar, v_flex as v_flex6, v_virtual_list } from "gpui-base";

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
import { div as div7 } from "gpui-kit";
function counts(colors, added, removed) {
  const count = (amount, sign, color) => div7().flex_none().text_size(11).text_color(color).child(`${sign}${amount}`);
  return [
    ...added > 0 ? [count(added, "+", colors.ansi2)] : [],
    ...removed > 0 ? [count(removed, "−", colors.ansi1)] : []
  ];
}

// src/review/view/metrics.ts
var NUMBER_DIGITS = 4;
var MARK2 = 3;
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
  return MARK2 + numbers(type) + codeGap(type);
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
  return div8().w(numbers(type)).flex_none().text_right().text_color(colors.dim).child(number === null ? "" : String(number));
}
function lineRow(colors, type, row, active) {
  const { line } = row;
  const face = h_flex7().w_full().h(type.row).flex_none().gap(codeGap(type)).cursor_pointer().hover((style) => style.bg(colors.hover)).child(h_flex7().h_full().flex_none().child(optional(div8().w(MARK2).h_full().flex_none(), edgeOf(colors, row, active), (el, color) => el.bg(color))).child(lineNumber(colors, type, line.now ?? line.old))).child(codeText(colors, type, row));
  if (active)
    return face.bg(`${colors.accent}26`);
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
      const span = div8().flex_none().whitespace_nowrap().child(part || " ");
      return color ? span.text_color(colors[color]) : span;
    });
  });
  return h_flex7().flex_1().min_w(0).children(parts);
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
  return h_flex7().w_full().h(type.row).flex_none().pl(gutter(type)).items_center().bg(colors.raised).text_size(type.size - 1).text_color(colors.dim).child(text);
}
function edge(colors, card) {
  if (card.stale)
    return colors.blocked;
  return card.from === "github" ? colors.muted : colors.accent;
}
function cardRow(colors, type, row, columns) {
  return div8().w_full().h(rowHeight(row, type)).flex_none().pl(gutter(type)).py(COMMENT_GAP).cursor_pointer().child(v_flex6().w(cardWidth(columns, type)).h_full().px(COMMENT_PAD.x).py(COMMENT_PAD.y).rounded(6).bg(colors.raised).border_l(2).border_color(edge(colors, row)).text_color(colors.foreground).children(row.lines.map((line) => div8().h(type.row).flex_none().whitespace_nowrap().when(line.head, (el) => el.text_color(colors.muted)).child(line.text || " "))));
}
function plainRow(colors, type, text) {
  return div8().w_full().h(type.row).flex_none().px(12).truncate().text_color(colors.dim).child(text);
}
function cardHead(colors, type, file) {
  const cut = file.path.lastIndexOf("/");
  const bar = h_flex7().w_full().h(FILE_HEAD).px(12).gap(8).items_center().bg(colors.raised).border_t(1).border_b(1).border_color(colors.border).text_size(type.size - 1).text_color(colors.foreground).child(div8().flex_none().child(file.path.slice(cut + 1))).child(div8().min_w(0).truncate().text_color(colors.muted).child(file.path.slice(0, cut + 1)));
  const head = optional(bar, file.from, (el, from) => el.child(div8().min_w(0).truncate().text_color(colors.dim).child(`from ${from}`))).children(counts(colors, file.added, file.removed));
  return div8().w_full().h(FILE_GAP + FILE_HEAD).flex_none().pt(FILE_GAP).child(head);
}
function stickyHead(colors, type, file) {
  return div8().absolute().top(0).left(0).right(0).bg(colors.popover).child(cardHead(colors, type, file));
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
  return div8().id("review-diff-box").flex_1().min_h(0).relative().font_family(type.family).text_size(type.size).font_weight(type.weight).on_size_change((size, cx) => props.onWidth(size.width / readZoom(), cx)).on_mouse_down("left", (event) => props.onPress(event.modifiers.shift)).on_scroll_wheel((_event, cx) => props.onScroll(cx)).child(div8().id("review-diff-x").size_full().overflow_x_scrollbar().child(div8().w_full().min_w(diffWidth(props.widest, type)).h_full().child(list))).child(Scrollbar.vertical("review-diff").viewport_from_layout().absolute().inset_0()).children(props.shown ? [stickyHead(colors, type, props.shown)] : []);
}

// src/review/view/foot.ts
import { div as div9 } from "gpui-kit";
import { h_flex as h_flex8, Input as Input2 } from "gpui-base";
function reviewFoot(colors, props) {
  const bar = h_flex8().flex_none().p(10).gap(10).items_center().border_t(1).border_color(colors.border).child(fieldFace(colors, Input2.new(props.note).flex_1().min_w(0).h(32).px(10)));
  return optional(bar, props.error, (el, error) => el.child(div9().max_w(520).text_size(11.5).text_color(colors.blocked).child(error))).child(textButton(colors, props.send));
}

// src/review/view/head.ts
import { div as div10, svg as svg4 } from "gpui-kit";
import { h_flex as h_flex9 } from "gpui-base";
function pullTab(colors, pull, shown, onPick) {
  return tabFace(colors, `review-pull-${pull.number}`, shown).max_w(340).min_w(0).text_size(11.5).on_click((_event, cx) => onPick(cx)).child(div10().flex_none().font_medium().child(`#${pull.number}`)).child(div10().min_w(0).truncate().child(pull.title)).child(div10().flex_none().text_color(colors.dim).child(pull.state));
}
function pullStrip(colors, props) {
  if (props.choices.length < 2)
    return [];
  const tabs = props.choices.map((pull) => pullTab(colors, pull, pull.url === props.shown?.url, (cx) => props.onPick(pull, cx)));
  return [
    h_flex9().h(34).flex_none().px(10).gap(4).items_center().border_b(1).border_color(colors.border).children(tabs)
  ];
}
function reviewHead(colors, props) {
  const added = props.files.reduce((sum, file) => sum + file.added, 0);
  const removed = props.files.reduce((sum, file) => sum + file.removed, 0);
  const bar = h_flex9().h(44).flex_none().px(14).gap(8).items_center().border_b(1).border_color(colors.border).text_size(13).child(svg4(chromeIcon("git-compare")).size(14).flex_none().text_color(colors.muted)).child(div10().flex_none().font_semibold().child("Review")).child(div10().min_w(0).truncate().text_color(colors.muted).child(props.title));
  return optional(bar, props.range, (el, range) => el.child(div10().flex_none().px(6).py(1).rounded(4).border_1().border_color(colors.border).text_size(11).text_color(colors.muted).child(range))).children(counts(colors, added, removed)).child(div10().flex_1()).child(props.loading ? spinner(colors, 13) : iconButton(colors, {
    id: "review-refresh",
    icon: `mods/${MOD}/refresh.svg`,
    tip: "Read the diff again",
    onClick: props.onRefresh
  })).child(iconButton(colors, { id: "review-close", icon: chromeIcon("x"), tip: "Close", onClick: props.onClose }));
}

// src/review/view/tree.ts
import { div as div11, svg as svg5 } from "gpui-kit";
import { h_flex as h_flex10, Input as Input3, v_flex as v_flex7 } from "gpui-base";
var TREE_ROW = 24;
function inset(depth) {
  return 8 + depth * 14;
}
function folderRow(colors, row, onFold) {
  return h_flex10().id(`review-folder-${row.path}`).h(TREE_ROW).flex_none().pl(inset(row.depth)).pr(8).gap(6).items_center().rounded(6).cursor_pointer().text_color(colors.muted).hover((style) => style.bg(colors.hover)).on_click((_event, cx) => onFold(cx)).child(svg5(chromeIcon("folder")).size(12).flex_none()).child(div11().min_w(0).truncate().child(row.name)).child(svg5(chromeIcon(row.open ? "chevron-down" : "chevron-right")).size(10).flex_none().text_color(colors.dim));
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
  return h_flex10().id(`review-file-${file.path}`).h(TREE_ROW).flex_none().pl(inset(row.depth) + 18).pr(8).gap(8).items_center().rounded(6).cursor_pointer().when(open, (el) => el.bg(colors.selected)).hover((style) => style.bg(colors.hover)).on_click((_event, cx) => onOpen(cx)).child(div11().flex_1().min_w(0).truncate().text_color(nameColor(colors, entry)).child(row.name)).when(entry.discussions.length > 0, (el) => el.child(countPill(colors, entry.discussions.length, null))).when(entry.comments.length > 0, (el) => el.child(countPill(colors, entry.comments.length, colors.accent))).children(counts(colors, file.added, file.removed));
}
function fileList(colors, props) {
  const draw = (row) => row.kind === "folder" ? folderRow(colors, row, (cx) => props.onFold(row.path, cx)) : fileRow(colors, row, row.entry.file.path === props.open, (cx) => props.onOpen(row.entry.file.path, cx));
  const filter = Input3.new(props.filter).h(26).flex_none().mx(6).mt(6).px(8).rounded(6).border_1().border_color(colors.border).text_size(12).text_color(colors.foreground);
  const tree = v_flex7().id("review-files").flex_1().min_h(0).p(6).overflow_y_scrollbar().children(props.rows.map(draw)).when(props.rows.length === 0, (el) => el.child(div11().p(8).text_size(12).text_color(colors.muted).child(props.empty)));
  return v_flex7().w(300).h_full().flex_none().border_r(1).border_color(colors.border).text_size(12).child(filter).child(tree);
}

// src/kit/memo.ts
function remember2(compute, keyOf = (...args) => args) {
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
var ADDRESS2 = "Address this comment.";

class ReviewDialog {
  overlay;
  request;
  field = TextareaState.new({
    placeholder: "Write a comment. Shift-click another line to comment on all the lines between.",
    rows: 4
  });
  note = InputState3.new({ placeholder: "A word on the whole branch (optional)" });
  filter = InputState3.new({ placeholder: "Filter files…" });
  scroll = VirtualListScrollHandle.new();
  handle;
  subject;
  reading = UNREAD;
  kept = new Map;
  sending = NOT_SENT;
  broken = null;
  open = null;
  folded = new Set;
  target = null;
  shift = false;
  width = FIRST_WIDTH;
  built = new Map;
  version = 0;
  edition = 0;
  building = false;
  drawn = null;
  checked = [];
  ordered = remember2((files, comments, discussions) => inTreeOrder(reviewFiles(files, comments, discussions)), (files, comments, discussions) => [files, JSON.stringify(comments), discussions]);
  treeRows = remember2((files, typed, folded) => fileTree(filterFiles(files, typed), folded));
  constructor(overlay, request, cx) {
    this.overlay = overlay;
    this.request = request;
    this.subject = request.layers.find((layer) => layer.number === request.opens) ?? null;
    this.handle = cx.focus_handle();
    this.note.set_value(readDraft(this.key()).note);
    this.note.on("change", (_event, change) => change.notify());
    this.filter.on("change", (_event, change) => change.notify());
    this.note.on("blur", () => this.keepNote());
    this.field.on("submit", (event, submit) => {
      if (event.secondary)
        this.keepComment(submit);
    });
    this.load(cx, NOTHING_READ);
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
    return v_flex8().id("review").size_full().bg(colors.popover).text_color(colors.foreground).track_focus(this.handle).child(this.head(colors, contents)).children(this.strip(colors)).child(h_flex11().flex_1().min_h(0).items_start().child(this.tree(colors, files, drawn, open)).child(this.diffSide(colors, type, drawn, shown))).child(this.foot(colors, draft));
  }
  close() {
    this.keepTyped();
    this.keepNote();
  }
  head(colors, contents) {
    return reviewHead(colors, {
      title: this.request.title,
      range: rangeLabel(this.subject, this.request.branch, contents.diff?.base),
      files: contents.diff?.files ?? NO_FILES,
      loading: isReading(this.reading),
      onRefresh: (cx) => this.load(cx, contentsOf(this.reading)),
      onClose: () => closeOverlay4(this.overlay)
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
      empty: emptyText2(this.reading),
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
    if (this.sending.kind === "failed")
      this.sending = NOT_SENT;
    this.version++;
    this.scroll.scroll_to_item(0);
    this.field.set_value("");
    this.note.set_value(readDraft(this.key()).note);
    this.load(cx, lastRead(this.kept, layer));
  }
  diffSide(colors, type, drawn, shown) {
    const side = v_flex8().flex_1().min_w(0).h_full();
    if (drawn.rows.length === 0)
      return side;
    const { target } = this;
    const pane = side.child(diffPane(colors, {
      rows: drawn.rows,
      heights: drawn.heights,
      widest: drawn.widest,
      type,
      columns: drawn.columns,
      scroll: this.scroll,
      onScroll: (cx) => this.follow(drawn, cx),
      shown,
      active: new Set(target ? spanRows(this.rowsIn(target.anchor.path), target.anchor).map((row) => row.key) : []),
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
    const own = this.rowsIn(row.anchor.path);
    if (this.shift && row.kind === "line" && this.extend(own, row.anchor, cx))
      return;
    this.keepTyped();
    const written = commentAt(readDraft(this.key()), row.anchor);
    this.target = targetAt(own, row.anchor, written, answerOf(written, this.aboutAt(row.anchor)));
    this.field.set_value(written?.body ?? "");
    this.field.focus();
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
    this.field.focus();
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
    this.handle.focus();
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
  clearSent(key) {
    saveDraft(key, NO_DRAFT);
    this.sending = NOT_SENT;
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
    this.sending = SENDING;
    cx.spawn(async (task) => {
      const delivered = await settle(() => sendReview(this.courier(key), subject, paths));
      if (delivered.ok) {
        this.clearSent(key);
        closeOverlay4(this.overlay);
        return;
      }
      this.sending = key === this.key() ? sendFailed(delivered.error) : NOT_SENT;
      task.notify();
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

// src/projects/parts/thread-head.ts
import { div as div12 } from "gpui-kit";
import { h_flex as h_flex12, v_flex as v_flex9 } from "gpui-base";
var BUTTON = ICON_BUTTON.regular.box;
var GAP = 6;
var DRAWERS = [
  { id: "thread-files", tip: "Files of this thread", icon: "mods/files/file.svg" },
  { id: "thread-changes", tip: "Changes of this thread", icon: "mods/changes/changes.svg" }
];
function drawerButtons(colors, shown) {
  return DRAWERS.map((drawer) => iconButton(colors, {
    id: drawer.id,
    icon: drawer.icon,
    tip: drawer.tip,
    active: shown === drawer.id,
    onClick: () => reportView(toggleDrawer(drawer.id))
  }));
}
function workButtons(colors, thread) {
  const review = labelButton(colors, {
    id: "review",
    label: "Review",
    tip: "Review its branch",
    icon: REVIEW_ICON,
    raised: true,
    onClick: () => openReview(thread)
  });
  const pull = leadPull(thread.pulls);
  const link = pull ? [
    labelButton(colors, {
      id: "pull-request",
      label: `#${pull.number}`,
      tip: `Open pull request #${pull.number} in the browser`,
      onClick: (cx) => cx.open_url(pull.url)
    })
  ] : [];
  return [...thread.checkout ? [review] : [], ...link];
}
function resolveButton2(colors, thread) {
  return iconButton(colors, {
    id: "resolve",
    icon: chromeIcon("circle-check"),
    tip: resolveTip(thread.resolved),
    active: thread.resolved,
    onClick: () => {
      setResolved(thread, !thread.resolved);
      showThreadList();
    }
  });
}
function controls(colors, thread, drawer) {
  const groups = [workButtons(colors, thread), drawerButtons(colors, drawer), [resolveButton2(colors, thread)]];
  return h_flex12().flex_none().gap(10).children(groups.filter((group) => group.length > 0).map((group) => h_flex12().gap(4).children(group)));
}
function title2(colors, thread) {
  const name = div12().min_w(0).truncate().font_medium().text_color(colors.foreground).child(thread.title);
  if (!canRename(thread))
    return name;
  return name.id("thread-title").cursor_pointer().tooltip("Rename thread").on_click(() => renameThread(thread));
}
function stateLine(colors, thread) {
  const { state, rest } = threadSummary(thread, Date.now());
  const line = toneLine(colors, state, rest).id("thread-state").flex_1().tooltip(joinParts([state, rest]) ?? state);
  return h_flex12().gap(GAP).child(div12().w(BUTTON).flex_none()).child(markBox()).child(line);
}
var threadHead = {
  render() {
    const colors = readTheme();
    const panel = readPanel();
    const { snapshot, projects } = readScene();
    const thread = threadAt(snapshot, projects, panel.thread);
    const name = h_flex12().flex_1().min_w(0).child(thread ? title2(colors, thread) : fitted("This thread has ended.", colors.dim));
    const first = h_flex12().h(BUTTON).gap(GAP).items_center().child(iconButton(colors, {
      id: "back",
      icon: chromeIcon("chevron-left"),
      tip: "All threads",
      onClick: showThreadList
    })).child(thread ? threadMark(colors, thread) : markBox()).child(name);
    const bar = v_flex9().size_full().px(8).py(7).gap(2).bg(colors.chrome).text_size(TEXT.title).child(optional(first, thread, (el, open) => el.child(controls(colors, open, panel.drawer))));
    return optional(bar, thread, (el, open) => el.child(stateLine(colors, open)));
  }
};

// src/projects/parts/thread-panel.ts
import { div as div13 } from "gpui-kit";
import { v_flex as v_flex10 } from "gpui-base";
import { setAgentOrder } from "herdr";
var AGE_REFRESH = 60000;
function emptyText3(shown) {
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
  constructor(cx) {
    cx.timer.every(AGE_REFRESH, (tick) => tick.notify());
    reportFailureOf("Could not update the layout", syncLayout);
  }
  render() {
    const colors = readTheme();
    const { snapshot, shown } = readScene();
    const now = Date.now();
    const groups = groupThreads(shown ? projectThreads(snapshot, shown) : []);
    const threads = groups.flatMap((group) => group.threads);
    this.publishOrder(agentOrder(snapshot.agents, threads));
    return v_flex10().id("threads").size_full().min_h(0).px(8).pb(8).bg(colors.chrome).text_size(TEXT.title).overflow_y_scrollbar().children(groups.flatMap((group) => this.group(colors, group, now))).when(threads.length === 0, (el) => el.child(div13().px(8).pt(12).text_size(TEXT.label).text_color(colors.muted).child(emptyText3(shown))));
  }
  group(colors, group, now) {
    const open = !this.folded.has(group.id);
    const head = heading(colors, {
      id: group.id,
      label: group.label,
      count: group.threads.length,
      fold: { open, onToggle: (cx) => this.toggleFold(group.id, cx) }
    });
    return open ? [head, ...group.threads.map((thread) => this.row(colors, thread, now))] : [head];
  }
  row(colors, thread, now) {
    const { tab } = thread;
    return threadRow(colors, thread, { hovered: this.hovered === thread.key, now }, {
      onOpen: () => openThread(thread),
      onHover: (hovered, cx) => this.hover(thread.key, hovered, cx),
      onResolve: (cx) => {
        setResolved(thread, !thread.resolved);
        this.hover(thread.key, false, cx);
      },
      ...tab && { onMenu: () => openThreadMenu(tab) }
    });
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
    if (!this.folded.delete(id))
      this.folded.add(id);
    cx.notify();
  }
}

// src/projects/parts/top-bar.ts
import { div as div14 } from "gpui-kit";
var topBar = {
  render() {
    return div14().size_full().bg(readTheme().chrome);
  }
};

// src/mods/projects.ts
function readGiven() {
  const given = asRecord(props());
  return {
    part: text(given.part) ?? MOD,
    overlay: text(given.overlay),
    project: text(given.project),
    request: parseRequest(given.request)
  };
}
function need(value, what) {
  if (value === null)
    throw new Error(`the projects mod needs ${what} for this part`);
  return value;
}
var PARTS = {
  top: () => topBar,
  [MOD]: (_given, cx) => {
    startBackground(cx);
    return new ProjectList;
  },
  "project-head": () => projectHead,
  tabs: () => panelTabs,
  threads: (_given, cx) => new ThreadPanel(cx),
  "thread-head": () => threadHead,
  "new-project": (given, cx) => new NewProjectDialog(need(given.overlay, "its overlay"), cx),
  "rename-project": (given, cx) => new RenameProjectDialog(need(given.overlay, "its overlay"), need(given.project, "a project"), cx),
  "project-menu": (given) => new ProjectMenu(need(given.overlay, "its overlay"), need(given.project, "a project")),
  review: (given, cx) => new ReviewDialog(need(given.overlay, "its overlay"), need(given.request, "what to review"), cx)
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
    return this.part?.render(cx) ?? div15();
  }
  close() {
    this.part?.close?.();
  }
}
export {
  Projects as default
};
