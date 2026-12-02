// The sends of reviews that are under way. A draft has one send at a time,
// and each review that shows the draft follows that send.

import type { Outcome } from "../../kit/result";

/** Says whether a review still shows how a send ends: it is open, with the draft of the send on show. */
export type Shows = () => boolean;

/** A send under way: how it ends, and the reviews that follow it. */
interface Send {
  readonly sent: Promise<Outcome>;
  readonly followers: Shows[];
}

/** The sends under way, by the key of their draft. */
export type Sends = Map<string, Send>;

/** Follows the send of the draft at `key` that is under way, if one is, and gives how it ends. */
export function followSend(sends: Sends, key: string, shows: Shows): Promise<Outcome> | undefined {
  const send = sends.get(key);
  send?.followers.push(shows);
  return send?.sent;
}

/**
 * Sends the draft at `key`, and gives how the send ends. A draft whose send
 * is under way gets no second one: the review follows the first. `begin`
 * starts the send, and gets what says whether a review shows its end. `kept`
 * says whether the send goes on after its review closed. A send that does
 * not is not kept here: when its review closes, it never ends.
 */
export function beginSend(
  sends: Sends,
  key: string,
  shows: Shows,
  kept: boolean,
  begin: (shown: Shows) => Promise<Outcome>,
): Promise<Outcome> {
  const first = followSend(sends, key, shows);
  if (first) return first;
  const followers = [shows];
  const sent = begin(() => followers.some((follower) => follower()));
  if (!kept) return sent;
  sends.set(key, { sent, followers });
  void sent.then(() => sends.delete(key));
  return sent;
}
