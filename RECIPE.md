# Baton

A window for work in projects with Claude Code. The left side lists the
projects. The middle shows the orchestrator of the open project: a Claude Code
session that the person talks to. The right side lists the threads of that
project, each one a Claude Code session with one task, in groups that say whose
move it is.

![Baton](preview.png)

## What you see

Three columns, left to right, each as high as the window. A line of 1px in the
theme's `border` color divides them. The window has no title bar. Each column
starts with a strip of 40px, so that what is under the three strips starts on
one line. The text has four sizes: 13px for a name or a title, 12px for a tab,
a button or a sentence, 11px for a heading, a line under a name or the number
of a pull request, and 10.5px in a badge.

- **Sidebar, 250px wide** (200px to 320px), in the `chrome` color.
  - The strip at the top is empty: it drags the window, under the window
    buttons of macOS.
  - Under it, the heading "Projects" (11px, `dim`) with a `+` button, then one
    row for each project. A row has a mark of 14px, the name (13px), the
    machine at the right when the project is not on this computer (11px,
    `dim`), and one line under the name (11px) such as "1 to review · 1
    waiting · 1 working" or "No thread". What is the person's move in that
    line is in the `foreground` color, the rest in `muted`. The name is in
    `foreground`, and in `muted` for a project with no open thread whose
    orchestrator does not wait. The open project has the `selected`
    background.
- **Work, 3 parts of the width that is left.** It has no least width: in a
  narrow window the middle gives way, and the panel stays whole.
  - The strip at the top names the session that the middle shows: its mark,
    the name of its project (13px, semibold), and "Orchestrator" or the title
    of a thread (12px, `muted`). It drags the window. A button of 24px at its
    right end shows or hides the right column.
  - One pane with the terminal of the orchestrator: 8px around it, corners of
    8px, a border of 1px that takes the `accent` color with the focus. Under
    it, the status bar of Herdr, 28px.
- **Panel, 2 parts of that width**, at least 360px, in the `chrome` color.
  - The strip at the top has the tabs Threads, Files and Changes (12px). The
    open tab has the `selected` background. Threads carries a red pill with
    the number of sessions that wait on the person.
  - Threads: one folding heading for each group that has a thread, in this
    order: Ready for review, Waiting on you, Finished, Working, Landing, Idle,
    Resolved. A row has up to three lines. The first has the mark, the title
    of the thread (13px) and its age at the right (11px, `dim`). The second
    has its pull requests, such as "#41 in review", after "ended" for a
    thread whose session ended and that is not resolved. The third has what
    its agent says, such as the question it waits on.
  - A click on a thread puts its terminal in the panel, under a header of
    56px. Its first line has the title, a "Review" button for its branch, its
    pull request as "#41", the Files and Changes drawers, and resolve, with a
    "Resume" button before it for a thread whose session ended. A click on
    the title renames the thread. Its second line, as wide as the header,
    has the state, such as "Ready for review · 3m · #41 in review".
  - Files and Changes are Herdr's own mods.

## How it behaves

- **Status marks,** the shapes of Herdr's own agent list, so that no state is
  told by its color alone:
  - working: a spinner of 12px in the `working` color, one turn in 900 ms;
  - blocked: a bold "!" on a square with corners of 4px, in the `blocked` color;
  - done: a full dot of 7px in the `done` color;
  - idle: a ring of 7px in the `dim` color;
  - a terminal with no agent, and a thread whose session ended: a small
    terminal icon;
  - a thread that is ready for review: the icon of the "Review" button.
- **A thread that reported `needs-you`** counts as blocked until it works
  again.
- **The person's move.** The name of a project or a thread whose next step is
  the person's is in medium weight: one that waits on them, or one with a pull
  request to review. Red is only on a mark and on the pill of the Threads tab.
- **Groups.** A blocked thread is under Waiting on you, a working one under
  Working. A thread that rests goes by its pull requests: Ready for review when
  one is open for review, Landing when all are approved or merged.
- **Clicks.**
  - A project: shows its orchestrator and the thread it had open.
  - `+`: a dialog asks for a name, a machine and a folder, and starts the
    orchestrator.
  - A right-click on a project: rename, close (ends its sessions, and removes
    its resolved threads) or ungroup (keeps them).
  - A drag of a project onto another one: moves it there in the list.
  - A thread: opens it in the panel. The Threads tab shows the list again.
  - A thread whose session ended: resumes it, with its conversation, and
    opens it in the panel.
  - A thread row under the pointer: shows a button that resolves it, which
    ends its session. For a thread whose session ended, a button resumes it,
    and a second one resolves it while it is not resolved. For a resolved
    thread that still runs, one ends its session and a second one opens it
    again. The row shows a spinner while a step runs.
- **Keys.** Every action of the layout but a few has a key, with Command in
  it: the next session that waits, the next and the previous thread and
  project, the thread list, the review, resolve, rename, Files and Changes,
  the panel, the keyboard to the orchestrator or to the thread, and the first
  nine projects by their place (`keys.json`). The thread list takes the
  keyboard: plain keys then move over its rows, open the thread of a row with
  the keyboard in it, and resolve it, review it or open its pull request. A
  folded group opens from its heading. In the review, plain keys move
  over the lines, take several of them, open and keep a comment, and step
  through the files and the pull requests; one key keeps the comment from
  the comment box and sends the review from the note. A sheet of
  keys shows what applies now: a window over the layout, and a column beside
  the diff in the review. `docs/guide.md` has both tables, and what is left to
  the mouse.
- **The app's icon** shows the number of sessions that wait. A session that
  waits posts no notice and plays no sound. Only a step that failed posts one.
- **Review.** An overlay with the files that the thread's branch changed, as a
  tree, and the diff of all of them in one scroll. A click on a line takes a
  comment. Send types the comments into the thread as one message.

## Built from

- **Layout:** `layouts/projects.json`. A row of three columns:
  `sidebar` (blocks `sidebar-top` and `projects`), `work` (block `work-head`,
  block `main` with `{"tab": "active"}`, and block `status` with the mod
  `workspace-status`), and
  `panel` (block `panel-tabs`, and a stack `panel-body` of `threads`, `files`
  and `changes`). The tree is flat: a mod may not send a tree that nests more
  than 16 levels.
- **Mod `projects`** (`mods/projects`), one bundle. A block or an overlay picks
  a part with `props.part`: `top`, `projects`, `project-head`, `tabs`,
  `threads`, `thread-head`, and the overlays `new-project`, the project's
  menu and the rename dialog.
- **Mod `review`** (`mods/review`), one bundle: the review of a thread's
  branch, over the window. `projects` opens it with
  `openOverlay({ mod: "review", props: { request } })`.
- **Shipped mods:** `files`, `changes`, `workspace-status`, and the icons of
  `workspace-chrome`.
- **`herdr` functions:** `terminals`, `agents`, `spaces`, `panes`, `machines`,
  `focused`, `layout`, `window`, `theme`, `settings`, `props`, `shared`,
  `setShared`, `setBadge`, `setAgentOrder`, `openOverlay`, `closeOverlay`,
  `notify`, `nextCommand`, `keys`, `run`, `exec`, `hc`, `readTextFile`,
  `appHome`, `checking`.
- **App commands:** `layout.set`, `layout.show`, `layout.hide`,
  `layout.select`, `layout.toggle`, `pane.focus`, `space.close`.
- **Its own commands:** each mod names its commands once, with their words and
  keys (`src/projects/model/commands.ts`, `src/review/model/commands.ts`). The
  palette of `mod.json`, `keys.json`, the key in a tooltip and the tables of
  the guide are made from those lists. `projects.<command>` reaches the copy
  of the mod in the sidebar through `nextCommand`, and `review.<command>` the
  open review. The review also reads its keys itself, with `on_key_down`.
- **State:** a project is every live terminal with the same `project` label.
  The labels of a terminal hold the role, the title, the report and the pull
  requests of a session. The mod keeps the order of the projects, the open
  thread of each and the pull requests it read in the app's shared values.
- **Programs:** `hc` for the terminals, `gh pr view` for the pull requests
  (every two minutes while the window is on show), `git` for the review, and
  the kit in `mods/projects/agent`: bash scripts and two role files that start
  and instruct each Claude Code session.

## Watch out

- A layout names the terminal of a block. To show a thread in the panel, the
  mod sends the full tree again with `layout.set`, so the app's copy of the
  layout changes with each click.
- Herdr's `agent` block is no way to show the orchestrator: it follows the
  keyboard.
- Herdr stops a render that takes too long. The review draws long diffs, so
  no slow regular expression runs on each line.
- The copy of the mod in the sidebar runs the commands and counts the waits.
  With the sidebar hidden, both stop.
- It needs the Herdr app 0.1.18 and `hc` 0.1.21 or later, Claude Code with
  `--append-system-prompt`, `--worktree` and `--permission-mode`, and a `gh`
  that is signed in. Without `gh` no pull request shows, and nothing says why.
- A thread declares at most 8 pull requests.
- Tested on macOS only.

## Done when

- `herdr-app check mods/projects` and `herdr-app check mods/review` pass.
- `herdr-app do layout.switch '{"name":"projects"}'` shows the three columns.
- The `+` starts a project: a row appears, and its orchestrator is in the
  middle.
- A terminal with the labels `project` and `role=thread` shows as a row in the
  panel, in the group of its status.
- A thread that ran `report.sh needs-you` is under Waiting on you, and the
  app's icon counts it.
- A click on a thread shows its terminal in the panel, and a click on Threads
  shows the list again.
