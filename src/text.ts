/** Drops the status glyph or spinner an agent puts before its title or its message. */
export function stripGlyph(text: string): string {
  return text.replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").trim();
}

/** The parts that are there, as one line with a dot between them; null when none is. */
export function joinParts(parts: readonly (string | null)[]): string | null {
  return parts.filter((part) => part !== null).join(" · ") || null;
}
