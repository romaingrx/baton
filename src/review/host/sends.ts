// The sends of reviews that are under way (`../model/sends.ts`).
//
// A send goes on after its review closed: a copy that stays runs it
// (`src/kit/hand-over.ts`). The code of the mod is loaded once for all its
// copies, so they share this list: a review that opens while a send of its
// draft is under way follows that send. A build that takes the place of this
// one starts with an empty list.

import { handOver, someoneStays } from "../../kit/hand-over";
import type { Outcome } from "../../kit/result";
import { beginSend, followSend, type Sends, type Shows } from "../model/sends";

const underWay: Sends = new Map();

/** Follows the send of the draft at `key` that is under way, if one is, and gives how it ends. */
export function sendUnderWay(key: string, shows: Shows): Promise<Outcome> | undefined {
  return followSend(underWay, key, shows);
}

/**
 * Sends the draft at `key`, and gives how the send ends. A draft has one send
 * at a time. A failure that no review shows is a notice with `failure` as its
 * title.
 */
export function startSend(key: string, failure: string, send: () => Promise<Outcome>, shows: Shows): Promise<Outcome> {
  return beginSend(underWay, key, shows, someoneStays(), (shown) => handOver(failure, send, shown));
}
