// Work that a menu or a dialog hands to the copy of the mod that stays, when
// the work goes on after the overlay closed.

/** Work that waits for the copy that stays. */
export interface Handed<Work> {
  /** What the person reads when the work fails. */
  readonly failure: string;
  readonly work: Work;
  /** When it was handed over, in milliseconds. */
  readonly at: number;
}

/**
 * How long handed work can wait, in milliseconds. The copy that stays takes
 * it at once on its command, and looks for it twice in this time.
 */
export const TAKEN_WITHIN = 5_000;

/** What the person reads of work that waited too long. */
export const NOT_TAKEN = "The project list did not take the step in time. Show the project list, then try again.";

/** What to do with the work that waits: run it, or say that it came too late. */
export interface Taken<Work> {
  readonly due: readonly Handed<Work>[];
  readonly late: readonly Handed<Work>[];
}

/**
 * Sorts the work that waits. Work that waited too long is not run: the
 * person confirmed it for that moment, and it can end sessions.
 */
export function takeHanded<Work>(waiting: readonly Handed<Work>[], now: number): Taken<Work> {
  const isDue = (handed: Handed<Work>): boolean => now - handed.at <= TAKEN_WITHIN;
  return { due: waiting.filter(isDue), late: waiting.filter((handed) => !isDue(handed)) };
}
