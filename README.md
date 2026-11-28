# Baton

A Claude Code Projects-style interface for [Herdr](https://herdr.dev):
projects, an orchestrator and threads, with code review.

Baton is not affiliated with Anthropic.

Baton is a layout and a mod for the Herdr app. A project is one goal or one
repository. Each project has an orchestrator: a Claude Code session that you
talk to. The orchestrator gives each task to a thread: a second Claude Code
session with its own git worktree. The layout shows the projects, the threads
of the open project, and the review of a thread's branch.

Inside Herdr, the layout and the mod have the name `projects`.

## What you see

- **Left:** the list of projects. Each row says who waits for you and who works.
- **Middle:** the orchestrator of the open project.
- **Right:** a panel with Threads, Files and Changes. A click on a thread opens
  its terminal in the panel.
- **Thread list:** the threads in groups, such as Ready for review, Waiting on
  you and Landing. A row shows the pull requests of the thread and their state.
  "old kit" on a row says that the session started before the last update of
  Baton: it works on with the instructions it started with. "newer kit" says
  that this clone is older than the one that started the session.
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
| [Claude Code](https://claude.com/claude-code) (`claude`) | Each orchestrator and each thread is a Claude Code session. It must have the flags `--append-system-prompt`, `--worktree` and `--permission-mode`. Baton is tested with 2.1.327. |
| `gh`, signed in | A thread opens its pull requests with it. The mod reads their state and the discussions of a review with it. |
| `git`, `jq`, `bash`, `tar` | The scripts in `mods/projects/agent`. |

Before a session starts, the kit looks at the machine of the session, in your
login shell there. The start stops, and says why, when one of these is not so:

- `claude`, `gh` and `hc` are programs on the `PATH`.
- Claude Code has the three flags, and the permission mode `auto` for an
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
   `mods/projects` into `~/.config/herdr-app/mods` and copies
   `layouts/projects.json` into `~/.config/herdr-app/layouts` when no such file
   is there. It changes no other file. While Baton has no release,
   `update.sh` installs what the clone holds.
3. Show the layout.
   ```sh
   herdr-app do layout.switch '{"name":"projects"}'
   ```
4. Optional: add the keys in `keys.json` to `~/.config/herdr-app/keys.json`.
   The section `layout:projects` binds `cmd-1` to `cmd-9` to the first nine
   projects.

Without the script, copy `mods/projects` to `~/.config/herdr-app/mods/projects`
and `layouts/projects.json` to `~/.config/herdr-app/layouts/projects.json`.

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
`~/.config/herdr-app/mods/projects` and
`~/.config/herdr-app/layouts/projects.json`. These stay on each machine that
ran a session, until you remove them:

- `~/.local/share/baton`: the copy of the kit.
- `~/.config/baton`: your settings, if you wrote some.
- `~/.claude/briefs`: the first message of each session.
- `~/.claude/projects-memory`: the memory of each project.

## Use

1. Click `+` next to Projects. Give a name, a machine and a folder.
2. Tell the orchestrator what you want. It starts one thread for each task.
3. Open a thread from the thread list to read it, or to write to it.
4. When a thread reports a pull request, open its review from the thread's
   header.
5. To merge, tell the thread in its own terminal. Only a thread merges its pull
   requests, and only on your word.

The command palette has these commands:

| Command | What it does |
|---|---|
| `projects.new` | Starts a project. |
| `projects.next`, `projects.prev` | Shows the next or the previous project. |
| `projects.next-waiting` | Shows the next session that waits for you. Does nothing when no session waits. |
| `projects.threads` | Shows the thread list. |
| `projects.review` | Opens the review of the open thread. |
| `projects.select-1` to `projects.select-9` | Shows the project at that place in the list. |

The copy of the mod in the sidebar runs the commands. Keep the sidebar on show.

## How it works

A project is every live terminal with the same `project` label. The labels of
a terminal and the report file of a thread hold all the state, so a new
orchestrator can take the place of an old one. The labels of a terminal are
the only record of a thread's state and pull requests: when the terminal ends,
they are gone. `DESIGN.md` says how the layout, the projects and the kit work.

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
  local working
  working=$(hc ls --json --label role=thread | jq '[.terminals[] | select(.status == "working")] | length')
  ((working < 3)) || {
    echo "three threads work already: wait until one ends" >&2
    return 1
  }
}
prestart+=(few_threads)

claude_args+=(--model opus)
```

The checks and Claude run in your login shell on the machine of the session, so
they have your `PATH`. The login shell must be sh, bash, zsh or fish.

To add your own rules to a role, write a file in
`~/.config/baton/orchestrator.d` or `~/.config/baton/thread.d`, such as
`thread.d/own.md`. A session gets each `*.md` file of its role after the
instructions of that role, in the order of the names. Examples: how many
threads can work at one time, or which skill a thread uses for a stack of pull
requests.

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

If the layout stays empty or a thread does not open after an update of Herdr,
look at `herdr-app status` first.

## Develop

The source is TypeScript in `src`. Herdr loads only `mods/projects/main.js`,
which is in the repository so that an install needs no build. The entry of a
mod is `src/mods/<name>.ts`, and `bun run bundle` builds `mods/<name>/main.js`
from it.

```sh
bun install
bun run build     # type check, lint, format check, tests, bundle
bun run reload    # install.sh --reload: make Herdr load the mods again
```

- The type check reads `herdr.d.ts` and `gpui-kit.d.ts` from
  `~/.config/herdr-app`, where the app writes them. It needs the Herdr app on
  the machine. The other steps do not.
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
- Commit `mods/projects/main.js` with the source that built it. A check on each
  pull request builds it again and compares. Git shows no diff of it and does
  not merge it: after a conflict, run `bun run bundle`.
- `DESIGN.md` says how the layout, the projects and the kit work, and how the
  code is kept.

## License

MIT. See `LICENSE`.
