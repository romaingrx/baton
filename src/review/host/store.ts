import { setShared, shared } from "herdr";
import { NO_DRAFT, parseDrafts, withDraft, type Draft, type Drafts } from "../model/draft";
import { REVIEW } from "../mod";

/** The shared key of the reviews the person writes: they outlive the review's dialog and the app. */
const DRAFTS = `${REVIEW}.drafts`;
/** Where the drafts were kept while the review was a part of the projects mod. They are read from there until the first save. */
const EARLIER = "projects.reviews";

function readDrafts(): Drafts {
  const stored = shared(DRAFTS);
  return parseDrafts(stored === undefined || stored === null ? shared(EARLIER) : stored);
}

/** The draft at a key that `draftKey` made. */
export function readDraft(key: string): Draft {
  return readDrafts()[key] ?? NO_DRAFT;
}

/** Saves under the review's own key. The drafts of the earlier key are in it from then on: that key is emptied. */
export function saveDraft(key: string, draft: Draft): void {
  setShared(DRAFTS, withDraft(readDrafts(), key, draft));
  const earlier = shared(EARLIER);
  if (earlier !== undefined && earlier !== null) setShared(EARLIER, null);
}
