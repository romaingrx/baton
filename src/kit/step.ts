/**
 * The item one step after a place in a list, or one step before it; around
 * the ends. From no place, a step forward gives the first item and a step
 * back the last one. A list without an item gives none.
 */
export function neighbor<T>(items: readonly T[], from: number | null, step: 1 | -1): T | undefined {
  const count = items.length;
  const start = from ?? (step === 1 ? -1 : 0);
  return items[(start + step + count) % count];
}
