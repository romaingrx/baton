import { describe, expect, test } from "bun:test";
import { fail, ok, type Outcome } from "@baton/kit/result";
import type { BranchDiff } from "@baton/review/model/diff";
import type { Discussion } from "@baton/review/model/discussions";
import {
  NO_DRAFT,
  withComment,
  withNote,
  type About,
  type Comment,
  type Draft,
  type Span,
} from "@baton/review/model/draft";
import type { Layer } from "@baton/review/request";
import {
  answerOf,
  composerButtons,
  failedRead,
  contentsOf,
  emptyText,
  footError,
  isReading,
  movedAnswer,
  keptComment,
  lastRead,
  layerKey,
  NOT_SENT,
  NOTHING_READ,
  postingOf,
  readFailure,
  roundOf,
  showsAnotherDiff,
  SENDING,
  sendDisabled,
  sendFailed,
  sendLabel,
  sendReview,
  startRead,
  UNREAD,
  withDiff,
  withDiscussions,
  type Contents,
  type Courier,
  type ReadState,
} from "@baton/review/model/session";

const LAYER: Layer = {
  number: 136,
  url: "https://example.test/o/r/pull/136",
  title: "The lower layer",
  state: "in review",
  base: "main",
  head: "low",
};

const UPPER: Layer = { ...LAYER, number: 137, url: "https://example.test/o/r/pull/137", base: "low", head: "up" };

const DIFF: BranchDiff = { base: "origin/main", files: [] };
const NEWER: BranchDiff = { base: "origin/main", files: [] };

const DISCUSSION: Discussion = {
  id: "D1",
  path: "src/app.ts",
  side: "new",
  line: 2,
  start: null,
  outdated: false,
  remarks: [{ author: "ana", body: "Rename this.", url: "https://example.test/pull/7#r1" }],
};

const ABOUT: About = {
  author: "ana",
  url: "https://example.test/pull/7#r1",
  discussion: "D1",
  post: "none",
};

const LINE: Span = { path: "src/app.ts", side: "new", line: 2, start: null };

function comment(fields: Partial<Comment> = {}): Comment {
  return { ...LINE, code: "const b = 3;", body: "Fix this.", about: null, ...fields };
}

/** A read of round 1 whose answers came as given. */
function readWith(diff: BranchDiff | null, discussions: readonly Discussion[] | null): ReadState {
  let state: ReadState = startRead(UNREAD, NOTHING_READ);
  if (diff) state = withDiff(state, 1, ok(diff));
  if (discussions) state = withDiscussions(state, 1, ok(discussions));
  return state;
}

describe("the read of a review", () => {
  test("goes from nothing read to reading to read, each part showing as it comes", () => {
    expect(roundOf(UNREAD)).toBe(0);
    expect(contentsOf(UNREAD)).toEqual(NOTHING_READ);
    const reading = startRead(UNREAD, NOTHING_READ);
    expect(reading.round).toBe(1);
    expect(isReading(reading)).toBe(true);
    const half = withDiscussions(reading, 1, ok([DISCUSSION]));
    expect(isReading(half)).toBe(true);
    expect(contentsOf(half)).toEqual({ diff: null, discussions: [DISCUSSION] });
    const read = withDiff(half, 1, ok(DIFF));
    expect(read).toEqual({ kind: "read", round: 1, diff: DIFF, discussions: [DISCUSSION] });
    expect(isReading(read)).toBe(false);
    expect(readFailure(read)).toBeNull();
  });

  test("drops an answer of another round", () => {
    const first = startRead(UNREAD, NOTHING_READ);
    const second = startRead(first, contentsOf(first));
    expect(second.round).toBe(2);
    expect(withDiff(second, 1, ok(DIFF))).toBe(second);
    expect(withDiscussions(second, 1, ok([DISCUSSION]))).toBe(second);
  });

  test("fails with why, and keeps showing what was read before", () => {
    const before: Contents = { diff: DIFF, discussions: [DISCUSSION] };
    const reading = startRead(readWith(DIFF, [DISCUSSION]), before);
    expect(contentsOf(reading)).toEqual(before);
    const half = withDiff(reading, 2, fail("git is not installed"));
    // The other part is still read, and what failed already shows.
    expect(isReading(half)).toBe(true);
    expect(readFailure(half)).toBe("git is not installed");
    const failed = withDiscussions(half, 2, ok([]));
    expect(failed).toEqual({
      kind: "failed",
      round: 2,
      why: "git is not installed",
      last: { diff: DIFF, discussions: [] },
    });
    expect(contentsOf(failed)).toEqual({ diff: DIFF, discussions: [] });
  });

  test("ends with a failure of its own, and keeps showing what it had", () => {
    const half = withDiscussions(startRead(UNREAD, NOTHING_READ), 1, ok([DISCUSSION]));
    expect(failedRead(half, 2, "a bug")).toBe(half);
    expect(failedRead(UNREAD, 0, "a bug")).toBe(UNREAD);
    expect(failedRead(half, 1, "a bug")).toEqual({
      kind: "failed",
      round: 1,
      why: "a bug",
      last: { diff: null, discussions: [DISCUSSION] },
    });
  });

  test("shows another diff when the new diff of a layer picked again comes in the same round", () => {
    const old: BranchDiff = { ...DIFF, files: [] };
    const picked = startRead(readWith(DIFF, []), { diff: old, discussions: [] });
    expect(showsAnotherDiff(readWith(DIFF, []), picked)).toBe(true);
    const half = withDiscussions(picked, 2, ok([DISCUSSION]));
    expect(showsAnotherDiff(picked, half)).toBe(false);
    expect(showsAnotherDiff(half, withDiff(half, 2, ok(DIFF)))).toBe(true);
    expect(showsAnotherDiff(half, withDiff(half, 2, fail("offline")))).toBe(false);
  });

  test("says why the diff failed before why the discussions did", () => {
    const state = withDiscussions(
      withDiff(startRead(UNREAD, NOTHING_READ), 1, fail("no diff")),
      1,
      fail("no discussions"),
    );
    expect(readFailure(state)).toBe("no diff");
  });

  test("a new read shows the last one at once", () => {
    const read = readWith(DIFF, []);
    const again = startRead(read, contentsOf(read));
    expect(contentsOf(again).diff).toBe(DIFF);
    expect(contentsOf(withDiff(again, 2, ok(NEWER))).diff).toBe(NEWER);
  });

  test("keeps what was read of each layer by its URL", () => {
    const kept = new Map<string, Contents>([[layerKey(LAYER), { diff: DIFF, discussions: [] }]]);
    expect(lastRead(kept, LAYER).diff).toBe(DIFF);
    expect(lastRead(kept, UPPER)).toEqual(NOTHING_READ);
    expect(lastRead(kept, null)).toEqual(NOTHING_READ);
  });
});

describe("what a review says went wrong", () => {
  test("the file list says why the read failed before the first diff, and what it waits for", () => {
    expect(emptyText(UNREAD)).toBe("No branch to review.");
    expect(emptyText(startRead(UNREAD, NOTHING_READ))).toBe("Reading the branch…");
    const failed = withDiscussions(withDiff(startRead(UNREAD, NOTHING_READ), 1, fail("no git")), 1, ok([]));
    expect(emptyText(failed)).toBe("no git");
    expect(footError(failed, null, NOT_SENT)).toBeNull();
    expect(emptyText(readWith(DIFF, []))).toBe("Nothing changed against origin/main.");
  });

  test("the foot says why a send, a read with a diff, or a file's build failed, in that order", () => {
    const read = readWith(DIFF, []);
    const failed = withDiff(withDiscussions(startRead(read, contentsOf(read)), 2, fail("gh is away")), 2, ok(DIFF));
    expect(footError(read, null, NOT_SENT)).toBeNull();
    expect(footError(read, "a.ts: bug", NOT_SENT)).toBe("a.ts: bug");
    expect(footError(failed, "a.ts: bug", NOT_SENT)).toBe("gh is away");
    expect(footError(failed, "a.ts: bug", sendFailed("GitHub refused"))).toBe("GitHub refused");
    expect(footError(read, null, SENDING)).toBeNull();
  });
});

describe("the Send button", () => {
  const answer = withComment(NO_DRAFT, LINE, { code: "", body: "Done.", about: { ...ABOUT, post: "due" } });
  const two = withComment(answer, { ...LINE, line: 9 }, { code: "", body: "Why?", about: null });

  test("says how many comments go to the thread, and how many to GitHub too", () => {
    expect(sendLabel(NO_DRAFT, NOT_SENT)).toBe("Send review");
    expect(sendLabel(withNote(NO_DRAFT, "Good."), NOT_SENT)).toBe("Send review");
    expect(sendLabel(two, NOT_SENT)).toBe("Send review · 2 · 1 to GitHub");
    expect(sendLabel(withComment(NO_DRAFT, LINE, { code: "", body: "Why?", about: null }), NOT_SENT)).toBe(
      "Send review · 1",
    );
    expect(sendLabel(two, SENDING)).toBe("Sending…");
    expect(sendLabel(two, sendFailed("no"))).toBe("Send review · 2 · 1 to GitHub");
  });

  test("takes no click with nothing to send, or while it sends", () => {
    expect(sendDisabled(NO_DRAFT, "", NOT_SENT)).toBe(true);
    expect(sendDisabled(NO_DRAFT, "  ", NOT_SENT)).toBe(true);
    expect(sendDisabled(NO_DRAFT, "Good.", NOT_SENT)).toBe(false);
    expect(sendDisabled(two, "", NOT_SENT)).toBe(false);
    expect(sendDisabled(two, "", SENDING)).toBe(true);
    expect(sendDisabled(two, "", sendFailed("no"))).toBe(false);
  });
});

describe("the composer's buttons", () => {
  const ids = (target: { written: boolean; about: About | null }): string[] =>
    composerButtons(target).map((button) => button.id);

  test("a new comment on a line without a discussion", () => {
    expect(composerButtons({ written: false, about: null })).toEqual([
      { id: "review-cancel", label: "Cancel", primary: false, action: { kind: "cancel" } },
      { id: "review-keep-none", label: "Comment", primary: true, action: { kind: "keep", post: "none" } },
    ]);
  });

  test("a written comment can be deleted, and is saved", () => {
    const buttons = composerButtons({ written: true, about: null });
    expect(buttons.map((button) => button.label)).toEqual(["Delete", "Cancel", "Save"]);
    expect(buttons[0]?.action).toEqual({ kind: "delete" });
  });

  test("on a discussion, the person says where the answer goes, and can ask to address it", () => {
    const buttons = composerButtons({ written: false, about: ABOUT });
    expect(buttons.map((button) => [button.label, button.primary])).toEqual([
      ["Ask to address it", false],
      ["Cancel", false],
      ["To the thread only", false],
      ["Reply on GitHub", true],
    ]);
    expect(buttons.map((button) => button.action)).toEqual([
      { kind: "address" },
      { kind: "cancel" },
      { kind: "keep", post: "none" },
      { kind: "keep", post: "due" },
    ]);
    expect(ids({ written: true, about: ABOUT })).toEqual([
      "review-delete",
      "review-cancel",
      "review-keep-none",
      "review-keep-due",
    ]);
  });

  test("an answer posted already is only saved: it cannot be posted twice", () => {
    const posted = { ...ABOUT, post: "done" as const };
    expect(ids({ written: true, about: posted })).toEqual(["review-delete", "review-cancel", "review-keep-none"]);
  });
});

describe("a kept answer", () => {
  const target = { code: "const b = 3;", about: ABOUT };

  test("never goes to GitHub by itself: without a choice, it posts where it did before", () => {
    expect(postingOf(undefined, undefined)).toBe("none");
    const posted = comment({ about: { ...ABOUT, post: "done" } });
    expect(postingOf(posted, "due")).toBe("done");
    expect(postingOf(posted, "none")).toBe("done");
    expect(keptComment(target, "Done.", undefined).about?.post).toBe("none");
    const due = comment({ about: { ...ABOUT, post: "due" } });
    expect(keptComment(target, "Done, renamed.", due).about?.post).toBe("due");
    expect(keptComment(target, "Done.", comment({ about: { ...ABOUT, post: "done" } })).about?.post).toBe("done");
  });

  test("posts where the person chose", () => {
    expect(keptComment(target, "Done.", undefined, "due").about?.post).toBe("due");
    expect(keptComment(target, "Done.", comment({ about: { ...ABOUT, post: "due" } }), "none").about?.post).toBe(
      "none",
    );
  });

  test("keeps the words and the lines' text", () => {
    expect(keptComment({ code: "x", about: null }, "Why?", undefined)).toEqual({
      code: "x",
      body: "Why?",
      about: null,
    });
  });

  test("keeps what it answers when the discussions did not load, or the discussion was settled", () => {
    const posted = comment({ about: { ...ABOUT, post: "done" } });
    // The discussions are not there: the line has no discussion now.
    expect(keptComment({ code: "x", about: null }, "Done.", posted).about).toEqual({ ...ABOUT, post: "done" });
    const due = comment({ about: { ...ABOUT, post: "due" } });
    expect(keptComment({ code: "x", about: null }, "Done.", due).about).toEqual({ ...ABOUT, post: "due" });
  });

  test("answers the discussion it was kept with, over the one on its line now", () => {
    const other: About = { ...ABOUT, discussion: "D2", author: "bo" };
    expect(answerOf(comment({ about: ABOUT }), other)).toBe(ABOUT);
    expect(answerOf(comment(), other)).toBe(other);
    expect(answerOf(undefined, null)).toBeNull();
  });

  test("moved to other lines, answers the discussion there, unless it is posted already", () => {
    const other: About = { ...ABOUT, discussion: "D2", author: "bo" };
    const due = { ...ABOUT, post: "due" as const };
    expect(movedAnswer(comment({ about: due }), other)).toBe(other);
    expect(movedAnswer(comment({ about: due }), null)).toBeNull();
    expect(movedAnswer(comment({ about: due }), ABOUT)).toBe(due);
    const posted = { ...ABOUT, post: "done" as const };
    expect(movedAnswer(comment({ about: posted }), other)).toBe(posted);
    expect(movedAnswer(undefined, other)).toBe(other);
  });
});

/** A courier over a draft in memory, that writes down what it did. */
function fakeCourier(start: Draft, refuse: ReadonlySet<string> = new Set()) {
  let draft = start;
  const done: string[] = [];
  const courier: Courier = {
    read: () => draft,
    save: (next) => {
      draft = next;
    },
    post: async (layer, about, body): Promise<Outcome> => {
      if (refuse.has(body)) return fail(`GitHub did not take the reply to @${about.author}`);
      done.push(`post #${layer.number} ${about.discussion} ${body}`);
      return ok(null);
    },
    send: async (message): Promise<Outcome> => {
      done.push(`send ${message.split("\n")[0]}`);
      return ok(null);
    },
  };
  return { courier, done, draft: () => draft };
}

describe("a send", () => {
  const due = { ...ABOUT, post: "due" } as const;
  const draft = withComment(
    withComment(NO_DRAFT, LINE, { code: "", body: "Renamed.", about: due }),
    { ...LINE, line: 9 },
    { code: "", body: "Moved.", about: { ...due, discussion: "D2" } },
  );

  test("posts the replies on GitHub, then sends the message to the thread", async () => {
    const fake = fakeCourier(draft);
    expect(await sendReview(fake.courier, LAYER, ["src/app.ts"])).toEqual(ok(null));
    expect(fake.done).toEqual([
      "post #136 D1 Renamed.",
      "post #136 D2 Moved.",
      "send Review of pull request #136 (https://example.test/o/r/pull/136): 2 comments.",
    ]);
  });

  test("leaves no draft once the thread has the message: the review that started it may be closed", async () => {
    const fake = fakeCourier(draft);
    await sendReview(fake.courier, LAYER, []);
    expect(fake.draft()).toEqual(NO_DRAFT);
  });

  test("keeps the draft when the thread takes no message, with the replies that are posted marked", async () => {
    const fake = fakeCourier(draft);
    const refused: Courier = { ...fake.courier, send: async () => fail("the thread took no message") };
    expect(await sendReview(refused, LAYER, [])).toEqual(fail("the thread took no message"));
    expect(fake.draft().comments.map((entry) => entry.about?.post)).toEqual(["done", "done"]);
  });

  test("stops at a reply that fails: nothing goes to the thread, and the next try posts only the rest", async () => {
    const fake = fakeCourier(draft, new Set(["Moved."]));
    const sent = await sendReview(fake.courier, LAYER, ["src/app.ts"]);
    expect(sent.ok).toBe(false);
    expect(sent.ok ? "" : sent.error).toBe(
      "GitHub did not take the reply to @ana. Nothing went to the thread: send again, or keep that answer for the thread only.",
    );
    expect(fake.done).toEqual(["post #136 D1 Renamed."]);
    const again = fakeCourier(fake.draft());
    expect((await sendReview(again.courier, LAYER, [])).ok).toBe(true);
    expect(again.done).toEqual([
      "post #136 D2 Moved.",
      "send Review of pull request #136 (https://example.test/o/r/pull/136): 2 comments.",
    ]);
  });

  test("posts nothing without a pull request", async () => {
    const fake = fakeCourier(draft);
    expect((await sendReview(fake.courier, null, [])).ok).toBe(true);
    expect(fake.done).toEqual(["send Review of your branch: 2 comments."]);
  });
});
