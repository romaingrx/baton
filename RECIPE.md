# Baton

A window for work in projects with Claude Code. The left side lists the
projects. The middle shows the orchestrator of the open project: a Claude Code
session that the person talks to. The right side lists the threads of that
project, each one a Claude Code session with one task, in groups that say whose
move it is.

![Baton](preview.png)

## What you see

Three columns, left to right, each as high as the window. A line of 1px in the
theme's `border` color divides them. The window has no title bar.

- **Sidebar, 250px wide**, in the `chrome` color.
  - A strip of 46px at the top drags the window. It leaves 76px for the window
    buttons of macOS, and has one button of 24px at the right that shows or
    hides the right column.
  - Under it, the heading "Projects" (11.5px, `dim`) with a `+` button, then one
    row for each project. A row has a mark of 14px, the name (13px), the place
    at the right ("local", or the name of the machine, 10.5px), and one line
    under the name (11px, `muted`) such as "1 to review · 1 waiting · 1
    working" or "No thread". The open project has the `selected` background.
- **Work, 3 parts of the width that is left.** One pane with the terminal of
  the orchestrator: 8px around it, corners of 10px, a border of 1px that takes
  the `accent` color with the focus. Under it, the status bar of Herdr, 28px.
- **Panel, 2 parts of that width**, at least 300px, in the `chrome` color.
  - A strip of 40px with the tabs Threads, Files and Changes (12.5px). The open
    tab has the `selected` background. Threads carries a red pill with the
    number of sessions that wait on the person.
  - Threads: one folding heading for each group that has a thread, in this
    order: Ready for review, Waiting on you, Finished, Working, Landing, Idle,
    Resolved. "Waiting on you" is in the `blocked` color. A row has the mark,
    the title of the thread, and at the right its pull requests and its age,
    such as "#41 in review · 10m".
  - A click on a thread puts its terminal in the panel, under a header of its
    own with its state, and buttons to rename it, to resolve it, to open its
    pull request and to review its branch.
  - Files and Changes are Herdr's own mods.

## How it behaves

- **Status marks,** the shapes of Herdr's own agent list, so that no state is
  told by its color alone:
  - working: a spinner of 12px in the `working` color, one turn in 900 ms;
  - blocked: a bold "!" on a square with corners of 4px, in the `blocked` color;
  - done: a full dot of 7px in the `done` color;
  - idle: a ring of 7px in the `dim` color;
  - a terminal with no agent: a small terminal icon.
- **A thread that reported `needs-you`** counts as blocked until it works
  again. The name of a row that waits is in the `foreground` color and medium
  weight.
- **Groups.** A blocked thread is under Waiting on you, a working one under
  Working. A thread that rests goes by its pull requests: Ready for review when
  one is open for review, Landing when all are approved or merged.
- **Clicks.**
  - A project: shows its orchestrator and the thread it had open.
  - `+`: a dialog asks for a name, a machine and a folder, and starts the
    orchestrator.
  - A right-click on a project: rename, close (ends its sessions) or ungroup
    (keeps them).
  - A drag of a project onto another one: moves it there in the list.
  - A thread: opens it in the panel. The Threads tab shows the list again.
  - A thread row under the pointer: shows a button that resolves it.
- **Keys.** `cmd-1` to `cmd-9` show the first nine projects (`keys.json`).
- **The app's icon** shows the number of sessions that wait. A session that
  waits posts no notice and plays no sound. Only a step that failed posts one.
- **Review.** An overlay with the files that the thread's branch changed, as a
  tree, and the diff of all of them in one scroll. A click on a line takes a
  comment. Send types the comments into the thread as one message.

## Built from

- **Layout:** `layouts/projects.json`. A row of three columns:
  `sidebar` (blocks `sidebar-top` and `projects`), `work` (block `main` with
  `{"tab": "active"}` and block `status` with the mod `workspace-status`), and
  `panel` (block `panel-tabs`, and a stack `panel-body` of `threads`, `files`
  and `changes`). The tree is flat: a mod may not send a tree that nests more
  than 16 levels.
- **Mod `projects`** (`mods/projects`), one bundle. A block or an overlay picks
  a part with `props.part`: `top`, `projects`, `tabs`, `threads`,
  `thread-head`, and the overlays `new-project`, the project's menu, the rename
  dialog and the review.
- **Shipped mods:** `files`, `changes`, `workspace-status`, and the icons of
  `workspace-chrome`.
- **`herdr` functions:** `terminals`, `agents`, `spaces`, `panes`, `machines`,
  `focused`, `layout`, `window`, `theme`, `settings`, `props`, `shared`,
  `setShared`, `setBadge`, `setAgentOrder`, `openOverlay`, `closeOverlay`,
  `notify`, `nextCommand`, `run`, `exec`, `hc`, `readTextFile`, `appHome`,
  `checking`.
- **App commands:** `layout.set`, `layout.show`, `layout.hide`,
  `layout.select`, `layout.toggle`, `pane.focus`, `space.close`.
- **Its own commands:** `projects.new`, `projects.next`, `projects.prev`,
  `projects.next-waiting`, `projects.threads`, `projects.review`,
  `projects.select-1` to `projects.select-9`.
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

- `herdr-app check mods/projects` passes.
- `herdr-app do layout.switch '{"name":"projects"}'` shows the three columns.
- The `+` starts a project: a row appears, and its orchestrator is in the
  middle.
- A terminal with the labels `project` and `role=thread` shows as a row in the
  panel, in the group of its status.
- A thread that ran `report.sh needs-you` is under Waiting on you, and the
  app's icon counts it.
- A click on a thread shows its terminal in the panel, and a click on Threads
  shows the list again.
