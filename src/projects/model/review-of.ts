import { leadPull, openPulls, stageLabel, type Pull } from "./pulls";
import type { Layer, ReviewRequest } from "../../review/request";
import { machineOf } from "./terminal";
import type { Thread } from "./threads";

function layerOf(pull: Pull): Layer {
  const { number, url, title, base, head } = pull;
  return { number, url, title, state: stageLabel(pull.stage), base, head };
}

/**
 * What the review of a thread's branch is opened with. The pull requests that
 * can still change are its layers, and it opens on the one that most calls for
 * the person. `tell` is the kit's script that types a message into a session.
 * None for a thread without a folder of its own: it has no branch to review.
 */
export function reviewOf(thread: Thread, tell: string): ReviewRequest | null {
  if (!thread.checkout) return null;
  const open = openPulls(thread.pulls);
  return {
    title: thread.title,
    place: { folder: thread.checkout.folder, machine: machineOf(thread.key) },
    branch: thread.checkout.branch,
    layers: open.map(layerOf),
    opens: leadPull(open)?.number ?? null,
    sendTo: { terminal: thread.key, command: [tell, thread.key] },
  };
}
