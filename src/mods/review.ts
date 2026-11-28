// The `review` mod: the review of a branch, over most of the window. Another
// mod opens it with `openOverlay({ mod: "review", props: { request } })`, where
// `request` is a `ReviewRequest`.

import { View, div, type AsyncContext, type Context, type Element } from "gpui-kit";
import { checking, props } from "herdr";
import { asRecord, text } from "../kit/parse";
import { ReviewDialog } from "../review/dialog";
import { parseRequest } from "../review/request";

/** The dialog of what the opener gave. `herdr-app check` gives nothing: the mod draws nothing then. */
function dialogOf(cx: AsyncContext): ReviewDialog | null {
  if (checking()) return null;
  const given = asRecord(props());
  const overlay = text(given.overlay);
  if (overlay === null) throw new Error("the review mod opens as an overlay only");
  const request = parseRequest(given.request);
  if (request === null) throw new Error("the review mod needs what to review: a request in its props");
  return new ReviewDialog(overlay, request, cx);
}

export default class Review extends View {
  private dialog: ReviewDialog | null = null;

  override init(_props: unknown, cx: AsyncContext): void {
    this.dialog = dialogOf(cx);
  }

  render(cx: Context): Element {
    return this.dialog?.render(cx) ?? div();
  }

  override close(): void {
    this.dialog?.close();
  }
}
