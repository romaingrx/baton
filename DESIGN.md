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

A project is every terminal with the same `project` label: the live ones, and
the finished ones of its threads. It has at least one live terminal. It lives
on one machine, so it can run while the person's computer is off. The labels
of a terminal and the report file of a thread hold all the state, so a new
orchestrator can take the place of an old one. The labels are the only record
of a thread's state, pull requests and conversation. The core keeps them when
the terminal ends (`hc run --keep`), until the terminal is removed (`hc rm`).

- **Start:** the `+` next to Projects asks for a name, a machine and a folder,
  and runs `mods/projects/agent/start.sh orchestrator`. The orchestrator gets
  a space of its own, and the instructions of its role (`orchestrator.md`) as
  an appended system prompt. No skill is installed for it.
  The dialog stays open until the orchestrator runs, and the person can hide
  it meanwhile. The copy in the sidebar runs the start, as it runs the step of
  a menu that closed (`src/kit/hand-over.ts`, under "Rename and end a
  project"). So a start that fails is a notice, also after the dialog was
  hidden, and a dialog that is still open shows why.
- **Threads:** a thread is one task with an end, such as a feature or a pull
  request to merge. It does its own checks and reviews with sub-agents. The
  orchestrator starts a thread only for a task that no open thread owns. Each
  one starts with `start.sh thread`, as a tab in the project's space with the
  instructions in `thread.md`. A click opens the thread in the right panel.
  Its header has its name over its state, its next step (resolve, or Resume
  for one whose session ended), and a drawer with the Files and Changes of
  that thread's folder. A click on the name renames the thread.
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
  - A send goes on when the review closes meanwhile: the review hands it to
    the copy in the sidebar, as the project menu does with its step. Once the
    thread has the message, the send removes the draft. When it fails, the
    draft stays, with the replies that are posted marked. An open review that
    shows that draft says why in its footer; else a notice says it.
  - A draft has one send at a time (`src/review/model/sends.ts`). A review
    that opens while a send of its draft is under way shows "Sending…",
    follows that send, and closes with it.
  - Where no copy stays, as in a layout without the project list, the review
    sends by itself. A send that it closes on then loses its end: a reply can
    be posted and not marked.
  - An answer names the comment on GitHub by its link and its author only.
    The text someone wrote there never goes into the thread: it would read as
    the person's own words.
- **Waits:** a session waits on the person when its agent is blocked, or when
  its thread reported `needs-you`. The mod puts the number of waits on the
  app's icon, and the project row says who waits and who works. It posts no
  notice.
- **Reports:** a thread reports with `report.sh`. The report is a file, the
  thread's terminal carries `state` and `report` labels, and a short `hc send`
  wakes the orchestrator. `threads.sh` lists every open thread with its
  report, and says whether its session runs. With `--all` it lists the
  resolved ones too.
- **Memory:** one `MEMORY.md` for each project, on the project's machine. Only
  the orchestrator writes it. `memory.sh` gives its path and moves it when the
  project gets another name.
- **Names:** Herdr's own names win. A thread shows its pane's name, then its
  tab's name, then the title its orchestrator gave it. Rename and close are
  Herdr's own commands on the thread's tab.
- **Resolve:** to resolve a thread puts it away and ends its session at once.
  The panel and the orchestrator both run `agent/resolve.sh`, which sets the
  `resolved` label, then ends the terminal with `hc kill`. A resolved thread
  costs nothing that runs:
  - No process: Claude and what it started end with the terminal.
  - No read of its pull requests: the mod asks only for those of the open
    threads, and what it knew of the others leaves its store.
  - No timer, and no read by the orchestrator: `threads.sh` skips it once
    its report is handled. Until then it is listed, since the person can
    resolve a thread before the orchestrator read its report. `resolve.sh`
    sets `handled` on a thread that reported nothing.

  What stays is data:
  - The finished terminal in the core, with its labels. The `session` label
    is the id of its conversation, and `folder` the folder it started in.
  - The conversation, which Claude Code keeps as a file on the thread's
    machine.
  - The thread's worktree and its branch.
  - One entry in the mod's store (`projects.ended`), and one row in the
    Resolved group, which is folded.

  Herdr gives a mod its live terminals only, so the mod asks the core for the
  finished ones of threads (`src/projects/host/ended-reader.ts`):
  - It reads when it loads, when a terminal of a project starts or ends
    (looked at every 5 seconds, with the waits), and after one of its own
    steps. A read is two `hc ls`, then one `hc get` for each thread it does
    not know.
  - The labels of a resolved thread are read once for each load of the mod,
    and once more after a rename of a project.
  - A thread that ended and is not resolved is read at each of those reads,
    since the orchestrator can still resolve it. No read follows a label that
    someone sets on a finished terminal: the list shows it at the next read.
  - A read that fails keeps what was known, and says so once.
  - The records are in the mod's store (`projects.ended`). One whose name a
    live terminal has is left out: its thread was resumed.
- **A thread whose tab was closed is gone,** as before. Herdr ends the
  terminal of a tab it closes and leaves it finished, with the reason
  "killed". So a finished thread that was killed and is not resolved is no
  thread, for the mod and for `threads.sh`: `resolve.sh` sets the label
  before it ends the terminal. A thread whose Claude ended by itself is
  finished with the reason "exited": it stays, with "ended" on its row.
- **A new thread cannot take the name of a thread that ended:** it would get
  its worktree and its branch. `start.sh thread` refuses, and names the
  thread to resume. The name of a thread whose tab was closed is free.
- **The id of a conversation:** `start.sh` makes it, gives it to Claude with
  `--session-id`, and puts it on the terminal as the `session` label, for
  each session. After a `/clear`, Claude runs another conversation. So
  `resolve.sh` asks Claude Code for the one that runs, in the file it keeps
  for each of its processes (`sessions/<pid>.json`), and sets the label
  again. A thread of an older kit gets its label that way. It reads that file
  only while Claude runs in the terminal: a shell can have the process
  number of a Claude that ended. A thread without an id is marked and runs
  on, since it could not be resumed, and `resolve.sh` fails with that
  reason. A thread that still starts is refused: it has no conversation yet.
- **A resolved thread that still runs** has "still running" on its row. It
  got only the label: from `resolve.sh` when it found no id, or from an
  orchestrator of an older kit, which sets the label and no more. Its first
  step is to resolve it once more, which ends its session. Its second one is
  Reopen, which takes the label away.
- **Resume:** `start.sh resume <address>` brings back a thread whose session
  ended: one that was resolved, and one whose Claude ended another way, as
  after a restart of the machine or of the core (its terminal is then a
  shell). The panel runs it for a click on such a thread, and the
  orchestrator runs it too.
  - Claude starts as at the first start, with `--resume <id>` in place of the
    first message: in the folder of the `folder` label, with `--worktree
    <name>`, on the machine of the terminal's address. Claude finds the
    worktree again. When the worktree is gone, Claude makes one of that name,
    without what was not committed.
  - The new terminal has the same name and the labels `title`, `state`,
    `report`, `pulls` and `handled`. It has no `resolved` label: the thread
    is open again. It has no `report-turn`: its turns count from zero, so
    the report is behind it. It has the kit of that day.
  - The terminal that ended is removed last, once the new one exists: until
    then it is the record of the thread. A shell that still runs there ends
    just before the new terminal starts, as for an orchestrator. It gets the
    marks of `resolve.sh` first: killed without `resolved`, it would read as
    a thread whose tab was closed. So when the new terminal does not start,
    the thread is under Resolved, and can be resumed again. When the old
    terminal cannot be removed after a good start, `start.sh` says so: it
    is a second record of the thread.
  - The start refuses, and changes nothing, when: Claude runs there or still
    starts; the terminal holds no id; the folder is gone; Claude Code has no
    conversation of that id on the machine (`preflight.sh`); no orchestrator
    of the project runs; a check of the machine refuses, such as a limit of
    threads.
  - A thread that the panel resumed has no parent terminal, so `hc` types no
    note about it into the orchestrator. Its reports reach the orchestrator
    as before.
- **A thread that ended, in the list:** it stays in the group of its state,
  with "ended" under its title when it is not resolved.
  - A click on it resumes it: Herdr shows no finished terminal, and a shell
    is no Claude to talk to. The panel then shows its new terminal, when it
    still shows the list of that project or the thread that ended. The
    keyboard stays where it is, since a start takes seconds. Only when it
    was in the terminal that ended, and is still there or nowhere, it goes to
    the new one: it must not stay in a terminal that is gone.
  - A row under the pointer has a button for each step its thread can take
    (`stepsOf`): resolve; resume, and resolve for one that is not put away
    yet; resolve and Reopen for one that is resolved and runs.
  - The row and the header show a spinner in place of their buttons while a
    step runs, whichever part started it, and a second click does nothing.
    The threads a step runs for are a set in the code of the mod, which its
    copies share and which is empty at each load. A shared key
    (`projects.stepping`) only tells the copies to draw again. A thread keeps
    its mark until the finished terminals are read again: between the end of
    its terminal and that read it is in no list.
  - `projects.resolve` takes the usual step of the open thread, the first
    of `stepsOf`: it resolves a thread that runs, and resumes one whose
    session ended. So one key puts a thread away and brings it back. It does
    nothing while the panel shows the list and no thread has the keyboard.
    It does nothing either while a step runs: the thread it was pressed for
    is on its way out, and "the open thread" would be the next one.
  - A finished thread that asked for the person is under Waiting on you. It
    is not in the number on the app's icon, and `projects.next-waiting` does
    not go to it: no terminal is there to go to. The keys for the next and
    the previous thread step over it too.
- **View:** each project remembers the thread it had open in the panel, and
  the projects keep the order the person drags them into.
- **Rename and end a project:** right-click it.
  - Rename sets the label on each terminal that the core has of the project,
    the finished ones too.
  - Close project ends every session of it, and its threads can no longer be
    resumed. It lists the project's terminals in the core, closes the
    project's own space, then ends each terminal with `hc kill` and removes
    it with `hc rm`, the finished ones too. Herdr ends the terminals of a
    space it closes a moment later and removes none, and `hc kill` waits for
    the end. So a later project of the same name starts without a thread.
    The menu says how many sessions end and how many threads are removed.
  - Ungroup removes the labels of the live terminals and keeps them running.
    The finished terminal of a thread keeps its labels.
  - Close and Ungroup ask once more in the menu and say what they do. The
    memory folder stays, and so does what Claude Code keeps of each
    conversation.
  - The menu and the rename dialog close at once, and their step goes on.
    Herdr drops what the copy of a closed overlay still waits for, so they
    hand the step to the copy in the sidebar (`src/kit/hand-over.ts`): a list
    on `globalThis`, which the mods share, holds it, and the command
    `projects.hand-over` wakes that copy. The command is in no palette and
    has no key. That copy also takes the list on a timer, twice in five
    seconds: Herdr sends a command to a copy on show only, and a timer runs
    for a hidden copy too. A step that waited more than five seconds is not
    run, and a notice says so when it is taken: the person confirmed it for
    that moment.
  - When the copy in the sidebar goes while it has a step, as with another
    layout, the step ends with a failure, and a notice says to check what it
    did. The rules of who has a step, and how it ends, are in
    `src/kit/handed.ts`.
  - A step that fails is a notice with why, in the words of `hc` when `hc`
    failed.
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
  the panel then names no key for those commands, and Files and Changes stay
  with the panel's thread.
- The keyboard moves between panes by side (`src/projects/model/pane-moves.ts`,
  `host/pane-moves.ts`). Herdr's `pane.go` moves between the panes of the
  middle and does not reach the right panel, so the commands run it and add
  the panel as the pane to the right of them all: its thread, or its thread
  list.
  - Herdr tells a mod nothing of where a pane is, and its move says `ok` also
    when no pane is on that side. So the command reads the pane with the
    keyboard before the move and a moment after it (`SETTLE`): the app
    applies a command after the mod's step ends. A move to the right that
    changed nothing goes on to the panel's thread or list.
  - The same moves are on Vim's four letters, with the two keys held that
    Herdr's own moves on the arrows hold: one rule for a move, and the hand
    that holds those two keys for an arrow holds them for a letter. tmux with
    vim-tmux-navigator has the letters on Control. That was the first choice
    here and was given up: it takes four keys from every shell and agent of
    the layout, and on a keyboard with Control under the hand of the letters
    it is a hard chord. A person who wants it binds the four commands to
    those keys in keys.json.
  - tmux's rule stays: a program that has panes of its own (Neovim, Vim, fzf,
    by Herdr's table of programs) gets its own key for that side, Control
    with the letter, pressed into its terminal with `hc keys`.
  - Not done: Neovim does not hand a move at its own edge back to Herdr, as
    it does to tmux. That would be a few lines in a person's Neovim
    configuration that run `herdr-app do projects.left`.
- A command that got another name keeps its earlier one (`EARLIER` in
  `src/projects/model/commands.ts`): a person's keys.json may bind it, and
  the installer never changes a key that is bound.

Where a key applies is the difference between the two mods.

- **`projects`:** a terminal has the keyboard nearly all the time, and takes
  every key that keys.json does not bind. So each key is in the section
  `layout:projects` of keys.json and has Command in it (or is a function
  key), and Herdr sends `projects.<command>` to the sidebar's copy. A test
  refuses a key that would write in a terminal.
  - The thread list is the one part of the layout that takes the keyboard
    (`parts/thread-panel.ts`): a block of a layout can hold it with a focus
    handle. Its commands have the scope `list` and plain keys, which the list
    reads itself as the review does. They are in the one list of commands, so
    in the sheet of keys and the guide, and not in keys.json or the palette
    (`BOUND_COMMANDS` is the part that Herdr binds).
  - Where the keyboard is in the list is pure (`model/list-cursor.ts`): a
    stop is a thread's row or the heading of a folded group.
  - The sidebar's copy runs the commands of the layout and the list is
    another copy. They share `host/list-keyboard.ts` through the module:
    the list says there whether it has the keyboard, and takes it when the
    sidebar's copy sends the command `projects.list-take`. A call would not
    do: a change of what has the keyboard draws nothing, and a command
    reaches the list's own loop, which draws it again. Every copy of a mod
    gets each command.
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
- `launch.sh` starts `awake.sh` beside Claude. On a Mac, it holds one
  `caffeinate -i` while the status of the session is `working`, and none
  while the session rests.
  - Claude Code (2.1.327) replaces its own `caffeinate` every four minutes.
    For about a second, nothing keeps the Mac awake. A Mac on battery can
    start its sleep in that second. Each session on it then stops with "Your
    computer went to sleep mid-response".
  - `awake.sh` reads the status from `hc events`. `hc` writes a heartbeat
    every 15 seconds: `awake.sh` starts no program for it.
  - It ends with the terminal, or at the next line of `hc` after Claude
    ended.
  - `hc events` ends when the core of `hc` restarts, for example after an
    update. The sessions continue. `awake.sh` then holds nothing, and starts
    `hc events` again after 15 seconds.
  - A closed lid sends the Mac to sleep all the same.
- `resolve.sh` resolves a thread, and `start.sh resume` brings one back
  ("Resolve" and "Resume" above). Both take the terminal's address, and work
  from the person's computer on a thread of another machine. `launch.sh`
  gives a session that is resumed no first message: it sees `--resume` in the
  session's arguments, so an older `start.sh` runs it as before.
- `tell.sh` writes a message to a session, for the orchestrator, for a
  thread's report and for the mod. It refuses a terminal where no Claude runs:
  after a restart of the machine a kept terminal is a shell, and a message
  typed there would run as commands.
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
  - `hc` does not see each dialog of Claude Code (2.1.327: "Teach auto mode
    about your environment?", `/help`, `/model`). It types there, the dialog
    takes the keys, and the message is lost.
  - `hc send` says if the session started on the message (`started`). If it
    did not, `tell.sh` fails with the last lines of the session's screen.
  - `tell.sh` cannot take the keys back: the Enter of the message can answer
    the dialog. It also cannot tell for a session that works already.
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

## What can break with a new Claude Code

The kit uses two things of Claude Code that its help does not give. They are
what Claude Code 2.1.327 does.

- **Where a conversation is kept.** `preflight.sh` looks for the file
  `projects/<folder>/<id>.jsonl` under `~/.claude`, or under
  `CLAUDE_CONFIG_DIR`, before a thread is resumed. When Claude Code keeps it
  elsewhere, each resume is refused with "Claude Code has no conversation".
- **The record of a process.** `resolve.sh` reads `sessions/<pid>.json` in
  the same folder for the id of the conversation that runs. Without that
  file, the id of the start stays, which is another conversation after a
  `/clear`. `resolve.sh` reads the file with `hc exec`, not in the person's
  login shell: a `CLAUDE_CONFIG_DIR` that only the login shell sets is not
  seen there.

`--session-id`, `--resume <id>` and `--worktree <name>` are in the help. That
`--resume` with `--worktree` goes back into the worktree of that name, and
that the id stays the same after a resume, is what 2.1.327 does.

## What can break with a new Herdr

The mod uses these behaviors of Herdr that its documentation does not give.
They are the result of experiments with Herdr 0.1.18. The three about a
terminal that ended were measured with `hc` 0.1.22 alone, though the kit
takes 0.1.21: a machine with 0.1.21 was seen to keep a finished terminal, and
no more of them was tried there.

- **`layout.set` with a full tree.** A layout names the terminal of a block. To
  show a thread in the panel, the mod sends the full tree again with
  `layout.set`.
- **16 levels in an argument.** Herdr refuses an argument of an app command that
  nests more than 16 levels when a mod sends it. Thus the layout tree stays
  flat, and a test checks its depth.
- **A slow render stops.** Herdr stops a render that takes too long. The review
  draws long diffs, so its code does not use slow regular expressions on each
  line.
- **A kept terminal stays after its end.** After `hc kill`, and after its
  program ended, a terminal started with `--keep` is finished and keeps its
  labels. `hc ls --all` lists it, `hc label` still sets a label on it, and a
  new terminal can take its name. After a stop of the core, or when its
  program dies of a signal, it is live and holds a shell. Herdr leaves the
  terminal of a tab or a space that it closes as a finished one, with the
  reason "killed", as `hc kill` does.
- **A mod gets the live terminals only.** `terminals()` leaves the finished
  ones out, and a layout block shows none: the block stays empty.
- **A closed overlay drops its work.** After `closeOverlay`, the copy of the
  mod in that overlay gets no answer from `hc` or from a program that it
  waits for: the call that was sent runs, and nothing after it, with no
  error. Work that another copy starts on a command of the mod runs to its
  end. So an overlay that closes before its step ends hands the step over.
  A promise of the script that another copy settles still wakes a task of
  the closed copy, and that task ends at its first use of `cx`.
- **The mods share one `globalThis`.** Each mod has its own bundle, and a
  value that one of them sets on `globalThis` is there for the others. Work
  that the copy of one mod runs for the overlay of another runs to its end.
  So the review hands its send to the copy of the project list. With a
  `globalThis` for each mod, the review finds no copy that stays, and sends
  in its own copy.
- **The folder of a terminal follows its program.** What `hc get` gives as
  `cwd` is the folder of the start while Claude runs, and the worktree once a
  shell took its place. So the kit keeps the folder of the start in a label.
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
    (`host.ts`), and the hand-over of work to a copy that stays
    (`hand-over.ts`, with its rules in `handed.ts`). It knows no review and
    no project.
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
