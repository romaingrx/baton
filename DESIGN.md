# How it works

`docs/guide.md` says what the layout does and how to install it. This file says
how it is built, for someone who changes it.

## Layout

The `projects` layout has the project list on the left, a project's orchestrator
in the middle, and a panel with Threads, Files and Changes on the right. The
`projects` mod draws the list, the panel's tabs, its Threads tab and the
dialogs. A block or an overlay picks one of them with `props.part`.

The layout's tree is `mods/projects/layout.json`. The file the app shows,
`~/.config/herdr-app/layouts/projects.json`, is a copy that the app owns: a
click on a thread opens its terminal in the panel, and a layout names the
terminal of a block, so the mod changes that copy each time. The mod makes the
copy again when the tree changes. `install.sh` makes it once, from
`layouts/projects.json`, and a test checks that this file is the tree.

Herdr's `agent` block would need no such copy, but it follows the keyboard: it
shows the orchestrator as soon as the person types there.

## Projects

A project is every live terminal with the same `project` label. It lives on
one machine, so it can run while the person's computer is off. The labels of
a terminal and the report file of a thread hold all the state, so a new
orchestrator can take the place of an old one. The labels are the only record
of a thread's state and pull requests: when the terminal ends, they are gone.

- **Start:** the `+` next to Projects asks for a name, a machine and a folder,
  and runs `mods/projects/agent/start.sh orchestrator`. The orchestrator gets
  a space of its own, and the instructions of its role (`orchestrator.md`) as
  an appended system prompt. No skill is installed for it.
- **Threads:** a thread is one task with an end, such as a feature or a pull
  request to merge. It does its own checks and reviews with sub-agents. The
  orchestrator starts a thread only for a task that no open thread owns. Each
  one starts with `start.sh thread`, as a tab in the project's space with the
  instructions in `thread.md`. A click opens the thread in the right panel.
  Its header has its name over its state, resolve, and a drawer with the Files
  and Changes of that thread's folder. A click on the name renames the thread.
- **Pull requests:** a thread owns a list of pull requests, also a stack. It
  declares them with `report.sh --pr <url>`, which keeps their URLs in the
  `pulls` label of its terminal. A thread that declared none gets the pull
  request of the branch in its folder. Sessions that share a folder then get
  none, since the branch there belongs to none of them. Every two minutes,
  while the window is on show, the mod reads each one with `gh pr view` on
  the thread's machine. The row shows the stack from the lowest one up, such
  as `#1 merged, #2 #3 in review`. One pull request says where the stack
  stands: the lowest of those that most call for the person. So a thread that
  rests is under Ready for review when any of its pull requests is ready, and
  under Landing only when all are approved or merged. The thread's header
  opens that one in the browser. A thread lands its own stack, on the
  person's word in its terminal (`agent/thread.md`).
- **Review:** the thread's header opens a review of its branch.
  - It shows the files the branch changed against its base, as a tree of
    folders under a filter, and the diff of all of them in one scroll. Each
    file is under a head of its own, and one row stands for each stretch of
    lines that did not change.
  - A click on a file in the tree goes to it, and the tree marks the file the
    diff is scrolled to.
  - The base is the one of the thread's pull request, else the repository's
    main branch. The diff is of the thread's folder, so it has what is not
    committed yet.
  - A thread with a stack gets a strip with one tab for each open pull request
    (its number, its title and where it stands). The review is of one layer,
    with its own draft, and a layer that is not checked out is read from its
    branch. A pull request of another repository than the folder's is read
    from GitHub with `gh pr diff`: only what it committed shows. A layer
    picked again shows what was last read of it at once, and is read again
    behind it.
  - The review gets all it reads when it opens (`src/review/request.ts`): the
    folder and its machine, the branch, the pull requests and the terminal
    that gets the comments. It reads nothing of the thread list. A pull
    request that the thread declares later shows in the next review.
  - A click on a line takes a comment. A Shift-click on a second line puts the
    comment on all the lines from the first one to it. The comments are a draft
    that stays until it is sent. Send types them into the thread as one
    message, each with its file, its line and the line's text.
  - The open discussions of the thread's pull request on GitHub show under
    their lines, read with `gh`. A comment on such a line tells the thread
    which comment on GitHub it answers, and one button asks the thread to
    address it. The person keeps an answer with "Reply on GitHub" or "To the
    thread only".
  - Send first posts each reply in its discussion with `gh`, in the name `gh`
    is signed in as on the thread's machine, then types the review into the
    thread. When a reply fails, the footer says why, nothing goes to the
    thread, and the next Send posts only what is not posted yet. Nothing else
    of a review goes to GitHub.
  - An answer names the comment on GitHub by its link and its author only.
    The text someone wrote there never goes into the thread: it would read as
    the person's own words.
- **Waits:** a session waits on the person when its agent is blocked, or when
  its thread reported `needs-you`. The mod puts the number of waits on the
  app's icon, and the project row says who waits and who works. It posts no
  notice.
- **Reports:** a thread reports with `report.sh`. The report is a file, the
  thread's terminal carries `state` and `report` labels, and a short `hc send`
  wakes the orchestrator. `threads.sh` lists every thread with its report.
- **Memory:** one `MEMORY.md` for each project, on the project's machine. Only
  the orchestrator writes it. `memory.sh` gives its path and moves it when the
  project gets another name.
- **Names:** Herdr's own names win. A thread shows its pane's name, then its
  tab's name, then the title its orchestrator gave it. Rename and close are
  Herdr's own commands on the thread's tab.
- **Resolved:** the `resolved` label on the thread's terminal, set from the
  panel or by the orchestrator. A new report from the thread clears it.
- **View:** each project remembers the thread it had open in the panel, and
  the projects keep the order the person drags them into.
- **Rename and end a project:** right-click it. Close project ends every
  session of it: it closes the project's own space and ends its sessions
  elsewhere with `hc kill`. Ungroup removes the labels and keeps the sessions
  running. Each asks once more in the menu and says what it does. The memory
  folder stays.
- **Commands:** the copy of the mod in the sidebar runs the `projects.*`
  commands, and watches the waits, so they need the sidebar on show.

## Commands and keys

Each mod names its commands once: `src/projects/model/commands.ts` and
`src/review/model/commands.ts`. A command has a name, what it does in words,
more words for the palette, its keys in Herdr's spelling (`cmd-shift-r`), and
its scope: the state of the mod in which it applies, such as "a comment is
open". No key and no title is written in a second place:

- `bun run generate` (`scripts/generate.ts`) writes the palette of
  `mods/projects/mod.json`, the shipped `keys.json` and the two tables of
  `docs/guide.md`, between their marks. A test fails while one of these files
  is not what the script writes.
- A handler for each command is a field of a record whose keys are the
  command names: a command without a handler does not compile.
- A tooltip in the layout names the key that `keys()` gives for its command:
  the person's `keys.json` as it is now, not the shipped default.
- A sheet of keys (`src/ui/key-list.ts`) shows the commands of a mod in one
  group for each scope, and lights the groups that apply now. Both mods draw
  it from `keyGroups` of `src/kit/commands.ts`.
  - In the layout it is a part of `projects`, opened as a window by
    `projects.keys`: a window stays, takes no keyboard and can be dragged, so
    a person reads a key and presses it. It shows the keys of `keys()`. The
    copy of the mod in the sidebar opens it and the sheet is another copy:
    they share the overlay's name through the module (`host/overlays.ts`).
  - In the review it is a column beside the diff, shown by `review.keys`. A
    window of Herdr is under a dialog, so the review draws its own.

The keys follow what a person knows from other apps, where one has a key for
the same thing.

- In the layout: Files and the right panel as in VS Code, the sheet of keys
  as in Slack, and Herdr's own keys to rename and for a tab, an agent and a
  space, for a project and a thread.
- In the review: the keys of GitHub and Gerrit to move, to take lines, to
  comment and to step through the files. `keep` and `send` have one key,
  which sends the form the person is in, as on GitHub: the comment in the
  comment box, the review in the note on the branch. Each has its scope, and
  on the diff the key is no command: a second press after a comment is kept
  must not send the review. A test refuses two commands with one key in one
  state of the mod.
- "The open thread", for the commands of the layout that act on a thread, is
  the thread with the keyboard, else the one the panel shows (`openThreadOf`).
  They differ where a thread has a pane of its own. The thread's header over
  the panel then names no key for those commands, and `projects.thread`,
  Files and Changes stay with the panel's thread.
- Not followed: the usual key to move between panes is Herdr's `pane.go`,
  which does not reach the panel's thread. It keeps its keys for a split in
  the middle, and the two keyboard commands have keys of their own.

Where a key applies is the difference between the two mods.

- **`projects`:** a terminal has the keyboard nearly all the time, and takes
  every key that keys.json does not bind. So each key is in the section
  `layout:projects` of keys.json and has Command in it (or is a function
  key), and Herdr sends `projects.<command>` to the sidebar's copy. A test
  refuses a key that would write in a terminal.
- **`review`:** the dialog has the keyboard, so it reads the keys itself with
  `on_key_down`, and plain keys such as `J` are free. A key runs the command
  that has it among the scopes that apply now (`scopesAt`). A key that writes
  runs no command while a text field of the review has the keyboard; a key
  with Command, Control or Option does, and so does Escape. The dialog knows
  which field has the keyboard from where it moved it itself, and from the
  field's own `focus` and `blur` for a click. Herdr's sections of
  keys.json have no word on what `mod:<name>` covers, so the review's keys are
  not shipped there. The review also runs `review.<command>` from
  `nextCommand`: a person can bind one in keys.json, and
  `herdr-app do review.next-line` drives a review without a key press.
- `install.sh` adds the shipped keys to the person's keys.json with `jq`,
  and only adds: a key that the file binds in that section stays, and a
  command that the file binds anywhere gets no second key. Herdr brings its
  own new default keys only to a keys.json that nobody changed, so a file
  that got Baton's keys is the person's from then on.
- The key of a command is tried by a person, not by a test: `herdr-app do`
  sends a command, and nothing sends a key press.

The design of the registry follows the shortcuts of
[ui-sdk](https://ui-sdk.dev/docs/react/hooks/shortcuts): one entry with a
description and a scope for each shortcut, a list of those that can run now
for a help view, a formatter for a key, and plain keys that stay with a text
field. Its components need a browser's DOM, so no code of it is in the bundle.

## The agent kit

`mods/projects/agent` is the kit: the scripts and the role files of a session.

- `start.sh` runs where the person or the orchestrator is. It puts the kit in
  `~/.local/share/baton` on the machine of the session with `put.sh`, runs
  `preflight.sh` there, and starts a terminal that runs `launch.sh` there. Both
  run in the person's login shell on that machine.
- `put.sh` alone holds the folder of the kit, and prints it. Started from the
  copy itself, as for a thread, it copies nothing. For a copy:
  - It packs the kit first. When a file cannot be read, it sends nothing.
  - The machine takes the files into a folder of their own. When not all of
    them arrived, its kit stays as it was.
  - One copy at a time changes the kit there. The lock is a file with the
    number of the copy's process, and the shell itself makes it in one step:
    the `mkdir` of the Rust coreutils 0.2 to 0.8 lets two callers at once
    both make one folder. A copy takes the place of a lock whose process is
    gone, or that one process holds for ten seconds. It removes a lock only
    while it holds the claim, a second file of the same kind: two copies that
    saw the same holder would else each remove a lock, the second one that of
    a third copy. A copy that waits has no limit of its own: `hc exec` ends
    it after its 60 seconds.
  - A kit there with a higher version stays: an older mod on another computer
    does not take scripts away from the sessions of the newer one.
  - Each file then takes its place in one step: a session that starts
    meanwhile never finds a file half written.
  - A file that the kit no longer has is removed last. A folder is never
    removed.
- The kit has a version, the number in `agent/version`. A session keeps the
  role file it started with, but runs the scripts that the folder holds now.
  - `start.sh` puts the version of the kit on the session's machine on the
    session's terminal, as the `kit` label.
  - The mod writes "old kit" or "newer kit" where the label is not its own
    `KIT_VERSION` (`src/projects/model/agent-kit.ts`): on the row of a
    thread, and beside the machine of a project for its orchestrator. A
    terminal that a person put in a project has no role, and gets no mark. A
    test keeps the two numbers equal.
  - An orchestrator starts its threads from the copy of the kit on its
    machine. So the mod puts its own kit on each machine that has a session
    with an old kit, once for each load of the mod: the next thread there
    gets the new kit.
  - A session with an old kit works on. A thread keeps its role file until it
    ends. An orchestrator gets the new one when it is started again: end its
    Claude, then start the project of the same name from the mod.
  - Raise both numbers when a session of an older kit would get a label, a
    script or a rule wrong.
- For a rename the mod runs `move-memory.sh`, which puts the kit on the
  machine, then runs `memory.sh` there. A machine can hold an older kit, or
  none.
- `settings.sh` reads each file of the person's `~/.config/baton/config.d` on
  that machine (`docs/guide.md` has the lists). `preflight.sh` and `launch.sh`
  read it. `start.sh` does not: the settings belong to the machine of the
  session.
- The settings are drop-in files so that each concern of a machine owns one: a
  new concern is a new file, and no file is edited for it. For the same reason
  `prestart` and `claude_args` are lists that a file adds to.
- A settings file that ends the script, that bash cannot read or that the
  person may not read stops the script with the file's name. What a file
  prints goes to stderr, and `start.sh` passes it on when the checks pass all
  the same.
- `launch.sh` gives Claude the role file, then each file of the person's
  `~/.config/baton/<role>.d`. It replaces `<kit>` in all of them with the real
  path of the kit, so no role file holds that path.
- `launch.sh` starts `awake.sh` beside Claude. On a Mac it holds one
  `caffeinate -i` for as long as the session has the status `working`, and
  none while it rests. It reads the status from the lines of `hc events`.
  `hc` writes one every 15 seconds when nothing changes: `awake.sh` starts no
  program for it.
  - Claude Code (2.1.327) keeps the Mac awake itself, with a `caffeinate`
    that it replaces every four minutes. For the second between two of them
    nothing holds the Mac. A Mac on battery that the person left for longer
    than its sleep time starts its sleep in that second, and each session on
    it stops with "Your computer went to sleep mid-response".
  - It ends with the terminal, and at the first line of `hc` after the end
    of Claude.
  - `hc events` ends when the core of `hc` starts again, as after an update,
    and the sessions run on. `awake.sh` then holds nothing, and asks `hc`
    again after 15 seconds.
  - A closed lid sends the Mac to sleep all the same.
- `tell.sh` writes a message to a session, for the orchestrator, for a
  thread's report and for the mod. It refuses a terminal where no Claude runs:
  a kept terminal is a shell after its Claude ended, and a message typed there
  would run as commands.
  - `hc` holds a message for up to a minute while the person types in that
    terminal, and Claude can end in that time.
  - For a session that is idle or at work, `tell.sh` sends with the status it
    saw (`hc send --if`): `hc` then types only while the terminal still has
    that status, and a shell has none.
  - `hc` takes no other status as a condition (0.1.22: `--if` knows `idle` and
    `working`). A session that finished its turn has the status `done`, and it
    is the session a message most often goes to. For it, and for one that
    stopped on an error, the look before the send is the only guard: that
    minute stays open. A condition `done` in `hc` would close it.
  - `hc` refuses to type into a dialog that it sees, but it does not see each
    dialog of Claude Code (2.1.327: "Teach auto mode about your environment?",
    `/help`, `/model`). Such a dialog takes the keys, and the message is lost.
    `hc send` waits a few seconds and says if the session started on the
    message (`started`). When it did not, `tell.sh` fails with the last lines
    of the session's screen. It cannot take the keys back: the Enter of the
    message can have answered the dialog.
  - A session at work has started already: for it, `tell.sh` cannot say that
    a dialog took a message.
- Three guards keep a session from an approval that is not the person's.
  - `hc` puts a message from another terminal inside `<hc from="…">` tags,
    and `thread.md` names them. A person who set `notes = false` in the
    settings of `hc` has no tags: a thread then cannot tell the two apart.
  - An unattended session starts only where the machine's settings allow it
    (`allow_auto`). `preflight.sh` refuses it, and `launch.sh` too, for a
    start that did not go through `start.sh`. The refusal does not say how to
    allow it, and `orchestrator.md` forbids a write to the settings.
  - A check of the machine gets the session's role and project, so that a
    rule such as a limit of threads is a check, not a sentence a session can
    read past.

## What can break with a new Herdr

The mod uses three behaviors of Herdr that its documentation does not give.
They are the result of experiments with Herdr 0.1.18.

- **`layout.set` with a full tree.** A layout names the terminal of a block. To
  show a thread in the panel, the mod sends the full tree again with
  `layout.set`.
- **16 levels in an argument.** Herdr refuses an argument of an app command that
  nests more than 16 levels when a mod sends it. Thus the layout tree stays
  flat, and a test checks its depth.
- **A slow render stops.** Herdr stops a render that takes too long. The review
  draws long diffs, so its code does not use slow regular expressions on each
  line.
- **Colors of code: a few rules per language, not a parser.** The review
  colors a line when it is drawn, with the rules of `src/review/model/syntax.ts`.
  Lezer (`@lezer/javascript` with `@lezer/highlight`) was measured in the
  app's engine with `herdr-app check`, on the same TypeScript lines:
  - 400 lines: own rules 9 to 12 ms, Lezer 211 to 225 ms (3 runs each).
  - 600 lines: Lezer 279 ms. 1,000 lines and more: the app stopped Lezer.
  - Own rules: 1,000 lines 34 ms, 2,000 lines 74 ms, 5,000 lines 145 ms.
  - Size: Lezer for JavaScript and TypeScript adds 131 KB minified, with
    Python and Rust 239 KB. The whole bundle was 131 KB then.
  A parser needs all lines of a file before the first one shows, and a diff
  shows only parts of a file. So a parser comes in only with a way to run it
  in steps, and with these numbers measured again.

## Develop

The source is TypeScript in `src`. Herdr loads only the bundle of each mod,
`mods/<name>/main.js`, which is in the repository so that an install needs no
build. The entry of a mod is `src/mods/<name>.ts`, and `bun run bundle` builds
its bundle from it.

```sh
bun install
bun run build     # type check, lint, format check, generate, tests, bundle
bun run reload    # install.sh --reload: make Herdr load the mods again
```

- The type check reads `herdr.d.ts` and `gpui-kit.d.ts` from
  `~/.config/herdr-app`, where the app writes them. It needs the Herdr app on
  the machine. The other steps do not. It checks the tests too, with the
  types of Bun (`tsconfig.test.json`). The type files stay out of the
  repository: the app writes them for its own version, and asks that a
  copy not be committed.
- `bun run build` changes no file outside the clone. It is safe in a second
  clone or a worktree.
- Work in a second clone or a worktree, not in the clone that the app runs: a
  new project copies the kit of that clone to a machine with live sessions.
  To try the work in the app, run `./install.sh --relink --reload` there. Run
  the same in the first clone to go back.
- `main` takes a change only through a pull request whose checks pass. A
  release is a tag `v<number>` on a commit of `main`, with digits and dots
  only. `update.sh` gives a person the one with the highest number, and takes
  no other tag for a release:
  ```sh
  git fetch origin
  git tag v0.2.0 origin/main
  git push origin v0.2.0
  ```
- Commit each `mods/<name>/main.js` with the source that built it. A check on
  each pull request builds them again and compares. Git shows no diff of
  them and does not merge them: after a conflict, run `bun run bundle`.

## Code

- The mods share one source tree. `install.sh` links each folder of `mods` and
  copies each file of `layouts`. So a second mod is a new entry and a new
  folder.
- Keep the code in small modules: data logic with no Herdr import and with
  tests, view functions that take a props object, and one `View` class that
  connects them.
- The source has these folders. The linter (`.oxlintrc.json`) refuses an
  import across a line that this list draws.
  - `src/kit`: results, parsers, text, the calls to the machine and the app
    (`host.ts`). It knows no review and no project.
  - `src/ui`: the theme, buttons, the frame of a dialog and the `Part`
    interface. It knows no review and no project.
  - `src/review`: the review of a pull request, the `review` mod.
    `request.ts` is what another mod gives to open one, `open.ts` opens it,
    and `dialog.ts` is the dialog. `model` holds its data logic, `host` its
    reads and writes, `view` its drawing. It imports nothing from
    `src/projects`.
  - `src/projects`: the project list and the thread panel. `model` holds the
    data logic, `host` what reads and changes the app, `view` the rows of the
    lists and `parts` one file for each part. From `src/review` it imports
    `request.ts` and `open.ts` only.
  - `src/mods`: the entry of each mod: `projects.ts` and `review.ts`.
  - A `model` folder imports no `herdr` code (its types only), no `gpui`, and
    no `host`, `view`, `parts` or `ui` module.
- The tests are in `test`, outside `src`. Its folders are the ones of `src`:
  the test of `src/review/model/draft.ts` is `test/review/model/draft.test.ts`.
  `test/fixtures` holds what tests share, and `test/scripts` the tests of the
  kit's scripts, of `install.sh` and of `update.sh`.
  A test imports the code it tests as `@baton/<path>`, for `src/<path>`: the
  alias is in `tsconfig.json`, and Bun reads it there.- A step that can fail for a reason that is not a bug (a program is not
  installed, a machine is away, GitHub refuses) returns a `Result`
  (`src/kit/result.ts`), and the caller decides once what the person sees.
- `src/kit/host.ts` is the boundary: it runs programs, `hc` and the app
  commands that Herdr can refuse, and each of its functions returns a `Result`.
  `result.ts` alone catches. Only a bug or a broken setup throws.
- `src/projects/host/store.ts` owns the shared keys of `projects`, and
  `src/review/host/store.ts` those of `review`: each key is read with its
  parser and written in that module only. The drafts of reviews moved from
  `projects.reviews` to `review.drafts`: they are read from the old key until
  the first save, which empties it.
- Work that nothing waits for (a `cx.spawn` task, a notice after a click) runs
  its step through `settle` or `settleSync`. A bug there has nobody above to
  show it, so it becomes a failure, and no "Reading…" or "Sending…" stays for
  good.
- The linter refuses a function with a cyclomatic complexity of more than 10:
  split it by what it does.
- The scripts of the kit run with the bash 3.2 that macOS ships. Their tests
  are in `test/scripts/kit.test.ts`: they run each script in a temporary home with
  stand-ins for `claude`, `gh` and `hc`.
- `preflight.sh` and `install.sh` read a version as the first number in what
  `--version` prints. When there is none, they stop and say that they cannot
  read it: an output in another form must not look like an old version.
- The functions of `preflight.sh` have names that start with `baton_`. A
  settings file shares its names with the script that reads it.
