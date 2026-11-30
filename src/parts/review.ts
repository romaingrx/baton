import type { AsyncContext, Context, Element, FocusHandle } from "gpui-kit";
import { h_flex, InputState, TextareaState, v_flex, VirtualListScrollHandle } from "gpui-base";
import { closeOverlay } from "herdr";
import { sendToThread } from "../actions";
import { leadPull, openPulls, type Pull } from "../pulls";
import { attemptSync, DONE, fail, settle, type Outcome, type Result } from "../result";
import { rangeLabel, reviewRange, type BranchDiff, type DiffFile } from "../review/diff";
import { aboutOf, discussionsAt, type Discussion } from "../review/discussions";
import {
  anchorKey,
  commentAt,
  draftKey,
  duePosts,
  isEmpty,
  NO_DRAFT,
  reviewMessage,
  withComment,
  withNote,
  withoutComment,
  withPosted,
  type About,
  type Anchor,
  type Comment,
  type Draft,
  type Posting,
  type Span,
} from "../review/draft";
import { postReply, readBranchDiff, readDiscussions } from "../review/reader";
import {
  buildFile,
  builtFrom,
  fileAt,
  listOf,
  rowToReveal,
  staleFiles,
  type Built,
  type Listed,
} from "../review/layout";
import { fileKey, quoteOf, reviewFiles, spanBetween, spanRows, type ReviewFile, type Row } from "../review/rows";
import { fileTree, filterFiles, inTreeOrder } from "../review/tree";
import { readDraft, saveDraft } from "../review/store";
import { isPickable, targetAt, whereOf, type Target } from "../review/target";
import {
  commentColumns,
  composer,
  diffPane,
  fileList,
  pullStrip,
  readType,
  reviewFoot,
  reviewHead,
  rowHeight,
  type Type,
} from "../review/view";
import { readScene } from "../snapshot";
import { threadAt, type Thread } from "../threads";
import { readTheme, type TextButton, type Theme } from "../ui";
import { remember, sameParts } from "../memo";
import type { Part } from "./part";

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

/** What the person asks of the thread with one click on a discussion. */
const ADDRESS = "Address this comment.";

/**
 * The review of one thread: the files its branch changed, the diff of one of
 * them, and the comments the person writes on its lines. The comments are a
 * draft until they are sent to the thread, in one message.
 */
export class ReviewDialog implements Part {
  private readonly field = TextareaState.new({
    placeholder: "Write a comment. Shift-click another line to comment on all the lines between.",
    rows: 4,
  });
  private readonly note: InputState;
  /** What the person typed to see only some files in the tree. */
  private readonly filter = InputState.new({ placeholder: "Filter files…" });
  private readonly scroll = VirtualListScrollHandle.new();
  private readonly handle: FocusHandle;
  /** The pull request under review. Null reviews the folder of a thread that has none. */
  private subject: Pull | null = null;
  private diff: BranchDiff | null = null;
  /** The open discussions of that pull request on GitHub. */
  private discussions: readonly Discussion[] = [];
  /**
   * Counts the reads: none before the branch was asked for, as the app can
   * show the review before it knows the thread. An answer to a read that is
   * not the last one is dropped.
   */
  private round = 0;
  private loading = false;
  /** Why the branch could not be read, or the review not sent. */
  private error: string | null = null;
  private sending = false;
  /** Set once the review went to the thread: nothing of it is kept then. */
  private sent = false;
  /** The path of the file the diff is scrolled to; the first file while null. */
  private open: string | null = null;
  /** The folders of the file tree that the person folded. */
  private folded: ReadonlySet<string> = new Set();
  private target: Target | null = null;
  /** Whether Shift was held at the last press on the diff. */
  private shift = false;
  private width = FIRST_WIDTH;
  /** The rows of the files that are built so far, by path. They are built in a task, never in a render. */
  private readonly built = new Map<string, Built>();
  /** Counts the changes of what is built: the list is put together again when it moves. */
  private version = 0;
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

  constructor(
    private readonly overlay: string,
    private readonly thread: string,
    cx: AsyncContext,
  ) {
    this.handle = cx.focus_handle();
    this.note = InputState.new({ placeholder: "A word on the whole branch (optional)" });
    this.note.on("change", (_event, change) => change.notify());
    this.filter.on("change", (_event, change) => change.notify());
    this.note.on("blur", () => this.keepNote());
    // Enter alone is a new line of the comment.
    this.field.on("submit", (event, submit) => {
      if (event.secondary) this.keepComment(submit);
    });
  }

  render(cx: Context): Element {
    const colors = readTheme();
    const type = readType();
    const thread = this.find();
    if (thread && this.round === 0) this.load(cx);
    const draft = readDraft(this.key());
    const files = this.ordered(this.changed(), draft.comments, this.discussions);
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
      .child(this.head(colors, thread))
      .children(this.strip(colors, thread))
      .child(
        h_flex()
          .flex_1()
          .min_h(0)
          .items_start()
          .child(this.tree(colors, files, drawn, open))
          .child(this.diffSide(colors, type, drawn, shown)),
      )
      .child(this.foot(colors, thread, draft));
  }

  /** Called once when the dialog goes: what the person was writing stays in the draft. */
  close(): void {
    if (this.sent) return;
    this.keepTyped();
    this.keepNote();
  }

  private find(): Thread | undefined {
    const { snapshot, projects } = readScene();
    return threadAt(snapshot, projects, this.thread);
  }

  /** The files the branch changed: none before its diff is read. */
  private changed(): readonly DiffFile[] {
    return this.diff?.files ?? NO_FILES;
  }

  /** The top row: the thread's name, what is compared, and how much changed. */
  private head(colors: Theme, thread: Thread | undefined): Element {
    return reviewHead(colors, {
      title: thread?.title ?? "This thread has ended.",
      range: rangeLabel(this.subject, thread?.checkout?.branch, this.diff?.base),
      files: this.changed(),
      loading: this.loading,
      onRefresh: (cx) => this.load(cx),
      onClose: () => closeOverlay(this.overlay),
    });
  }

  /** The tabs of a stack: one for each pull request of the thread that is still open. */
  private strip(colors: Theme, thread: Thread | undefined): Element[] {
    return pullStrip(colors, {
      choices: openPulls(thread?.pulls ?? []),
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
      empty: this.emptyText(),
      onOpen: (path, cx) => this.show(drawn, path, cx),
    });
  }

  /** The bottom row: the note on the whole branch, what went wrong, and Send. */
  private foot(colors: Theme, thread: Thread | undefined, draft: Draft): Element {
    return reviewFoot(colors, {
      note: this.note,
      // Before the first diff, the file list says what went wrong.
      error: this.diff ? this.error : null,
      send: this.sendButton(thread, draft),
    });
  }

  /**
   * The list as it shows now. A render only puts together what is built:
   * building the rows of a long branch here is what the app stops.
   */
  private draw(files: readonly ReviewFile[], type: Type, cx: Context): Drawn {
    const columns = commentColumns(this.width, type);
    this.build(files, columns, cx);
    return this.drawnOf(files, columns, type);
  }

  /** Where the draft of what is under review is kept. */
  private key(): string {
    return draftKey(this.thread, this.subject);
  }

  /** Puts a pull request under review: it has its own draft, and its own diff to read. */
  private turnTo(pull: Pull | null): void {
    this.keepTyped();
    this.keepNote();
    this.subject = pull;
    this.diff = null;
    this.discussions = [];
    this.open = null;
    this.target = null;
    this.built.clear();
    this.version++;
    this.scroll.scroll_to_item(0);
    this.field.set_value("");
    this.note.set_value(readDraft(this.key()).note);
  }

  /** A pick of another pull request of the stack. */
  private turn(pull: Pull, cx: Context): void {
    if (pull.url === this.subject?.url) return;
    this.turnTo(pull);
    this.load(cx);
  }

  private emptyText(): string {
    if (this.error && !this.diff) return this.error;
    if (!this.diff) return this.loading ? "Reading the branch…" : "No branch to review.";
    return `Nothing changed against ${this.diff.base}.`;
  }

  /** The right side: the diff of every file in one scroll, and the comment being written under it. */
  private diffSide(colors: Theme, type: Type, drawn: Drawn, shown: DiffFile | null): Element {
    const side = v_flex().flex_1().min_w(0).h_full();
    if (drawn.rows.length === 0) return side;
    const { target } = this;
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
        active: new Set(target ? spanRows(this.rowsIn(target.anchor.path), target.anchor).map((row) => row.key) : []),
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
    const remove: TextButton = {
      id: "review-delete",
      label: "Delete",
      onClick: (cx) => this.removeComment(target.anchor, cx),
    };
    const address: TextButton = { id: "review-address", label: "Ask to address it", onClick: (cx) => this.address(cx) };
    const cancel: TextButton = { id: "review-cancel", label: "Cancel", onClick: (cx) => this.closeComposer(cx) };
    const keep = (label: string, post: Posting, primary: boolean): TextButton => ({
      id: `review-keep-${post}`,
      label,
      primary,
      onClick: (cx) => this.keepComment(cx, post),
    });
    const first = target.written ? [remove] : [];
    // On a line with a discussion, the person says where the answer goes: nothing is posted without that click.
    if (target.about) {
      const ask = target.written ? [] : [address];
      return [
        ...ask,
        ...first,
        cancel,
        keep("To the thread only", "none", false),
        keep("Reply on GitHub", "due", true),
      ];
    }
    return [...first, cancel, keep(target.written ? "Save" : "Comment", "none", true)];
  }

  /** What Send says it does: how many comments go to the thread, and how many of them to GitHub too. */
  private sendLabel(draft: Draft): string {
    const comments = draft.comments.length;
    const replies = duePosts(draft).length;
    if (this.sending) return "Sending…";
    if (comments === 0) return "Send review";
    return replies > 0 ? `Send review · ${comments} · ${replies} to GitHub` : `Send review · ${comments}`;
  }

  private sendButton(thread: Thread | undefined, draft: Draft): TextButton {
    const empty = isEmpty(withNote(draft, this.note.value()));
    return {
      id: "review-send",
      label: this.sendLabel(draft),
      primary: true,
      disabled: empty || this.sending || !thread,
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
    const { round } = this;
    const key = [files, columns, round];
    if (this.building || sameParts(key, this.checked)) return;
    this.checked = key;
    const stale = staleFiles(files, this.built, columns, round);
    if (stale.length === 0) return;
    this.building = true;
    cx.spawn(async (task) => {
      let shown = Date.now();
      try {
        for (const entry of stale) {
          // Another pull request or a fresh read: these files are of a diff that is no longer on show.
          if (round !== this.round) break;
          // A bug in the rows of one file leaves that file with its head alone, and says so: the others are still built.
          const made = attemptSync(() => buildFile(entry, columns, round));
          if (!made.ok) this.error = `${entry.file.path}: ${made.error}`;
          const failed = { signature: builtFrom(entry, columns, round), rows: [], widest: 0 };
          this.built.set(entry.file.path, made.ok ? made.value : failed);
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

  private load(cx: Context): void {
    const thread = this.find();
    if (!thread) return;
    // The pull requests of a thread can become known after its review opened: the next read takes the lead one.
    if (this.subject === null) this.turnTo(leadPull(openPulls(thread.pulls)));
    const { subject } = this;
    const range = reviewRange(subject, thread.checkout?.branch ?? "");
    const round = ++this.round;
    const latest = (): boolean => this.round === round;
    this.loading = true;
    this.error = null;
    cx.spawn(async (task) => {
      // What is read is of this round: the rows of the files are built again from it, in the background.
      const show = (): void => task.notify();
      await Promise.all([
        this.read(
          () => readBranchDiff(thread, range),
          (diff) => (this.diff = diff),
          latest,
        ).then(show),
        this.read(
          () => readDiscussions(thread, subject),
          (discussions) => (this.discussions = discussions),
          latest,
        ).then(show),
      ]);
      if (latest()) this.loading = false;
      task.notify();
    });
  }

  /**
   * Reads one part of the review. Each part shows as soon as it is there: the
   * other one may take longer, or fail. An answer that comes after the person
   * turned to another pull request is dropped. A bug in a reader is a failure
   * here too: the review says so, and does not wait for good.
   */
  private async read<T>(
    reading: () => Promise<Result<T>>,
    keep: (value: T) => void,
    latest: () => boolean,
  ): Promise<void> {
    const read = await settle(reading);
    if (!latest()) return;
    if (read.ok) keep(read.value);
    else this.error = read.error;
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
    // What follows is about the lines of one file: its rows are enough, and far fewer than the whole list.
    const own = this.rowsIn(row.anchor.path);
    if (this.shift && row.kind === "line" && this.extend(own, row.anchor, cx)) return;
    this.keepTyped();
    const written = commentAt(readDraft(this.key()), row.anchor);
    this.target = targetAt(own, row.anchor, written, this.aboutAt(row.anchor));
    this.field.set_value(written?.body ?? "");
    this.field.focus();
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
    this.target = { ...target, anchor: span, code: quoteOf(spanRows(rows, span)), about: this.aboutAt(span) };
    // A comment that was written moves with its last line.
    if (target.written && anchorKey(span) !== anchorKey(target.anchor)) this.moveComment(target.anchor, this.target);
    this.field.focus();
    cx.notify();
    return true;
  }

  /** What a comment that ends on a line answers: the discussion on GitHub that is on that line, if one is. */
  private aboutAt(anchor: Anchor): About | null {
    const [discussion] = discussionsAt(this.discussions, anchor);
    return discussion ? aboutOf(discussion) : null;
  }

  /** Takes a written comment from the lines it was on and puts it on other lines, with the same words. */
  private moveComment(from: Span, to: Target): void {
    const draft = readDraft(this.key());
    const written = commentAt(draft, from);
    if (!written) return;
    saveDraft(this.key(), withComment(withoutComment(draft, from), to.anchor, { ...written, code: to.code }));
  }

  private fold(path: string, cx: Context): void {
    const folded = new Set(this.folded);
    if (!folded.delete(path)) folded.add(path);
    this.folded = folded;
    cx.notify();
  }

  /** Puts what the person typed on the open line into the draft. */
  private keepTyped(chosen?: Posting): void {
    const { target } = this;
    if (!target || this.field.value().trim() === "") return;
    const draft = readDraft(this.key());
    // Without a choice (another line is picked, the dialog closes), an answer goes where it went before: never to GitHub by itself.
    const post = chosen ?? commentAt(draft, target.anchor)?.about?.post ?? "none";
    const about = target.about && { ...target.about, post };
    saveDraft(this.key(), withComment(draft, target.anchor, { code: target.code, body: this.field.value(), about }));
  }

  private keepNote(): void {
    // Before the first read, the field does not hold the draft's note yet.
    if (this.sent || this.round === 0) return;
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

  /**
   * Posts the answers that are replies on GitHub, one by one, up to the first
   * one that fails. Each is marked once it is there, so a second try posts
   * none twice.
   */
  private async postReplies(thread: Thread, key: string, pull: Pull | null): Promise<Outcome> {
    for (const comment of duePosts(readDraft(key))) {
      // An answer is in a discussion, and a discussion is of the pull request under review.
      if (!comment.about || !pull) continue;
      const posted = await postReply(thread, pull, comment.about, comment.body);
      if (!posted.ok) return posted;
      saveDraft(key, withPosted(readDraft(key), comment));
    }
    return DONE;
  }

  /**
   * Sends the draft at `key`: its replies to GitHub, then one message to the
   * thread. GitHub comes first: when a reply fails, the thread has no message
   * yet, and another Send goes on from there.
   */
  private async deliver(thread: Thread, key: string, pull: Pull | null, paths: readonly string[]): Promise<Outcome> {
    const posted = await this.postReplies(thread, key, pull);
    if (!posted.ok) {
      return fail(`${posted.error}. Nothing went to the thread: send again, or keep that answer for the thread only.`);
    }
    return sendToThread(this.thread, reviewMessage(readDraft(key), paths, pull));
  }

  private removeComment(anchor: Anchor, cx: Context): void {
    saveDraft(this.key(), withoutComment(readDraft(this.key()), anchor));
    this.closeComposer(cx);
  }

  private closeComposer(cx: Context): void {
    this.target = null;
    this.field.set_value("");
    this.handle.focus();
    cx.notify();
  }

  /** Sends the note and every comment to the thread in one message, then closes the review. */
  private send(cx: Context): void {
    if (this.sending) return;
    this.keepTyped();
    this.keepNote();
    const thread = this.find();
    // What is sent is the draft of the pull request on show now, also if the person picks another one meanwhile.
    const key = this.key();
    const { subject } = this;
    if (!thread || isEmpty(readDraft(key))) return;
    const paths = this.changed().map((file) => file.path);
    this.sending = true;
    this.error = null;
    cx.spawn(async (task) => {
      // A bug on the way is a failure too: Send comes back, and says why.
      const delivered = await settle(() => this.deliver(thread, key, subject, paths));
      if (delivered.ok) {
        this.sent = true;
        saveDraft(key, NO_DRAFT);
        closeOverlay(this.overlay);
        return;
      }
      this.error = delivered.error;
      this.sending = false;
      task.notify();
    });
    cx.notify();
  }
}
