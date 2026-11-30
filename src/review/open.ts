import { openOverlay } from "herdr";
import { REVIEW } from "./mod";
import type { ReviewRequest } from "./request";

/** Opens the review over most of the window. A click beside it does not close it. */
export function openReview(request: ReviewRequest): void {
  openOverlay({ mod: REVIEW, kind: "dialog", modal: true, width: 0.92, height: 0.9, props: { request } });
}
