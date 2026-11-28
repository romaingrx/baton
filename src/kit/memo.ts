/**
 * Keeps the last value that `compute` gave, and gives it again while the key
 * of the arguments is the same: each part of the key is the same value, or
 * the same object. A render can then ask for what it drew from again, and
 * work only when that changed. The key is the arguments themselves, unless
 * `keyOf` makes another one, such as a word for a list that is built anew
 * each time.
 */
export function remember<A extends readonly unknown[], V>(
  compute: (...args: A) => V,
  keyOf: (...args: A) => readonly unknown[] = (...args) => args,
): (...args: A) => V {
  let last: { readonly key: readonly unknown[]; readonly value: V } | null = null;
  return (...args) => {
    const key = keyOf(...args);
    if (last && sameParts(last.key, key)) return last.value;
    last = { key, value: compute(...args) };
    return last.value;
  };
}

/** Whether two keys have the same parts, each the same value or the same object. */
export function sameParts(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((part, index) => Object.is(part, b[index]));
}
