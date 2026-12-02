// Work that a menu or a dialog hands to a copy that stays, when the work goes
// on after the overlay closed: who has the work, and how it ends. Each piece
// of work ends once. `hand-over.ts` keeps the desk where the mods share it.

import { fail, settle, type Outcome } from "./result";

export type Step = () => Promise<Outcome>;

/** Wakes a copy that stays, so that it takes the work at once. */
export type Wake = () => Outcome;

/** Work that an overlay handed over. */
export interface Handed {
  /** Its step: it runs in the copy that takes the work. */
  readonly run: Step;
  /** Tells whoever handed the work over how it ended. */
  readonly tell: (outcome: Outcome) => void;
  /** When it was handed over, in milliseconds. */
  readonly at: number;
}

/** Where handed work is until it ended. */
export interface Desk {
  /** The work that no copy took yet. */
  readonly waiting: Handed[];
  /** The work that runs now, each with the copy that took it. */
  readonly running: Map<Handed, Wake>;
  /** The copies that stay, each by how it is woken. */
  readonly offers: Set<Wake>;
}

export function emptyDesk(): Desk {
  return { waiting: [], running: new Map(), offers: new Set() };
}

/**
 * How long handed work can wait, in milliseconds. The copy that stays takes
 * it at once when it is woken, and looks for it twice in this time.
 */
export const TAKEN_WITHIN = 5_000;

/** Whether a copy stays. */
export function stays(desk: Desk): boolean {
  return desk.offers.size > 0;
}

/**
 * Offers a copy that stays, and gives what ends the offer, for when the copy
 * goes. Herdr drops what a copy that goes still waits for. So the work that
 * the copy runs ends with `gone` as its failure. When no other copy stays,
 * the work that waits ends so too.
 */
export function offer(desk: Desk, wake: Wake, gone: string): () => void {
  desk.offers.add(wake);
  return () => {
    desk.offers.delete(wake);
    const own = [...desk.running].filter(([, taker]) => taker === wake).map(([handed]) => handed);
    for (const handed of own) desk.running.delete(handed);
    const left = stays(desk) ? own : [...desk.waiting.splice(0), ...own];
    for (const handed of left) handed.tell(fail(gone));
  };
}

/**
 * Hands work to a copy that stays, and wakes it. False when no copy stays:
 * the overlay then runs the work itself. Work that a copy could not be woken
 * for ends with why, unless the copy took it already.
 */
export function hand(desk: Desk, handed: Handed): boolean {
  const [wake] = desk.offers;
  if (!wake) return false;
  desk.waiting.push(handed);
  const woken = wake();
  const place = desk.waiting.indexOf(handed);
  if (woken.ok || place < 0) return true;
  desk.waiting.splice(place, 1);
  handed.tell(woken);
  return true;
}

/**
 * Takes the work that waits, for the copy that `wake` wakes, and runs it.
 * That copy calls this. Work that waited too long is not run, and ends with
 * `notTaken`: the person asked for it at that moment.
 */
export function take(desk: Desk, wake: Wake, now: number, notTaken: string): void {
  for (const handed of desk.waiting.splice(0)) {
    if (now - handed.at > TAKEN_WITHIN) {
      handed.tell(fail(notTaken));
      continue;
    }
    desk.running.set(handed, wake);
    void settle(handed.run).then((outcome) => {
      // When the copy went meanwhile, the work was told its end then.
      if (desk.running.delete(handed)) handed.tell(outcome);
    });
  }
}
