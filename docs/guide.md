# Guide

How to install Baton, use it and change how a session starts. `DESIGN.md` says
how it is built.

Baton is a layout and a mod for the Herdr app. A project is one goal or one
repository. Each project has an orchestrator: a Claude Code session that you
talk to. The orchestrator gives each task to a thread: a second Claude Code
session with its own git worktree. Inside Herdr, the layout and the mod have
the name `projects`.

## What you see

- **Left:** the list of projects. Each row says who waits for you and who works.
- **Middle:** the orchestrator of the open project, under a header with the
  project's name.
- **Right:** a panel with Threads, Files and Changes. A click on a thread opens
  its terminal in the panel.
- **Thread list:** the threads in groups, such as Ready for review, Waiting on
  you and Landing. A row shows the pull requests of the thread and their state.
  "old kit" on a row says that the session started before the last update of
  Baton: it works on with the instructions it started with. "newer kit" says
  that this clone is older than the one that started the session. "ended" on
  a row says that the thread's session ended and that the thread is not
  resolved, as after a restart of the machine.
- **Review:** the files that a thread changed, as a tree, and the diff of all of
  them in one scroll. A click on a line takes a comment. Send types the comments
  into the thread as one message.
- **App icon:** the number of sessions that wait for you. A session that waits
  posts no notice and plays no sound. A step that fails posts a notice.

## What it needs

| Program | Used for |
|---|---|
| Herdr app, 0.1.18 or later | The window. `install.sh` refuses an older one, when `herdr-app` is on the `PATH`. |
| `hc`, 0.1.21 or later | It comes with Herdr. The sessions and the mod talk through it. |
| [Claude Code](https://claude.com/claude-code) (`claude`) | Each orchestrator and each thread is a Claude Code session. It must have the flags `--append-system-prompt`, `--worktree`, `--permission-mode`, `--session-id` and `--resume`. Baton is tested with 2.1.327. |
| `gh`, signed in | A thread opens its pull requests with it. The mod reads their state and the discussions of a review with it. |
| `git`, `jq`, `bash`, `tar` | The scripts in `mods/projects/agent`. `install.sh` adds the keys with `jq`. |

Before a session starts, the kit looks at the machine of the session, in your
login shell there. The start stops, and says why, when one of these is not so:

- `claude`, `gh` and `hc` are programs on the `PATH`.
- Claude Code has the five flags, and the permission mode `auto` for an
  unattended session.
- `hc` is 0.1.21 or later.

The kit does not look at more than that:

- It does not know if `gh` is signed in. Without it, the mod shows no pull
  request and says nothing. The example under Configure has a check for it.
- The mod runs `gh` through Herdr, not through your login shell. On another
  machine, `gh` must also be on the `PATH` that Herdr has there.
- It does not look at the `hc` of your own computer when a project runs on
  another machine.

The mod is tested on macOS. The scripts run with the bash 3.2 that macOS ships.

On a Mac, a session keeps the Mac awake while it works. A closed lid sends the
Mac to sleep all the same. The turn of each session on it then stops.

No remote machine is necessary. All the sessions of a project talk through
Herdr's own `hc`: labels on a terminal, and `hc send`. A project can also run on
another machine that your Herdr knows (`hc machine ls`). Then the sessions keep
running while your computer is off.

## Install

1. Clone this repository to a folder that stays.
   ```sh
   git clone https://github.com/romaingrx/baton.git
   cd baton
   ```
2. Move the clone to the newest release, and install it.
   ```sh
   ./update.sh
   ```
   A release is a tag such as `v0.1.0`. The branch `main` can hold work that no
   release has yet. `update.sh` checks out the release with the highest number
   that the repository has, then runs `install.sh`. That script links
   `mods/projects` and `mods/review` into `~/.config/herdr-app/mods` and copies
   `layouts/projects.json` into `~/.config/herdr-app/layouts` when no such file
   is there. It adds the keys of `keys.json` to `~/.config/herdr-app/keys.json`
   (see Keys). It changes no other file. While Baton has no release,
   `update.sh` installs what the clone holds.
3. Show the layout.
   ```sh
   herdr-app do layout.switch '{"name":"projects"}'
   ```

Without the script, copy `mods/projects` and `mods/review` into
`~/.config/herdr-app/mods`, and `layouts/projects.json` to
`~/.config/herdr-app/layouts/projects.json`. Then add the section of
`keys.json` to `~/.config/herdr-app/keys.json`.

A second run of `install.sh` changes nothing that is in place.

**Update:** run `./update.sh` again. It gets the newest release and makes Herdr
load it. Herdr sees a change behind a linked folder only when the link
changes: `install.sh --reload` touches the link, and `update.sh` runs it.

- It refuses a clone with a change to a file of Baton, or with a commit that
  is on no branch. A file that git does not track is in no one's way.
- If the install of the release fails, the clone goes back to where it was.
- After an update the clone is on a tag and on no branch: do not `git pull`
  there.

**Move the clone:** run `./install.sh --relink` in its new folder. Without
`--relink`, a link that leads to another folder stops the install. The script
never replaces a mod that is a folder and no link.

**Remove:** switch to another layout. Then remove
`~/.config/herdr-app/mods/projects`, `~/.config/herdr-app/mods/review` and
`~/.config/herdr-app/layouts/projects.json`, and the section `layout:projects`
of `~/.config/herdr-app/keys.json`. These stay on each machine that ran a
session, until you remove them:

- `~/.local/share/baton`: the copy of the kit.
- `~/.config/baton`: your settings, if you wrote some.
- `~/.claude/briefs`: the first message of each session.
- `~/.claude/projects-memory`: the memory of each project.
- In Herdr's core, the finished terminal of each thread that was resolved,
  whose session ended, or whose tab you closed, until its project is closed:
  `hc ls --all` lists them, and `hc rm` removes one.
- The worktree of each thread, in `.claude/worktrees` of its repository.

## Use

1. Click `+` next to Projects. Give a name, a machine and a folder.
2. Tell the orchestrator what you want. It starts one thread for each task.
3. Open a thread from the thread list to read it, or to write to it.
4. When a thread reports a pull request, open its review from the thread's
   header.
5. To merge, tell the thread in its own terminal. Only a thread merges its pull
   requests, and only on your word.
6. When nothing is left to do in a thread, resolve it: the button on its row,
   or in its header. The orchestrator resolves a thread too.

**A resolved thread** is under Resolved in the thread list. Its session is
ended: it uses no memory and no processor, and Baton reads nothing for it.
What stays is its conversation, its folder, its pull requests and its row.

**To resume a thread,** click it in the thread list, or ask the orchestrator.
The thread goes on with its conversation, in its folder, in a new terminal,
and is open again. A thread whose session ended another way has "ended" on
its row, and is resumed the same way: after a restart of the machine, each
thread is one of those. A thread that the panel still shows then has a Resume
button in its header, over the shell that Herdr put in its terminal.

- A thread is resumed on the machine it ran on. Claude Code keeps the
  conversation there.
- When the thread's worktree is gone, Claude Code makes it again, without
  what was not committed.
- A thread is not resumed when its folder is gone, when Claude Code no
  longer has its conversation, or when a check of yours refuses, such as a
  limit of threads. A notice says why, and the thread stays as it was. When
  the start fails after the shell of a restart was ended, the thread is
  under Resolved, and can be resumed again.
- A thread that started before this version of Baton has no id of its
  conversation on its terminal. To resolve it writes the id first. When Baton
  finds none, the thread is marked as resolved, its session runs on, and a
  notice says so.
- "still running" on a resolved thread says that its session did not end. An
  orchestrator that started before this version of Baton resolves a thread
  that way, until it is started again. The button on the row ends the
  session.
- After `/clear` in a thread, the thread goes on with the conversation that
  it had when it was resolved.
- A thread whose tab you close is gone from the list, as before. To end a
  thread and keep it, resolve it.
- A new thread cannot take the task name of a thread that ended: it would
  work in that thread's worktree.
- Close project removes the resolved threads of the project: they can no
  longer be resumed. The files of their conversations stay.

If the layout stays empty or a thread does not open after an update of Herdr,
look at `herdr-app status` first.

## Keys

You can do the work of a day without the mouse: go to the session that waits
for you, answer it, review its branch, send the review and resolve the thread.

### In the layout

These keys apply while the `projects` layout shows, also while you type in a
terminal. Each runs a command of the mod, which the command palette has too
(the nine `select` commands are not in the palette).

`projects.keys` shows a sheet of these keys over the layout, and hides it. The
sheet takes no keyboard: read a key, then press it. It shows the keys that your
`keys.json` has now, and the commands on the open thread are faint while no
thread is open. Drag it where you want it: Herdr keeps the place.

Where another app has a key for the same thing, the key is that one: Files and
the right panel as in VS Code, the sheet of keys as in Slack, and the keys
that Herdr has to rename and for a tab, an agent and a space, here for a
project and a thread.

<!-- made:project-keys by `bun run generate` -->
| Key | Where | Command | What it does |
|---|---|---|---|
| `⇧⌘N` | In the layout | `projects.new` | New project |
| `⌘J` | In the layout | `projects.next-waiting` | Next session that waits for you |
| `⌥⌘]` | In the layout | `projects.next` | Next project |
| `⌥⌘[` | In the layout | `projects.prev` | Previous project |
| `⌘]` | In the layout | `projects.next-thread` | Next thread |
| `⌘[` | In the layout | `projects.prev-thread` | Previous thread |
| `⌘L` | In the layout | `projects.threads` | Thread list, with the keyboard in it |
| `⌥⌘←` | In the layout | `projects.left` | Keyboard to the pane on the left. From the right panel: to the orchestrator |
| `⌥⌘→` | In the layout | `projects.right` | Keyboard to the pane on the right. From the last pane of the middle: to the right panel |
| `⌥⌘H` | In the layout | `projects.vim-left` | Pane on the left, on Vim's key |
| `⌥⌘J` | In the layout | `projects.vim-down` | Pane below, on Vim's key |
| `⌥⌘K` | In the layout | `projects.vim-up` | Pane above, on Vim's key |
| `⌥⌘L` | In the layout | `projects.vim-right` | Pane on the right, on Vim's key |
| `⇧F2` | In the layout | `projects.rename-project` | Rename the project |
| `⇧⌘E` | In the layout | `projects.files` | Files, under the thread in the right panel, else in the panel's tab |
| `⇧⌘G` | In the layout | `projects.changes` | Changes, under the thread in the right panel, else in the panel's tab |
| `⌥⌘B` | In the layout | `projects.panel` | Show or hide the right panel |
| `⌘/` | In the layout | `projects.keys` | Show these keys, or hide them |
| `⌘R` | On the open thread | `projects.review` | Review the open thread |
| `⌘O` | On the open thread | `projects.pull-request` | Open the pull request of the open thread in the browser |
| `⌘E` | On the open thread | `projects.resolve` | Resolve the open thread, or resume it when its session ended |
| `F2` | On the open thread | `projects.rename-thread` | Rename the open thread |
| `⌘1` | In the layout | `projects.select-1` | Show project 1 |
| `⌘2` | In the layout | `projects.select-2` | Show project 2 |
| `⌘3` | In the layout | `projects.select-3` | Show project 3 |
| `⌘4` | In the layout | `projects.select-4` | Show project 4 |
| `⌘5` | In the layout | `projects.select-5` | Show project 5 |
| `⌘6` | In the layout | `projects.select-6` | Show project 6 |
| `⌘7` | In the layout | `projects.select-7` | Show project 7 |
| `⌘8` | In the layout | `projects.select-8` | Show project 8 |
| `⌘9` | In the layout | `projects.select-9` | Show project 9 |
| `J` or `↓` | In the thread list, once it has the keyboard | `projects.list-down` | Next row |
| `K` or `↑` | In the thread list, once it has the keyboard | `projects.list-up` | Previous row |
| `↩` or `L` or `→` | In the thread list, once it has the keyboard | `projects.list-open` | Open the thread, or resume it when its session ended. On a folded group: open it |
| `E` | In the thread list, once it has the keyboard | `projects.list-resolve` | Resolve the thread, or resume it when its session ended |
| `R` | In the thread list, once it has the keyboard | `projects.list-review` | Review the thread |
| `O` | In the thread list, once it has the keyboard | `projects.list-pull-request` | Open the pull request of the thread in the browser |
| `Esc` or `H` or `←` | In the thread list, once it has the keyboard | `projects.list-leave` | Keyboard back to the orchestrator |
<!-- /made:project-keys -->

- "The open thread" is the thread that has the keyboard, else the thread that
  the right panel shows. A command on it does nothing while the keyboard is in
  the orchestrator and the panel shows a list. The two differ only in a
  project without an orchestrator in the middle, where a thread has a pane of
  its own: the keys then act on the thread you type in, and the buttons over
  the panel's thread name no key.
- Files and Changes open under the thread that the right panel shows.
- `projects.left` and `projects.right` move the keyboard to the pane on that
  side. The right panel counts as the pane to the right of the middle, with
  its thread or its thread list: a move to the right from the last pane of
  the middle goes to it, and a move to the left from it goes to the
  orchestrator. Files and Changes in the panel take no keyboard.
- The thread list takes the keyboard from `projects.threads`, or from a move
  to the right while the panel shows it. One row is then lit, and plain keys
  work on it: no key is held.
  - The keyboard starts on the row of the thread that the panel showed, else
    where it was last, else on the first row.
  - It moves over the rows of all groups. A folded group, as Resolved, is one
    stop on its heading: the key that opens a thread opens the group there,
    and goes to its first thread.
  - To open a thread puts the keyboard in it. On a thread whose session
    ended, the same key resumes it, and the keyboard goes to it once its
    session is back.
  - The keys to resolve, to review and to open the pull request are the
    letters of the commands on the open thread, without Command. The keyboard
    stays on its thread when that thread goes to another row. When the thread
    leaves the rows on show, as one that is resolved while Resolved is
    folded, the keyboard is on the row that comes up in its place.
  - The list gives the keyboard back to the orchestrator on Escape, on a move
    to the left, and when Files or Changes take its place or the panel is
    hidden. After a review that was opened from the list, the keyboard is in
    the middle: `projects.threads` goes back to the same row.
  - A click in the list moves no keyboard.
  - `projects.next-thread` and `projects.prev-thread` need no list: they open
    the next thread at once. The list is for a thread that is some rows away,
    and for one under Resolved.
  - These keys are not in `keys.json`: the list reads them itself, as the
    review reads its keys. A program can send one while the list has the
    keyboard, such as `herdr-app do projects.list-open`.
- The four `projects.vim-…` commands do the same moves on Vim's letters, with
  the same two keys held as for the moves on the arrows. They take no key
  from a shell or an agent. Neovim, Vim and fzf get their own key for that
  side instead (Control with the letter, as with tmux), and move inside
  themselves; to leave one of them, use the moves on the arrows.
- tmux has Vim's letters on Control. To have that here, bind the four
  `projects.vim-…` commands to those keys in your `keys.json`: a shell or an
  agent in a terminal of this layout then no longer gets Control with H
  (delete back), with J (a new line), with K (cut to the end of the line) and
  with L (clear the screen).
- `projects.next-waiting` does nothing when no session waits.
- `projects.next-thread` and `projects.prev-thread` step through the threads of
  the project on show in the order of the list, and over a resolved one and
  one whose terminal is finished. The keyboard goes to the thread.
- `projects.threads` and `projects.panel` take the panel's thread off the
  screen, and so does `projects.resolve` when it resolves that thread. When
  that thread had the keyboard, the keyboard goes to the thread list after
  `projects.threads`, and to the orchestrator after the two others.
- `projects.resolve` resolves the open thread, which ends its session. On a
  thread whose session ended, as each one after a restart of the machine, it
  resumes the thread.
- The copy of the mod in the sidebar runs the commands. Keep the sidebar on
  show.

The keys are in the section `layout:projects` of
`~/.config/herdr-app/keys.json`. `install.sh` adds them there from the
`keys.json` of the clone, and Herdr's own list of keys (`app.help`) shows them.
Your file stays yours:

- A key that your file binds in that section is never changed.
- A command that your file binds to a key, in any section, gets no second key.
- So to move a command, bind it to another key. To turn a key off, bind that
  key to what you want of it, such as the command that the `global` section
  has for it, or `terminal` to give it to the program.
- A `keys.json` that is a link is kept somewhere else: the script changes
  nothing there, and says so. It needs `jq`.
- Herdr gives the new default keys of a later version only to a `keys.json`
  that nobody changed. Once the script added keys to yours, such keys are
  yours to add.

Some of the keys take the place of a key of Herdr's `global` section while
this layout shows. With Herdr's own keys these are the keys for a tab by its
number, for the next and the previous agent, for the next and the previous
space, and to rename the tab and the space: here each does the same for a
project or a thread. The keys for the pane on the left and on the right move
as Herdr's do, and also reach the thread in the right panel, which Herdr's
own command does not. The sheet of keys takes one of the two keys of Herdr's
own list of keys; the sheet's last line names the other one.

A tooltip of a button names the key that your `keys.json` binds to its command
now.

### In a review

These keys apply while the review has the keyboard. A key without Command
writes into a text field that has the keyboard: to leave a field, press
Escape. In the comment box, Escape keeps what you typed and closes the box.

`review.keys` shows a sheet of these keys beside the diff, and hides it. The
sheet stays while you work, and lights the keys that apply at that point: on
the diff, in a comment, or in the note on the branch.

The keys are the ones of GitHub and Gerrit where they have one. `review.keep`
and `review.send` have one key, which sends the form you are in: the comment
from the comment box, and the whole review from the note on the branch, also
while a comment is open. On the diff that key sends nothing, so a second
press after a comment is kept sends no review.

<!-- made:review-keys by `bun run generate` -->
| Key | Where | Command | What it does |
|---|---|---|---|
| `J` or `↓` | On the diff | `review.next-line` | Next line |
| `K` or `↑` | On the diff | `review.prev-line` | Previous line |
| `⇧J` or `⇧↓` | On the diff | `review.more-below` | Take the next line too, for a comment on several lines |
| `⇧K` or `⇧↑` | On the diff | `review.more-above` | Take the line above too |
| `]` | On the diff | `review.next-file` | Next file |
| `[` | On the diff | `review.prev-file` | Previous file |
| `↩` or `C` | On the diff | `review.comment` | Write a comment on the lines, or go back to the one that is open |
| `}` | On the diff | `review.next-pull` | Next pull request of the stack |
| `{` | On the diff | `review.prev-pull` | Previous pull request of the stack |
| `/` | On the diff | `review.filter` | Filter the files |
| `M` | On the diff | `review.note` | Write a word on the whole branch |
| `R` | On the diff | `review.refresh` | Read the diff again |
| `?` | On the diff | `review.keys` | Show these keys, or hide them |
| `Q` | On the diff | `review.close` | Close the review. The draft stays |
| `⌘↩` | In a comment | `review.keep` | Keep the comment. An answer goes where it went before: to the thread only, unless you chose GitHub |
| `⌘G` | In a comment | `review.reply` | Keep the answer as a reply on GitHub |
| `⇧⌘⌫` | In a comment | `review.delete` | Delete the open comment |
| `⌘↩` | In the note on the branch | `review.send` | Send the review to the thread |
| `Esc` | Anywhere in the review | `review.back` | Close the comment and keep what is typed, else leave the field, else hide these keys, else close the review |
<!-- /made:review-keys -->

- `review.next-line` and `review.prev-line` move over the lines of the diff.
  `review.more-below` and `review.more-above` take more lines, inside one
  file. `review.comment` then opens a comment on those lines.
- On a line with a discussion on GitHub, `review.keep` keeps a new answer for
  the thread only, and `review.reply` keeps it as a reply on GitHub. An answer
  that you kept as a reply before stays one. Nothing is posted before Send.
- To send the review from the keyboard, go to the note with `review.note`,
  write a word or none, and send with `review.send`.
- You can close the review while it sends. The send goes on, and a notice
  says so when it fails: the draft is then still there.
- The review's keys are not in `keys.json`: the review reads them itself. To
  have another key for one, bind it to `review.<command>` in `keys.json`.
- The keys with a sign, such as the ones for the next file and the next pull
  request, are tried with a US keyboard only.

### What is left to the mouse

- To close or to ungroup a project (its right-click menu): each ends or
  changes many sessions, and asks once more.
- To drag a project to another place in the list, and to fold a group of the
  thread list or a folder of the review's tree. A key opens a folded group
  of the thread list; none folds it again.
- To put away a thread whose session ended without a resume, and to reopen a
  resolved thread that still runs: the second button on its row.
- The menu of a thread row (its right-click menu).
- "Ask to address it" on a discussion in the review, and a comment on a line
  that is no longer in the diff.
- What Herdr's own Files and Changes panels show.

## Configure

The kit assumes nothing about your machine. To change how a session starts,
write a file in `~/.config/baton/config.d` on the machine where the sessions
run, such as `config.d/own.sh`. The scripts of the kit read each `*.sh` file
there as a bash file, in the order of the names. So each concern can have a
file of its own.

| Setting | What it does |
|---|---|
| `prestart` | A list: the checks that run before a session starts. Each is the name of a function of your file, or of a program. A check gets the role of the session (`orchestrator` or `thread`) and its project. If one fails, the session does not start, and `start.sh` gives what the check printed as the reason. The checks have 60 seconds. |
| `claude_args` | A list: more arguments for `claude`. |
| `allow_auto` | `true` lets a session start unattended on this machine (`start.sh --auto`, which is `--permission-mode auto`). The default is `false`: the kit starts no unattended session that you did not allow. An orchestrator that can write to your files can still write this setting: its instructions forbid it, and nothing more. |

A file adds to a list with `+=`, so that two files do not replace the entries
of each other. The files share their function names: give each check a name of
its own, and none that starts with `baton_`. A file must not `exit`. An
example, with a check that `gh` is signed in and a limit of three threads at
work:

```sh
signed_in() {
  gh auth status >/dev/null 2>&1 || {
    echo "sign in to GitHub first: gh auth login" >&2
    return 1
  }
}
prestart+=(signed_in)

few_threads() {
  [[ $1 == thread ]] || return 0
  local busy
  busy=$(hc ls --json --label role=thread |
    jq '[.terminals[] | select(.status == "working" or (.status == null and .turn == 0))] | length') || busy=
  [[ $busy =~ ^[0-9]+$ ]] && ((busy < 3)) || {
    echo "three threads work or start already: wait until one stops" >&2
    return 1
  }
}
prestart+=(few_threads)

claude_args+=(--model opus)
```

A thread that just started has no status yet, so the limit counts it too. And
it refuses when `hc` gives no number: an empty count would read as zero. Two
starts at the same moment still both pass, since a check ends before the
terminal of its session exists.

The checks and Claude run in your login shell on the machine of the session, so
they have your `PATH`. The login shell must be sh, bash, zsh or fish.

To add your own rules to a role, write a file in
`~/.config/baton/orchestrator.d` or `~/.config/baton/thread.d`, such as
`thread.d/own.md`. A session gets each `*.md` file of its role after the
instructions of that role, in the order of the names. Examples: how many
threads can work at one time, or which skill a thread uses for a stack of pull
requests.
