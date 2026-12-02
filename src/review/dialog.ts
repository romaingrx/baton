import type { AsyncContext, Context, Element, FocusHandle, KeyEvent } from "gpui-kit";
import { h_flex, InputState, TextareaState, v_flex, VirtualListScrollHandle } from "gpui-base";
import { closeOverlay, nextCommand } from "herdr";
import { actionOf, commandOn, keyGroups } from "../kit/commands";
import { reportFailure } from "../kit/notices";
import { attemptSync, settle, type Outcome } from "../kit/result";
import { neighbor } from "../kit/step";
import { DiffCursor } from "./cursor";
import { REVIEW } from "./mod";
import { commandNamed, COMMANDS, SCOPES, scopesAt, type Field, type ReviewCommand, type Where } from "./model/commands";
import { rangeLabel, type DiffFile } from "./model/diff";
import { aboutOf, discussionsAt, type Discussion } from "./model/discussions";
import {
  anchorKey,
  commentAt,
  draftKey,
  isEmpty,
  withComment,
  withNote,
  withoutComment,
  type About,
  type Anchor,
  type Comment,
  type Draft,
  type Posting,
  type Span,
} from "./model/draft";
import { deliver } from "./host/deliver";
import { postReply, readBranchDiff, readDiscussions } from "./host/reader";
import type { Layer, ReviewRequest } from "./request";
import { buildFile, builtFrom, fileAt, listOf, rowToReveal, staleFiles, type Built, type Listed } from "./model/layout";
import { fileKey, quoteOf, reviewFiles, spanBetween, spanRows, type ReviewFile, type Row } from "./model/rows";
import {
  answerOf,
  composerButtons,
  contentsOf,
  emptyText,
  failedRead,
  footError,
  isReading,
  keptComment,
  movedAnswer,
  lastRead,
  layerKey,
  NOT_SENT,
  NOTHING_READ,
  SENDING,
  sendDisabled,
  sendFailed,
  sendLabel,
  showsAnotherDiff,
  sendReview,
  startRead,
  UNREAD,
  withDiff,
  withDiscussions,
  type ComposerAction,
  type ComposerButton,
  type Contents,
  type Courier,
  type ReadState,
  type SendState,
} from "./model/session";
import { fileTree, filterFiles, filterMiss, inTreeOrder } from "./model/tree";
import { sendUnderWay, startSend } from "./host/sends";
import { readDraft, saveDraft } from "./host/store";
import { isPickable, targetAt, whereOf, type Pickable, type Target } from "./model/target";
import { composer } from "./view/composer";
import { diffPane, emptyDiff } from "./view/diff";
import { reviewFoot } from "./view/foot";
import { pullStrip, reviewHead } from "./view/head";
import { commentColumns, rowHeight, type Type } from "./view/metrics";
import { fileList } from "./view/tree";
import { readType } from "./view/type";
import { focusSoon } from "../ui/dialog";
import { keySheet } from "../ui/key-list";
import { readTheme, type TextButton, type Theme } from "../ui/ui";
import { remember, sameParts } from "../kit/memo";
import type { Part } from "../ui/part";

/** The list of the whole review as it is drawn, kept until a file is built, a file comes or goes, or the type changes. */
interface Drawn extends Listed {
  readonly signature: string;
  /** How many characters of a card fit on one line. */
  readonly columns: number;
}

/** The files of a diff that has none, or that is not read yet. */
const NO_FILES: readonly DiffFile[] = [];

/** How often the list shows what is built so far, while files are still being built, in ms. */
const SHOW_EVERY = 150;

/** The width the diff is taken to have before the app says how wide it is. */
const FIRST_WIDTH = 900;

/** The width of the sheet of keys beside the diff. */
const SHEET_WIDTH = 330;

/** What the person asks of the thread with one click on a discussion. */
const ADDRESS = "Address this comment.";

/**
 * The review of one branch: the files it changed, the diff of one of
 * them, and the comments the person writes on its lines. The comments are a
 * draft until they are sent to the thread, in one message. What the review
 * reads and sends, and the rules of what it shows, are in
 * `src/review/model/session.ts`: this class connects them to the app's inputs,
 * scroll, focus and tasks.
 */
export class ReviewDialog implements Part {
  private readonly field = TextareaState.new({
    placeholder: "Write a comment. Shift-click another line to comment on all the lines between.",
    rows: 4,
  });
  private readonly note = InputState.new({ placeholder: "A word on the whole branch (optional)" });
  /** What the person typed to see only some files in the tree. */
  private readonly filter = InputState.new({ placeholder: "Filter files…" });
  private readonly scroll = VirtualListScrollHandle.new();
  private readonly handle: FocusHandle;
  /** The pull request under review. Null reviews the folder of a branch that has none. */
  private subject: Layer | null;
  /** The read of the pull request under review. */
  private reading: ReadState = UNREAD;
  /** What was last read of each pull request, by its URL: one picked again shows it at once. */
  private readonly kept = new Map<string, Contents>();
  private sending: SendState = NOT_SENT;
  /** Set once the dialog went: a send that it started may still be under way. */
  private closed = false;
  /** Why the rows of a file of the last read could not be built. */
  private broken: string | null = null;
  /** The path of the file the diff is scrolled to; the first file while null. */
  private open: string | null = null;
  /** The folders of the file tree that the person folded. */
  private folded: ReadonlySet<string> = new Set();
  private target: Target | null = null;
  /** The lines that the keyboard has picked in the diff. */
  private readonly cursor = new DiffCursor(this.scroll);
  /** Set while the sheet of the review's keys shows beside the diff. */
  private keysShown = false;
  /** The text field that has the keyboard, if one has. */
  private typingIn: Field | null = null;
  /** Set once a text field of the review had the keyboard: the dialog then no longer takes it by itself. */
  private fieldUsed = false;
  /** Whether Shift was held at the last press on the diff. */
  private shift = false;
  private width = FIRST_WIDTH;
  /**
   * The rows of the files that are built so far, by path. They are built in a
   * task, never in a render, and stamped with the diff they are of.
   */
  private readonly built = new Map<string, Built>();
  /** Counts the changes of what is built: the list is put together again when it moves. */
  private version = 0;
  /** Counts the diffs that showed: rows built from another diff than the one on show are built again. */
  private edition = 0;
  /** Set while a task builds rows. */
  private building = false;
  private drawn: Drawn | null = null;
  /** What the files to build were last checked for: the files, their width and the read. */
  private checked: readonly unknown[] = [];
  /** The files of the review in the order of the tree, kept while the diff, the comments and the discussions stay. */
  private readonly ordered = remember(
    (files: readonly DiffFile[], comments: readonly Comment[], discussions: readonly Discussion[]) =>
      inTreeOrder(reviewFiles(files, comments, discussions)),
    (files, comments, discussions) => [files, JSON.stringify(comments), discussions],
  );
  /** The rows of the tree, kept while the files, the filter and the folds stay. */
  private readonly treeRows = remember((files: readonly ReviewFile[], typed: string, folded: ReadonlySet<string>) =>
    fileTree(filterFiles(files, typed), folded),
  );
  /**
   * What each command of the review does (`src/review/model/commands.ts`). It
   * gives true when it did something: its key then goes no further.
   */
  private readonly commands: Readonly<Record<ReviewCommand, (cx: Context) => boolean>> = {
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
    close: () => this.done(() => closeOverlay(this.overlay)),
  };

  constructor(
    private readonly overlay: string,
    private readonly request: ReviewRequest,
    cx: AsyncContext,
  ) {
    this.subject = request.layers.find((layer) => layer.number === request.opens) ?? null;
    this.handle = cx.focus_handle();
    this.note.set_value(readDraft(this.key()).note);
    this.note.on("change", (_event, change) => change.notify());
    this.filter.on("change", (_event, change) => change.notify());
    // Enter alone is a new line of the comment. With Command it is also the key of `keep`: whichever of the
    // field and the dialog gets the press keeps the comment, and the second of the two finds none open.
    this.field.on("submit", (event, submit) => {
      if (event.secondary) this.keepComment(submit);
    });
    // The same for `send` in the note: a second send finds the first one under way.
    this.note.on("submit", (event, submit) => {
      if (event.secondary) this.send(submit);
    });
    this.watch("comment", this.field);
    this.watch("note", this.note, () => this.keepNote());
    this.watch("filter", this.filter);
    focusSoon(this.handle, cx, () => !this.fieldUsed);
    cx.spawn((task) => this.listen(task));
    this.load(cx, NOTHING_READ);
    this.joinSend(cx);
  }

  render(cx: Context): Element {
    const colors = readTheme();
    const type = readType();
    const draft = readDraft(this.key());
    const contents = contentsOf(this.reading);
    const files = this.ordered(contents.diff?.files ?? NO_FILES, draft.comments, contents.discussions);
    const drawn = this.draw(files, type, cx);
    // The file on show is the one the diff is scrolled to: the first one before any scroll.
    const open = files.some((entry) => entry.file.path === this.open) ? this.open : fileAt(drawn.starts, 0);
    const shown = files.find((entry) => entry.file.path === open)?.file ?? null;
    return v_flex()
      .id("review")
      .size_full()
      .bg(colors.popover)
      .text_color(colors.foreground)
      .track_focus(this.handle)
      .on_key_down((event, key) => this.onKey(event, key))
      .child(this.head(colors, contents))
      .children(this.strip(colors))
      .child(
        h_flex()
          .flex_1()
          .min_h(0)
          .items_start()
          .child(this.tree(colors, files, drawn, open))
          .child(this.diffSide(colors, type, drawn, shown))
          .children(this.keysShown ? [this.sheet(colors)] : []),
      )
      .child(this.foot(colors, draft));
  }

  /** Called once when the dialog goes: what the person was writing stays in the draft. After a Send, nothing is left. */
  close(): void {
    this.keepTyped();
    this.keepNote();
    this.closed = true;
  }

  /** The top row: what the review is of, what is compared, and how much changed. */
  private head(colors: Theme, contents: Contents): Element {
    return reviewHead(colors, {
      title: this.request.title,
      range: rangeLabel(this.subject, this.request.branch, contents.diff?.base),
      files: contents.diff?.files ?? NO_FILES,
      loading: isReading(this.reading),
      onRefresh: (cx) => this.load(cx, contentsOf(this.reading)),
      onKeys: (cx) => this.toggleKeys(cx),
      onClose: () => closeOverlay(this.overlay),
    });
  }

  /** The tabs of a stack: one for each of its pull requests. */
  private strip(colors: Theme): Element[] {
    return pullStrip(colors, {
      choices: this.request.layers,
      shown: this.subject,
      onPick: (pull, cx) => this.turn(pull, cx),
    });
  }

  /** The left side: the files of the review as a tree, under a filter. */
  private tree(colors: Theme, files: readonly ReviewFile[], drawn: Drawn, open: string | null): Element {
    return fileList(colors, {
      rows: this.treeRows(files, this.filter.value(), this.folded),
      filter: this.filter,
      onFold: (path, cx) => this.fold(path, cx),
      open,
      empty: filterMiss(files, this.filter.value()),
      onOpen: (path, cx) => this.show(drawn, path, cx),
    });
  }

  /** The bottom row: the note on the whole branch, what went wrong, and Send. */
  private foot(colors: Theme, draft: Draft): Element {
    return reviewFoot(colors, {
      note: this.note,
      error: footError(this.reading, this.broken, this.sending),
      send: this.sendButton(draft),
    });
  }

  /**
   * The list as it shows now. A render only puts together what is built:
   * building the rows of a long branch here is what the app stops. The files
   * to build are still checked from here, because the comments are cut to the
   * width of the diff, and only a render of the diff learns that width.
   */
  private draw(files: readonly ReviewFile[], type: Type, cx: Context): Drawn {
    const columns = commentColumns(this.width, type);
    this.build(files, columns, cx);
    return this.drawnOf(files, columns, type);
  }

  /** Where the draft of what is under review is kept. */
  private key(): string {
    return draftKey(this.request.sendTo.terminal, this.subject);
  }

  /**
   * A pick of another pull request of the stack: it has its own draft, and its
   * own diff to read. What was read of it before shows until the new read is there.
   */
  private turn(layer: Layer, cx: Context): void {
    if (layer.url === this.subject?.url) return;
    this.keepTyped();
    this.keepNote();
    this.subject = layer;
    this.open = null;
    this.target = null;
    this.cursor.clear();
    // A failed send was of the draft of the other pull request.
    if (this.sending.kind === "failed") this.sending = NOT_SENT;
    this.joinSend(cx);
    this.version++;
    this.scroll.scroll_to_item(0);
    this.field.set_value("");
    this.note.set_value(readDraft(this.key()).note);
    // The comment that had the keyboard is no longer drawn.
    this.toDialog();
    this.load(cx, lastRead(this.kept, layer));
  }

  /** The right side: the diff of every file in one scroll, and the comment being written under it. */
  private diffSide(colors: Theme, type: Type, drawn: Drawn, shown: DiffFile | null): Element {
    const side = v_flex().flex_1().min_w(0).h_full();
    if (drawn.rows.length === 0) return side.child(emptyDiff(colors, emptyText(this.reading)));
    const { target } = this;
    const picked = target
      ? spanRows(this.rowsIn(target.anchor.path), target.anchor).map((row) => row.key)
      : this.cursor.picked(drawn.rows);
    const pane = side.child(
      diffPane(colors, {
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
        onWidth: (width, cx) => this.resize(width, cx),
      }),
    );
    if (!target) return pane;
    return pane.child(
      composer(colors, {
        where: whereOf(target),
        code: target.code.split("\n")[0] ?? "",
        type,
        field: this.field,
        buttons: this.composerButtons(target),
      }),
    );
  }

  private composerButtons(target: Target): TextButton[] {
    return composerButtons(target).map(({ id, label, primary, action }) => ({
      id,
      label,
      primary,
      onClick: (cx) => this.act(action, target, cx),
    }));
  }

  /** Does what a button of the composer says. */
  private act(action: ComposerAction, target: Target, cx: Context): void {
    if (action.kind === "delete") this.removeComment(target.anchor, cx);
    else if (action.kind === "address") this.address(cx);
    else if (action.kind === "keep") this.keepComment(cx, action.post);
    else this.closeComposer(cx);
  }

  private sendButton(draft: Draft): TextButton {
    return {
      id: "review-send",
      label: sendLabel(draft, this.sending),
      primary: true,
      disabled: sendDisabled(draft, this.note.value(), this.sending),
      onClick: (cx) => this.send(cx),
    };
  }

  /** The rows of one file that are built so far. */
  private rowsIn(path: string): readonly Row[] {
    return this.built.get(path)?.rows ?? [];
  }

  /**
   * Builds the rows of the files that have none yet, or whose comments or
   * width changed, in a task of its own: one file a step, with a pause after
   * each, so that no step is long enough for the app to stop it. The list
   * shows what is built so far a few times a second.
   */
  private build(files: readonly ReviewFile[], columns: number, cx: Context): void {
    const { edition } = this;
    const key = [files, columns, edition];
    if (this.building || sameParts(key, this.checked)) return;
    this.checked = key;
    const { built } = this;
    const stale = staleFiles(files, built, columns, edition);
    if (stale.length === 0) return;
    this.building = true;
    cx.spawn(async (task) => {
      let shown = Date.now();
      try {
        for (const entry of stale) {
          // Another pull request or a fresh read: these files are of a diff that is no longer on show.
          if (edition !== this.edition) break;
          // A bug in the rows of one file leaves that file with its head alone, and says so: the others are still built.
          const made = attemptSync(() => buildFile(entry, columns, edition));
          if (!made.ok) this.broken = `${entry.file.path}: ${made.error}`;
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
        // The next render looks again: the width or a comment may have changed meanwhile.
        task.notify();
      }
    });
  }

  /** Puts the list together from what is built. It is kept until a file is built or the files or the type change. */
  private drawnOf(files: readonly ReviewFile[], columns: number, type: Type): Drawn {
    const signature = `${this.version} ${files.length} ${type.size} ${columns}`;
    if (this.drawn?.signature === signature) return this.drawn;
    this.drawn = { signature, columns, ...listOf(files, this.built, (row) => rowHeight(row, type)) };
    return this.drawn;
  }

  /** After a turn of the wheel, the tree marks the file the diff is scrolled to. */
  private follow(drawn: Drawn, cx: Context): void {
    // A file is on show once its head is under the head that stays at the top, which is as high as a head's row.
    const path = fileAt(drawn.starts, this.scroll.offset().y + (drawn.heights[0] ?? 0));
    if (path === this.open) return;
    this.open = path;
    cx.notify();
  }

  /** Sets the read of the pull request under review, and keeps what it shows for a later pick of that pull request. */
  private keepRead(state: ReadState): void {
    if (showsAnotherDiff(this.reading, state)) this.edition++;
    this.reading = state;
    this.kept.set(layerKey(this.subject), contentsOf(state));
  }

  /**
   * Reads the diff and the discussions of the pull request under review, with
   * `last` on show meanwhile. Each part shows as soon as it is there: the
   * other one may take longer, or fail. An answer that comes after the person
   * turned to another pull request, or read again, is dropped. A bug in a
   * reader is a failure here too: the review says so, and does not wait for
   * good.
   */
  private load(cx: Context, last: Contents): void {
    const { subject } = this;
    const { place, branch } = this.request;
    const reading = startRead(this.reading, last);
    const { round } = reading;
    this.broken = null;
    this.keepRead(reading);
    cx.spawn(async (task) => {
      // What is read is of this round: the rows of the files are built again from it, in the background.
      // A bug in taking an answer ends the read with a failure, so that the review does not wait for good.
      const arrive = (next: (state: ReadState) => ReadState): void => {
        const moved = attemptSync(() => next(this.reading));
        this.keepRead(moved.ok ? moved.value : failedRead(this.reading, round, moved.error));
        task.notify();
      };
      await Promise.all([
        settle(() => readBranchDiff(place, branch, subject)).then((diff) =>
          arrive((state) => withDiff(state, round, diff)),
        ),
        settle(() => readDiscussions(place, subject)).then((found) =>
          arrive((state) => withDiscussions(state, round, found)),
        ),
      ]);
    });
  }

  /** A click on a file in the tree: the diff goes to that file's head. */
  private show(drawn: Drawn, path: string, cx: Context): void {
    const key = fileKey(path);
    const head = drawn.rows.findIndex((row) => row.key === key);
    if (head < 0) return;
    this.open = path;
    const scrolled = this.scroll.offset().y;
    const screen = this.scroll.viewport_size().height;
    this.scroll.scroll_to_item(rowToReveal(drawn.tops, drawn.heights, head, scrolled, screen), "top");
    cx.notify();
  }

  private resize(width: number, cx: Context): void {
    if (Math.abs(width - this.width) < 1) return;
    this.width = width;
    cx.notify();
  }

  /** A click on a line, or on a card under it, opens that line's comment to write. */
  private pick(rows: readonly Row[], key: string, cx: Context): void {
    const row = rows.find((candidate) => candidate.key === key);
    if (!isPickable(row)) return;
    // The keyboard goes on from the line that was clicked.
    if (row.kind === "line") this.cursor.set(row.key);
    if (this.shift && row.kind === "line" && this.extend(this.rowsIn(row.anchor.path), row.anchor, cx)) return;
    this.compose(row, cx);
  }

  /** Opens the comment of a line to write: the one that is there, else a new one. */
  private compose(row: Pickable, cx: Context): void {
    this.keepTyped();
    // What follows is about the lines of one file: its rows are enough, and far fewer than the whole list.
    const own = this.rowsIn(row.anchor.path);
    const written = commentAt(readDraft(this.key()), row.anchor);
    this.target = targetAt(own, row.anchor, written, answerOf(written, this.aboutAt(row.anchor)));
    this.field.set_value(written?.body ?? "");
    this.type("comment", this.field);
    cx.notify();
  }

  /**
   * A Shift-click on a line while a comment is open: the comment is then on
   * every line from the one picked first to this one. What is typed stays.
   * False when no comment of this file is open.
   */
  private extend(rows: readonly Row[], anchor: Anchor, cx: Context): boolean {
    const { target } = this;
    if (!target || target.pivot.path !== anchor.path) return false;
    const span = spanBetween(rows, target.pivot, anchor);
    const stored = target.written ? commentAt(readDraft(this.key()), target.anchor) : undefined;
    const live = this.aboutAt(span);
    const moved = target.written && anchorKey(span) !== anchorKey(target.anchor);
    const about = moved ? movedAnswer(stored, live) : answerOf(stored, live);
    this.target = { ...target, anchor: span, code: quoteOf(spanRows(rows, span)), about };
    // A comment that was written moves with its last line.
    if (moved) this.moveComment(target.anchor, this.target);
    this.type("comment", this.field);
    cx.notify();
    return true;
  }

  /** What a comment that ends on a line answers: the discussion on GitHub that is on that line, if one is. */
  private aboutAt(anchor: Anchor): About | null {
    const [discussion] = discussionsAt(contentsOf(this.reading).discussions, anchor);
    return discussion ? aboutOf(discussion) : null;
  }

  /** Takes a written comment from the lines it was on and puts it on other lines, with the same words. */
  private moveComment(from: Span, to: Target): void {
    const draft = readDraft(this.key());
    const written = commentAt(draft, from);
    if (!written) return;
    saveDraft(
      this.key(),
      withComment(withoutComment(draft, from), to.anchor, { ...written, code: to.code, about: to.about }),
    );
  }

  private fold(path: string, cx: Context): void {
    const folded = new Set(this.folded);
    if (!folded.delete(path)) folded.add(path);
    this.folded = folded;
    cx.notify();
  }

  /** Puts what the person typed on the open lines into the draft, with where it posts if they chose. */
  private keepTyped(chosen?: Posting): void {
    const { target } = this;
    const body = this.field.value();
    if (!target || body.trim() === "") return;
    const draft = readDraft(this.key());
    const kept = keptComment(target, body, commentAt(draft, target.anchor), chosen);
    saveDraft(this.key(), withComment(draft, target.anchor, kept));
  }

  private keepNote(): void {
    const draft = readDraft(this.key());
    if (draft.note === this.note.value()) return;
    saveDraft(this.key(), withNote(draft, this.note.value()));
  }

  private keepComment(cx: Context, post?: Posting): void {
    this.keepTyped(post);
    this.closeComposer(cx);
  }

  /** Answers the discussion on the open line with a request to act on it. It is for the thread: it is not posted. */
  private address(cx: Context): void {
    this.field.set_value(ADDRESS);
    this.keepComment(cx, "none");
  }

  private removeComment(anchor: Anchor, cx: Context): void {
    saveDraft(this.key(), withoutComment(readDraft(this.key()), anchor));
    this.closeComposer(cx);
  }

  private closeComposer(cx: Context): void {
    this.target = null;
    this.field.set_value("");
    this.toDialog();
    cx.notify();
  }

  /** Runs the commands that Herdr sends as `review.<id>`: from a key of keys.json, or from another program. */
  private async listen(cx: AsyncContext): Promise<void> {
    for (;;) {
      const command = commandNamed(await nextCommand());
      // A review that was closed still waits here: this use of `cx` ends its loop before it runs the command.
      cx.notify();
      if (command) this.run(command, cx);
    }
  }

  /**
   * What the review is in now, for which of its commands apply. While the
   * dialog itself has the keyboard, no field has it, whatever was last heard
   * of one.
   */
  private where(): Where {
    return { commenting: this.target !== null, typingIn: this.handle.is_focused() ? null : this.typingIn };
  }

  /** Follows which field has the keyboard, and does `onBlur` when this one gives it up. */
  private watch(name: Field, field: InputState | TextareaState, onBlur?: () => void): void {
    field.on("focus", (_event, cx) => {
      this.fieldUsed = true;
      this.typingIn = name;
      cx.notify();
    });
    field.on("blur", (_event, cx) => {
      // The next field may have taken the keyboard already.
      if (this.typingIn === name) this.typingIn = null;
      onBlur?.();
      cx.notify();
    });
  }

  /** The sheet of the review's keys, beside the diff: the commands that apply now are lit. */
  private sheet(colors: Theme): Element {
    return v_flex()
      .w(SHEET_WIDTH)
      .h_full()
      .flex_none()
      .border_l(1)
      .border_color(colors.border)
      .bg(colors.chrome)
      .child(keySheet(colors, "review-keys-sheet", keyGroups(COMMANDS, SCOPES, scopesAt(this.where()))));
  }

  /** A key that was pressed while the review, or a field of it, has the keyboard. */
  private onKey(event: KeyEvent, cx: Context): void {
    const press = { keystroke: event.keystroke, typed: event.key_char ?? null };
    const command = commandOn(COMMANDS, press, !this.handle.is_focused(), scopesAt(this.where()));
    if (command && this.run(command.id, cx)) cx.stop_propagation();
  }

  /** Runs a command. False when it did nothing. A command that throws has a bug: a notice says so. */
  private run(command: ReviewCommand, cx: Context): boolean {
    const ran = attemptSync(() => this.commands[command](cx));
    reportFailure(`Could not run ${actionOf(REVIEW, command)}`, ran);
    return ran.ok && ran.value;
  }

  /** Runs a step that always does something. */
  private done(step: () => void): boolean {
    step();
    return true;
  }

  /** Reads the diff again, as the button does: not while a read is under way, when the button is not there. */
  private readAgain(cx: Context): boolean {
    if (isReading(this.reading)) return false;
    this.load(cx, contentsOf(this.reading));
    return true;
  }

  /** Does something with the diff as it is drawn. Nothing before it is drawn, or while a comment is open on it. */
  private onList(cx: Context, act: (list: Drawn) => void): boolean {
    const { drawn } = this;
    if (!drawn || this.target) return false;
    act(drawn);
    cx.notify();
    return true;
  }

  /** Goes to the file after the one on show, or to the one before it; around the ends. */
  private stepFile(step: 1 | -1, cx: Context): boolean {
    return this.onList(cx, (list) => {
      const open = this.open ?? fileAt(list.starts, 0);
      const at = list.starts.findIndex((start) => start.path === open);
      const next = neighbor(list.starts, at < 0 ? null : at, step);
      if (!next) return;
      this.show(list, next.path, cx);
      this.cursor.toFile(list, next.path);
    });
  }

  /** Turns to the pull request after the one on show in the stack, or to the one before it. */
  private stepPull(step: 1 | -1, cx: Context): boolean {
    const { layers } = this.request;
    if (layers.length < 2) return false;
    const at = layers.findIndex((layer) => layer.url === this.subject?.url);
    const next = neighbor(layers, at < 0 ? null : at, step);
    if (next) this.turn(next, cx);
    return true;
  }

  /**
   * Opens the comment of the lines that the keyboard picked, as a click and a
   * Shift-click on them do. With a comment open already, the keyboard goes
   * back to it.
   */
  private commentOnPicked(cx: Context): boolean {
    if (this.target) return this.type("comment", this.field);
    const ends = this.cursor.ends(this.drawn?.rows ?? []);
    if (!ends) return false;
    this.compose(ends.pivot, cx);
    if (ends.head.key !== ends.pivot.key) this.extend(this.rowsIn(ends.head.anchor.path), ends.head.anchor, cx);
    return true;
  }

  /** Keeps the open comment as Cmd+Enter in its field does: nothing of it is posted unless the person chose that. */
  private keepOpen(cx: Context): boolean {
    if (!this.target) return false;
    this.keepComment(cx);
    return true;
  }

  /** Does what a button of the open comment does, when the comment has that button. */
  private pressButton(cx: Context, wanted: (button: ComposerButton) => boolean): boolean {
    const { target } = this;
    const button = target ? composerButtons(target).find(wanted) : undefined;
    if (!target || !button) return false;
    this.act(button.action, target, cx);
    return true;
  }

  /**
   * Puts the keyboard in a field of the review. The field says so itself when
   * a click puts the keyboard there; a move from here is known at once.
   */
  private type(name: Field, field: { focus(): void }): boolean {
    this.typingIn = name;
    field.focus();
    return true;
  }

  /** Puts the keyboard on the dialog itself: its plain keys run commands again. */
  private toDialog(): void {
    this.typingIn = null;
    this.handle.focus();
  }

  /**
   * Goes one step back: from the open comment, else from a field, else from
   * the sheet of keys, else out of the review. What is typed in the comment
   * is kept, as when the review closes: only Cancel throws it away.
   */
  private back(cx: Context): boolean {
    if (this.target) this.keepComment(cx);
    else if (!this.handle.is_focused()) this.toDialog();
    else if (this.keysShown) this.keysShown = false;
    else closeOverlay(this.overlay);
    cx.notify();
    return true;
  }

  private toggleKeys(cx: Context): void {
    this.keysShown = !this.keysShown;
    cx.notify();
  }

  /** What a send of the draft at `key` reads and writes: the stored draft, GitHub, and the thread. */
  private courier(key: string): Courier {
    const { place, sendTo } = this.request;
    return {
      read: () => readDraft(key),
      save: (draft) => saveDraft(key, draft),
      post: (layer, about, body) => postReply(place, layer, about, body),
      send: (message) => deliver(sendTo, message),
    };
  }

  /**
   * After a Send, the draft at `key` is gone. When it is the draft on show, so
   * is what was typed for it: the comment being written and the note. Closing
   * the dialog then has nothing to keep.
   */
  private clearTyped(key: string): void {
    if (key !== this.key()) return;
    this.target = null;
    this.field.set_value("");
    this.note.set_value("");
  }

  /** Sends the note and every comment to the thread in one message, then closes the review. */
  private send(cx: Context): void {
    if (this.sending.kind === "sending") return;
    this.keepTyped();
    this.keepNote();
    // What is sent is the draft of the pull request on show now, also if the person picks another one meanwhile.
    const key = this.key();
    const { subject } = this;
    if (isEmpty(readDraft(key))) return;
    const paths = (contentsOf(this.reading).diff?.files ?? NO_FILES).map((file) => file.path);
    // The send goes on when the review closes meanwhile: a copy that stays runs it.
    const failure = `Could not send the review of ${this.request.title}`;
    const send = (): Promise<Outcome> => sendReview(this.courier(key), subject, paths);
    const sent = startSend(key, failure, send, () => this.showsSendOf(key));
    this.followSend(key, sent, cx);
  }

  /** Follows the send of the draft on show, when a review that closed meanwhile started one. */
  private joinSend(cx: Context): void {
    if (this.sending.kind === "sending") return;
    const key = this.key();
    const sent = sendUnderWay(key, () => this.showsSendOf(key));
    if (sent) this.followSend(key, sent, cx);
  }

  /** Whether this review shows how the send of the draft at `key` ends: it is open, with that draft on show. */
  private showsSendOf(key: string): boolean {
    return !this.closed && key === this.key();
  }

  /**
   * Shows a send while it is under way, then how it ended. The review closes
   * once the thread has the message. A failure of a draft that is no longer on
   * show is a notice, and the draft is kept: the draft on show may have a send
   * of its own under way.
   */
  private followSend(key: string, sent: Promise<Outcome>, cx: Context): void {
    this.sending = SENDING;
    cx.spawn(async (task) => {
      const delivered = await sent;
      // A review that closed meanwhile ends here, at its first use of `cx`.
      task.notify();
      if (delivered.ok) {
        this.clearTyped(key);
        closeOverlay(this.overlay);
        return;
      }
      const shown = key === this.key();
      this.sending = shown ? sendFailed(delivered.error) : NOT_SENT;
      if (!shown) this.joinSend(task);
    });
    cx.notify();
  }
}
