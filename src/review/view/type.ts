import { settings } from "herdr";
import { text } from "../../kit/parse";
import type { Type } from "./metrics";

const FALLBACK_FONT = "JetBrains Mono";
const FALLBACK_SIZE = 13;
/** The weight of a terminal's text when no setting gives one. */
const FALLBACK_WEIGHT = 500;
/**
 * How high a line of the terminals' usual font, JetBrains Mono, is, in font
 * sizes. A terminal's row is the font's own line; the kit does not say what
 * that is for a font, so another font can be a pixel off.
 */
const FONT_LINE = 1.32;

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && value > 0 ? value : fallback;
}

/**
 * The type of the terminals, from the settings they follow: family, size,
 * weight, the height of a row (`terminal_line_height`) and ligatures
 * (`font_ligatures`). Code in the diff then reads as it does in a terminal.
 */
export function readType(): Type {
  const all = settings();
  const size = numberOr(all.font_size, FALLBACK_SIZE);
  return {
    family: text(all.font_family) ?? FALLBACK_FONT,
    size,
    weight: numberOr(all.font_weight, FALLBACK_WEIGHT),
    ligatures: all.font_ligatures === true,
    // To the half pixel: a terminal's row is a whole number of the screen's pixels, two to one on most screens.
    row: Math.round(2 * size * FONT_LINE * numberOr(all.terminal_line_height, 1)) / 2,
    char: size * 0.64,
  };
}

/** How many times a px of the window is a px of a mod. */
export function readZoom(): number {
  return numberOr(settings().zoom, 1);
}
